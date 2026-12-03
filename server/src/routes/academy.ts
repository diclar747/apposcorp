import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import {
  AcademyError, ELIGIBILITY_ERROR, addPeriod, auditAcademy, chargeWallet, countSeats, getAcademySettings, getActiveMemberships,
  canManageAccess, getClassroomRole, handle, hasIngenioAccess, listAccessRequests, resolveAccessRequest, isGraduate, meetsEligibility, normalizeCode, notifyAdmins, notifyApprovers, planCoversClassroom,
  promoteWaitlist, text, userCard,
} from '../services/academyService.js';
import { emitToManagers } from '../services/realtimeHub.js';

// Academia: lado del alumno. Cualquier cuenta OSCORP con sesión.
const router = Router();
router.use(authenticate);

const MAX_RECEIPT_CHARS = 4_500_000;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpo sin tipar: se valida campo por campo
const receiptOf = (body: any) => {
  const r = typeof body.receipt === 'string' ? body.receipt : null;
  if (!r) return null;
  if (r.length > MAX_RECEIPT_CHARS) throw new AcademyError(400, 'El comprobante es demasiado grande');
  if (!/^data:image\/(png|jpe?g|webp);base64,/.test(r) && !r.startsWith('/api/media/')) throw new AcademyError(400, 'El comprobante tiene que ser una imagen');
  return r;
};

/** Aulas a las que el usuario tiene acceso hoy (inscripción vigente y, si es por membresía, cubierta). */
const accessibleClassroomIds = async (userId: string) => {
  const [enrollments, memberships] = await Promise.all([
    prisma.classroomEnrollment.findMany({ where: { userId, status: 'active' }, select: { classroomId: true, source: true, expiresAt: true } }),
    getActiveMemberships(userId),
  ]);
  const now = new Date();
  return enrollments
    .filter((e) => !e.expiresAt || e.expiresAt > now)
    .filter((e) => e.source !== 'membership' || memberships.some((m) => planCoversClassroom(m.plan, e.classroomId)))
    .map((e) => e.classroomId);
};

// ─── Inicio académico ────────────────────────────────────────────────────────

router.get('/me', handle(async (req: AuthRequest, res) => {
  const userId = req.user!.userId;
  const now = new Date();
  const ids = await accessibleClassroomIds(userId);
  const [memberships, enrollments, upcoming, courses, ingenio, graduate] = await Promise.all([
    prisma.academyMembership.findMany({ where: { userId }, include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 10 }),
    prisma.classroomEnrollment.findMany({
      where: { userId, status: { not: 'removed' } },
      include: { classroom: { include: { staff: { include: { user: userCard } }, _count: { select: { sessions: { where: { status: { in: ['scheduled', 'live'] }, endsAt: { gt: now } } } } } } } },
      orderBy: { joinedAt: 'desc' },
    }),
    prisma.classSession.findMany({
      where: { classroomId: { in: ids }, status: { in: ['scheduled', 'live'] }, endsAt: { gt: now } },
      include: { classroom: { select: { id: true, name: true, coverImage: true } }, host: userCard },
      orderBy: { startsAt: 'asc' },
      take: 10,
    }),
    prisma.userCourse.findMany({
      where: { userId, status: 'active' },
      include: { course: { select: { id: true, title: true, coverImage: true, category: true } } },
      orderBy: { lastAccessedAt: 'desc' },
      take: 6,
    }),
    hasIngenioAccess(userId),
    isGraduate(userId),
  ]);
  const active = memberships.find((m) => m.status === 'active') ?? null;
  res.json({
    membership: active,
    pendingMembership: memberships.find((m) => m.status === 'pending_approval') ?? null,
    memberships,
    classrooms: enrollments.map((e) => ({ ...e, hasAccess: ids.includes(e.classroomId) })),
    nextSession: upcoming[0] ?? null,
    upcoming,
    courses,
    ingenioAccess: ingenio,
    isGraduate: graduate,
  });
}));

router.get('/calendar', handle(async (req: AuthRequest, res) => {
  const ids = await accessibleClassroomIds(req.user!.userId);
  const sessions = await prisma.classSession.findMany({
    where: { classroomId: { in: ids }, startsAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), lte: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) } },
    include: { classroom: { select: { id: true, name: true } }, host: userCard },
    orderBy: { startsAt: 'asc' },
  });
  res.json(sessions);
}));

// ─── Planes y membresías ─────────────────────────────────────────────────────

router.get('/plans', handle(async (req: AuthRequest, res) => {
  const plans = await prisma.academyPlan.findMany({ where: { isActive: true }, orderBy: [{ order: 'asc' }, { price: 'asc' }] });
  const eligibility = new Map<string, boolean>();
  for (const e of new Set(plans.map((p) => p.eligibility))) eligibility.set(e, await meetsEligibility(req.user!.userId, e));
  res.json(plans.map((p) => ({ ...p, eligible: eligibility.get(p.eligibility), eligibilityError: eligibility.get(p.eligibility) ? null : ELIGIBILITY_ERROR[p.eligibility] })));
}));

router.get('/memberships/me', handle(async (req: AuthRequest, res) => {
  res.json(await prisma.academyMembership.findMany({ where: { userId: req.user!.userId }, include: { plan: true }, orderBy: { createdAt: 'desc' } }));
}));

router.post('/memberships', handle(async (req: AuthRequest, res) => {
  const userId = req.user!.userId;
  const plan = await prisma.academyPlan.findUnique({ where: { id: text(req.body.planId, 64) ?? '' } });
  if (!plan || !plan.isActive) throw new AcademyError(404, 'Plan no disponible');
  if (!(await meetsEligibility(userId, plan.eligibility))) throw new AcademyError(403, ELIGIBILITY_ERROR[plan.eligibility] ?? 'No cumplís los requisitos del plan');
  if (await prisma.academyMembership.findFirst({ where: { userId, status: 'pending_approval' } })) {
    throw new AcademyError(409, 'Ya tenés un pago en revisión. Te avisamos cuando se apruebe.');
  }
  const method = req.body.method === 'WALLET' ? 'WALLET' : 'BANK_TRANSFER';
  // Renovación: si ya tiene el mismo plan activo, el nuevo período arranca cuando vence el actual
  const current = await prisma.academyMembership.findFirst({
    where: { userId, planId: plan.id, status: 'active', expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: 'desc' },
  });

  if (method === 'WALLET' || plan.price === 0) {
    const membership = await prisma.$transaction(async (tx) => {
      if (plan.price > 0) await chargeWallet(tx, userId, plan.price, `Membresía Academia: ${plan.name}`, { academyPlanId: plan.id });
      if (current) await tx.academyMembership.update({ where: { id: current.id }, data: { status: 'cancelled', notes: 'Renovada' } });
      return tx.academyMembership.create({
        data: {
          userId, planId: plan.id, status: 'active', amount: plan.price, paidAmount: plan.price, paymentMethod: plan.price > 0 ? 'WALLET' : 'FREE',
          startsAt: current?.startsAt ?? new Date(), expiresAt: addPeriod(current?.expiresAt ?? new Date(), plan.period), approvedAt: new Date(),
        },
        include: { plan: true },
      });
    });
    auditAcademy(userId, 'membership.purchase', 'membership', membership.id, { planId: plan.id, amount: plan.price, method: 'WALLET' });
    return res.status(201).json(membership);
  }

  const receipt = receiptOf(req.body);
  if (!receipt) throw new AcademyError(400, 'Adjuntá el comprobante de la transferencia');
  const membership = await prisma.academyMembership.create({
    data: {
      userId, planId: plan.id, status: 'pending_approval', amount: plan.price, paymentMethod: 'BANK_TRANSFER',
      receipts: [{ url: receipt, date: new Date().toISOString() }] as Prisma.InputJsonValue,
    },
    include: { plan: true },
  });
  auditAcademy(userId, 'membership.request', 'membership', membership.id, { planId: plan.id, amount: plan.price });
  notifyAdmins('Nueva membresía para aprobar', `Pago por transferencia del plan "${plan.name}".`, '/admin/academia/planes');
  res.status(201).json(membership);
}));

// ─── Aulas ───────────────────────────────────────────────────────────────────

const publicClassroom = {
  id: true, name: true, slug: true, description: true, coverImage: true, category: true, objectives: true, maxEnrolled: true, maxLive: true,
  modality: true, access: true, eligibility: true, price: true, period: true, startsAt: true, endsAt: true, timezone: true, scheduleNote: true,
  status: true, waitlistEnabled: true,
} as const;

router.get('/catalog', handle(async (req: AuthRequest, res) => {
  const userId = req.user!.userId;
  const [classrooms, mine, memberships] = await Promise.all([
    prisma.classroom.findMany({
      where: { status: 'published', access: { not: 'private' } },
      select: { ...publicClassroom, staff: { select: { role: true, user: { select: { firstName: true, lastName: true, avatar: true } } } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.classroomEnrollment.findMany({ where: { userId }, select: { classroomId: true, status: true } }),
    getActiveMemberships(userId),
  ]);
  const seats = await prisma.classroomEnrollment.groupBy({
    by: ['classroomId'],
    where: { classroomId: { in: classrooms.map((c) => c.id) }, status: { in: ['active', 'pending_approval', 'pending_payment'] } },
    _count: { _all: true },
  });
  res.json(classrooms.map((c) => {
    const taken = seats.find((s) => s.classroomId === c.id)?._count._all ?? 0;
    return {
      ...c,
      seats: taken,
      isFull: taken >= c.maxEnrolled,
      myStatus: mine.find((m) => m.classroomId === c.id)?.status ?? null,
      coveredByMembership: c.access === 'membership' && memberships.some((m) => planCoversClassroom(m.plan, c.id)),
    };
  }));
}));

router.get('/classrooms/:id', handle(async (req: AuthRequest, res) => {
  const role = await getClassroomRole(req.user!, req.params.id as string);
  const classroom = await prisma.classroom.findUnique({
    where: { id: String(req.params.id) },
    select: {
      ...publicClassroom,
      staff: { select: { role: true, user: userCard } },
      sessions: role
        ? { where: { status: { not: 'cancelled' } }, include: { host: userCard }, orderBy: { startsAt: 'asc' }, take: 100 }
        : false,
    },
  });
  if (!classroom || (!role && classroom.status !== 'published')) throw new AcademyError(404, 'Aula no encontrada');
  const myEnrollment = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId: classroom.id, userId: req.user!.userId } } });
  const seats = await countSeats(classroom.id);
  res.json({ ...classroom, seats, isFull: seats >= classroom.maxEnrolled, myRole: role?.role ?? null, myEnrollment });
}));

router.post('/classrooms/:id/join', handle(async (req: AuthRequest, res) => {
  const userId = req.user!.userId;
  const classroom = await prisma.classroom.findUnique({ where: { id: String(req.params.id) } });
  if (!classroom || classroom.status !== 'published') throw new AcademyError(404, 'El aula no está disponible');
  if (classroom.access === 'invite' || classroom.access === 'private') throw new AcademyError(403, 'Esta aula es solo por invitación');
  if (!(await meetsEligibility(userId, classroom.eligibility))) throw new AcademyError(403, ELIGIBILITY_ERROR[classroom.eligibility] ?? 'No cumplís los requisitos del aula');

  const existing = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId: classroom.id, userId } } });
  if (existing?.status === 'active' && (!existing.expiresAt || existing.expiresAt > new Date())) throw new AcademyError(409, 'Ya estás inscripto en esta aula');
  if (existing?.status === 'waitlist') throw new AcademyError(409, 'Ya estás en la lista de espera');
  if (existing?.status === 'pending_approval') throw new AcademyError(409, 'Tu pago está en revisión');

  if (classroom.access === 'membership') {
    const memberships = await getActiveMemberships(userId);
    if (!memberships.some((m) => planCoversClassroom(m.plan, classroom.id))) {
      throw new AcademyError(402, 'Esta aula está incluida en una membresía. Activá un plan que la incluya.');
    }
  }

  // Cupo: el que ya tenía lugar reservado (pendiente de pago tras la lista de espera) no cuenta de nuevo
  const hasReservedSeat = existing?.status === 'pending_payment';
  const seats = await countSeats(classroom.id);
  if (!hasReservedSeat && seats >= classroom.maxEnrolled) {
    const { waitlistEnabled } = await getAcademySettings();
    if (!waitlistEnabled || !classroom.waitlistEnabled) throw new AcademyError(409, 'El aula está completa');
    const waiting = await prisma.classroomEnrollment.upsert({
      where: { classroomId_userId: { classroomId: classroom.id, userId } },
      update: { status: 'waitlist', source: classroom.access === 'purchase' ? 'purchase' : classroom.access, joinedAt: new Date() },
      create: { classroomId: classroom.id, userId, status: 'waitlist', source: classroom.access === 'purchase' ? 'purchase' : classroom.access },
    });
    return res.status(202).json({ ...waiting, message: 'El aula está completa: quedaste en la lista de espera. Te avisamos cuando haya lugar.' });
  }

  const paid = classroom.access === 'purchase' && classroom.price > 0;
  const expiresAt = classroom.access === 'purchase' && classroom.period !== 'once' ? addPeriod(new Date(), classroom.period) : null;

  if (!paid) {
    const enrollment = await prisma.classroomEnrollment.upsert({
      where: { classroomId_userId: { classroomId: classroom.id, userId } },
      update: { status: 'active', source: classroom.access, expiresAt, joinedAt: new Date() },
      create: { classroomId: classroom.id, userId, status: 'active', source: classroom.access, expiresAt },
    });
    auditAcademy(userId, 'enrollment.join', 'classroom', classroom.id, { source: classroom.access });
    return res.status(201).json(enrollment);
  }

  if (req.body.method === 'WALLET') {
    const enrollment = await prisma.$transaction(async (tx) => {
      await chargeWallet(tx, userId, classroom.price, `Aula virtual: ${classroom.name}`, { classroomId: classroom.id });
      return tx.classroomEnrollment.upsert({
        where: { classroomId_userId: { classroomId: classroom.id, userId } },
        update: { status: 'active', source: 'purchase', amount: classroom.price, paymentMethod: 'WALLET', expiresAt, joinedAt: new Date() },
        create: { classroomId: classroom.id, userId, status: 'active', source: 'purchase', amount: classroom.price, paymentMethod: 'WALLET', expiresAt },
      });
    });
    auditAcademy(userId, 'enrollment.purchase', 'classroom', classroom.id, { amount: classroom.price, method: 'WALLET' });
    return res.status(201).json(enrollment);
  }

  const receipt = receiptOf(req.body);
  if (!receipt) throw new AcademyError(400, 'Adjuntá el comprobante de la transferencia');
  const enrollment = await prisma.classroomEnrollment.upsert({
    where: { classroomId_userId: { classroomId: classroom.id, userId } },
    update: { status: 'pending_approval', source: 'purchase', amount: classroom.price, paymentMethod: 'BANK_TRANSFER', receipts: [{ url: receipt, date: new Date().toISOString() }] },
    create: { classroomId: classroom.id, userId, status: 'pending_approval', source: 'purchase', amount: classroom.price, paymentMethod: 'BANK_TRANSFER', receipts: [{ url: receipt, date: new Date().toISOString() }] },
  });
  auditAcademy(userId, 'enrollment.request', 'classroom', classroom.id, { amount: classroom.price });
  notifyAdmins('Inscripción para aprobar', `Pago por transferencia del aula "${classroom.name}".`, `/admin/academia/aulas/${classroom.id}`);
  res.status(201).json(enrollment);
}));

// ─── Enlace con código (oscorp.com.py/aula/CODIGO) ───────────────────────────

const byCode = async (raw: string) => {
  const code = normalizeCode(raw);
  if (code.length < 5) throw new AcademyError(404, 'Código inválido');
  const classroom = await prisma.classroom.findUnique({ where: { accessCode: code } });
  if (!classroom || classroom.status === 'closed' || classroom.status === 'draft') throw new AcademyError(404, 'No encontramos un aula con ese código. Revisalo o pedile uno nuevo al docente.');
  return classroom;
};

/** Pedidos para entrar al aula: los ve y resuelve quien puede admitir (admin o capacitador con permiso), también desde la clase en vivo. */
router.get('/classrooms/:id/requests', handle(async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  if (!(await canManageAccess(req.user!, id))) throw new AcademyError(404, 'Aula no encontrada');
  res.json(await listAccessRequests(id));
}));

router.post('/classrooms/:id/requests/:enrollmentId', handle(async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  if (!(await canManageAccess(req.user!, id))) throw new AcademyError(404, 'Aula no encontrada');
  const e = await prisma.classroomEnrollment.findUnique({ where: { id: String(req.params.enrollmentId) }, select: { id: true, classroomId: true } });
  if (!e || e.classroomId !== id) throw new AcademyError(404, 'Solicitud no encontrada');
  const action = req.body?.action === 'admit' ? 'admit' : req.body?.action === 'reject' ? 'reject' : null;
  if (!action) throw new AcademyError(400, 'Acción inválida');
  res.json(await resolveAccessRequest(e.id, action, req.user!.userId, !!req.body?.ignoreCapacity));
}));

/** Vista previa del aula para quien llega con el enlace: datos, docentes, horario y próximas clases. */
router.get('/code/:code', handle(async (req: AuthRequest, res) => {
  const c = await byCode(String(req.params.code));
  const [role, enrollment, staff, sessions, seats] = await Promise.all([
    getClassroomRole(req.user!, c.id),
    prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId: c.id, userId: req.user!.userId } }, select: { status: true } }),
    prisma.classroomStaff.findMany({ where: { classroomId: c.id }, select: { role: true, user: { select: { firstName: true, lastName: true, avatar: true } } } }),
    prisma.classSession.findMany({ where: { classroomId: c.id, status: { in: ['scheduled', 'live'] }, endsAt: { gt: new Date() } }, select: { id: true, title: true, startsAt: true, endsAt: true, status: true }, orderBy: { startsAt: 'asc' }, take: 6 }),
    countSeats(c.id),
  ]);
  res.json({
    id: c.id, name: c.name, description: c.description, coverImage: c.coverImage, category: c.category, modality: c.modality,
    scheduleNote: c.scheduleNote, startsAt: c.startsAt, endsAt: c.endsAt, maxEnrolled: c.maxEnrolled, maxLive: c.maxLive,
    requireApproval: c.requireApproval, paused: c.status === 'paused', seats, isFull: seats >= c.maxEnrolled,
    staff, sessions, myRole: role?.role ?? null, myStatus: enrollment?.status ?? null,
  });
}));

/** Pedir entrar con el código. Con aprobación: queda "solicitado" y se avisa a quienes admiten. Sin aprobación: entra. */
router.post('/code/:code/request', handle(async (req: AuthRequest, res) => {
  const userId = req.user!.userId;
  const c = await byCode(String(req.params.code));
  if (c.status === 'paused') throw new AcademyError(409, 'El aula está pausada por ahora. Probá más tarde.');
  if (await getClassroomRole(req.user!, c.id)) return res.json({ status: 'active', classroomId: c.id });
  const existing = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId: c.id, userId } } });
  if (existing && ['requested', 'waitlist', 'pending_approval'].includes(existing.status)) return res.json({ status: existing.status, classroomId: c.id });

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });
  const who = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Alguien';
  if (c.requireApproval) {
    const enrollment = await prisma.classroomEnrollment.upsert({
      where: { classroomId_userId: { classroomId: c.id, userId } },
      update: { status: 'requested', source: 'invite', joinedAt: new Date() },
      create: { classroomId: c.id, userId, status: 'requested', source: 'invite' },
    });
    auditAcademy(userId, 'access.request', 'classroom', c.id, {});
    // Como la sala de espera de Meet: quien está dando la clase (o mirando el aula) lo ve al instante
    emitToManagers(c.id, 'access:request', { classroomId: c.id, enrollmentId: enrollment.id, name: who });
    const live = await prisma.classSession.findFirst({ where: { classroomId: c.id, status: 'live' }, select: { id: true } });
    notifyApprovers(c.id, live ? `${who} quiere entrar a la clase en vivo` : 'Pedido para entrar al aula',
      live ? `Está esperando en "${c.name}". Admitilo desde la clase (Participantes) o desde el aula.` : `${who} pidió entrar a "${c.name}". Admitilo desde el aula.`).catch(() => {});
    return res.status(201).json({ status: 'requested', classroomId: c.id });
  }
  const seats = await countSeats(c.id);
  const status = seats >= c.maxEnrolled ? 'waitlist' : 'active';
  await prisma.classroomEnrollment.upsert({
    where: { classroomId_userId: { classroomId: c.id, userId } },
    update: { status, source: 'invite', joinedAt: new Date() },
    create: { classroomId: c.id, userId, status, source: 'invite' },
  });
  auditAcademy(userId, 'access.join_code', 'classroom', c.id, { status });
  res.status(201).json({ status, classroomId: c.id });
}));

router.post('/classrooms/:id/leave', handle(async (req: AuthRequest, res) => {
  const enrollment = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId: req.params.id as string, userId: req.user!.userId } } });
  if (!enrollment || enrollment.status === 'removed') throw new AcademyError(404, 'No estás inscripto en esta aula');
  await prisma.classroomEnrollment.update({ where: { id: enrollment.id }, data: { status: 'removed' } });
  auditAcademy(req.user!.userId, 'enrollment.leave', 'classroom', enrollment.classroomId, {});
  await promoteWaitlist(enrollment.classroomId);
  res.json({ success: true });
}));

export default router;
