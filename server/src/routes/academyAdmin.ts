import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { authenticate, authorize, AuthRequest, invalidateUserActiveCache } from '../middleware/auth.js';
import { sendPushToUser } from '../services/pushService.js';
import {
  ACADEMY_SETTINGS, STAFF_PERMISSIONS, STAFF_TITLES, AcademyError, addPeriod, auditAcademy, cleanPermissions,
  countSeats, generateAccessCode, getAcademySettings, handle, isPeriod, isStaffTitle, newRoomName, parseDate, PERIOD_MONTHS, promoteWaitlist,
  resolveAccessRequest, sessionInput, staffState, text, uniqueClassroomSlug, userCard,
} from '../services/academyService.js';

// Academia: panel del super admin. Todo exige superadmin.
const router = Router();
router.use(authenticate, authorize('superadmin'));

const actor = (req: AuthRequest) => req.user!.userId;

// ─── Catálogo para la interfaz ───────────────────────────────────────────────

router.get('/meta', handle(async (_req, res) => {
  const settings = await getAcademySettings();
  res.json({
    permissions: Object.entries(STAFF_PERMISSIONS).map(([key, label]) => ({ key, label })),
    titles: Object.entries(STAFF_TITLES).map(([key, t]) => ({ key, label: t.label, permissions: t.permissions })),
    settings,
  });
}));

// ─── Dashboard ───────────────────────────────────────────────────────────────

router.get('/dashboard', handle(async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const in7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const [activeMemberships, pendingMemberships, pendingEnrollments, classrooms, liveNow, upcoming, expiring, staffCount, monthMemberships, monthEnrollments, growthRows] = await Promise.all([
    prisma.academyMembership.findMany({ where: { status: 'active' }, select: { userId: true, amount: true, plan: { select: { period: true } } } }),
    prisma.academyMembership.count({ where: { status: 'pending_approval' } }),
    prisma.classroomEnrollment.count({ where: { status: 'pending_approval' } }),
    prisma.classroom.findMany({
      where: { status: { not: 'closed' } },
      select: {
        id: true, name: true, status: true, maxEnrolled: true, maxLive: true, coverImage: true,
        _count: { select: { enrollments: { where: { status: { in: ['active', 'pending_approval', 'pending_payment'] } } } } },
      },
    }),
    prisma.classSession.count({ where: { status: 'live' } }),
    prisma.classSession.findMany({
      where: { status: { in: ['scheduled', 'live'] }, startsAt: { lt: in7 }, endsAt: { gt: now } },
      include: { classroom: { select: { id: true, name: true } }, host: userCard },
      orderBy: { startsAt: 'asc' },
      take: 8,
    }),
    prisma.academyMembership.findMany({
      where: { status: 'active', expiresAt: { gt: now, lt: in7 } },
      include: { user: userCard, plan: { select: { name: true } } },
      orderBy: { expiresAt: 'asc' },
      take: 8,
    }),
    prisma.academyStaff.count({ where: { status: 'active' } }),
    prisma.academyMembership.aggregate({ where: { approvedAt: { gte: monthStart } }, _sum: { paidAmount: true } }),
    prisma.classroomEnrollment.aggregate({ where: { source: 'purchase', status: 'active', joinedAt: { gte: monthStart } }, _sum: { amount: true } }),
    prisma.academyMembership.findMany({ where: { createdAt: { gte: sixMonthsAgo }, status: { in: ['active', 'expired'] } }, select: { createdAt: true } }),
  ]);

  const mrr = activeMemberships.reduce((s, m) => s + m.amount / (PERIOD_MONTHS[m.plan.period] ?? 1), 0);
  const occupancy = classrooms.map((c) => ({ id: c.id, name: c.name, status: c.status, coverImage: c.coverImage, seats: c._count.enrollments, maxEnrolled: c.maxEnrolled, maxLive: c.maxLive }));
  const growth = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return { month: d.toISOString().slice(0, 7), count: growthRows.filter((r) => r.createdAt >= d && r.createdAt < next).length };
  });

  res.json({
    kpis: {
      activeMembers: new Set(activeMemberships.map((m) => m.userId)).size,
      mrr: Math.round(mrr),
      revenueMonth: (monthMemberships._sum.paidAmount ?? 0) + (monthEnrollments._sum.amount ?? 0),
      pendingApprovals: pendingMemberships + pendingEnrollments,
      liveNow,
      activeClassrooms: classrooms.filter((c) => c.status === 'published').length,
      staffCount,
      avgOccupancy: occupancy.length ? Math.round((occupancy.reduce((s, c) => s + Math.min(1, c.seats / Math.max(1, c.maxEnrolled)), 0) / occupancy.length) * 100) : 0,
    },
    occupancy: occupancy.sort((a, b) => b.seats - a.seats),
    upcoming,
    expiring,
    growth,
  });
}));

// ─── Capacitadores ───────────────────────────────────────────────────────────

router.get('/users/search', handle(async (req, res) => {
  const q = text(req.query.q, 80);
  if (!q || q.length < 2) return res.json([]);
  const users = await prisma.user.findMany({
    where: { OR: [{ email: { contains: q, mode: 'insensitive' } }, { firstName: { contains: q, mode: 'insensitive' } }, { lastName: { contains: q, mode: 'insensitive' } }] },
    select: { id: true, firstName: true, lastName: true, email: true, avatar: true, roles: true, isActive: true, academyStaff: { select: { id: true } } },
    take: 10,
  });
  res.json(users);
}));

router.get('/staff', handle(async (_req, res) => {
  const staff = await prisma.academyStaff.findMany({
    include: { user: { select: { id: true, firstName: true, lastName: true, email: true, avatar: true, roles: true, classroomStaff: { select: { classroomId: true, role: true, classroom: { select: { name: true } } } } } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(staff.map((s) => ({ ...s, state: staffState(s) })));
}));

const syncAcademicRole = async (userId: string, enabled: boolean) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { roles: true } });
  if (!user) return;
  const has = user.roles.includes('academic');
  if (enabled === has) return;
  await prisma.user.update({
    where: { id: userId },
    data: { roles: enabled ? [...user.roles, 'academic'] : user.roles.filter((r) => r !== 'academic') },
  });
  invalidateUserActiveCache(userId);
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpo sin tipar: se valida campo por campo
const staffFields = (body: any, creating: boolean) => {
  const data: Prisma.AcademyStaffUncheckedUpdateInput = {};
  if (creating || body.title !== undefined) {
    if (!isStaffTitle(body.title)) throw new AcademyError(400, 'Título de capacitador inválido');
    data.title = body.title;
  }
  if (creating || body.permissions !== undefined) {
    data.permissions = body.permissions === undefined && isStaffTitle(body.title) ? [...STAFF_TITLES[body.title as keyof typeof STAFF_TITLES].permissions] : cleanPermissions(body.permissions);
  }
  if (body.startsAt !== undefined) data.startsAt = parseDate(body.startsAt) ?? new Date();
  if (body.expiresAt !== undefined) {
    const exp = body.expiresAt === null || body.expiresAt === '' ? null : parseDate(body.expiresAt);
    if (body.expiresAt && !exp) throw new AcademyError(400, 'Fecha de vencimiento inválida');
    data.expiresAt = exp;
  }
  if (body.specialty !== undefined) data.specialty = text(body.specialty, 120);
  if (body.bio !== undefined) data.bio = text(body.bio, 1000);
  if (body.notes !== undefined) data.notes = text(body.notes, 1000);
  return data;
};

router.post('/staff', handle(async (req: AuthRequest, res) => {
  const userId = text(req.body.userId, 64);
  if (!userId) throw new AcademyError(400, 'Elegí una cuenta OSCORP');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, firstName: true, isActive: true } });
  if (!user) throw new AcademyError(404, 'Cuenta no encontrada');
  if (!user.isActive) throw new AcademyError(400, 'La cuenta está desactivada');
  const data = staffFields(req.body, true);
  const staff = await prisma.academyStaff.upsert({
    where: { userId },
    update: { ...data, status: 'active' },
    create: { ...(data as Prisma.AcademyStaffUncheckedCreateInput), userId, status: 'active', createdById: actor(req) },
  });
  await syncAcademicRole(userId, true);
  auditAcademy(actor(req), 'staff.assign', 'staff', staff.id, { userId, title: staff.title, permissions: staff.permissions, expiresAt: staff.expiresAt });
  sendPushToUser(userId, {
    title: 'Fuiste habilitado como capacitador',
    body: `Ya podés entrar al panel de capacitador de la Academia como ${STAFF_TITLES[staff.title as keyof typeof STAFF_TITLES]?.label ?? 'capacitador'}.`,
    url: '/capacitador',
    tag: 'success',
  }).catch(() => {});
  res.status(201).json(staff);
}));

router.put('/staff/:id', handle(async (req: AuthRequest, res) => {
  const current = await prisma.academyStaff.findUnique({ where: { id: String(req.params.id) } });
  if (!current) throw new AcademyError(404, 'Capacitador no encontrado');
  const data = staffFields(req.body, false);
  if (req.body.status !== undefined) {
    if (!['active', 'suspended'].includes(req.body.status)) throw new AcademyError(400, 'Estado inválido');
    data.status = req.body.status;
  }
  const staff = await prisma.academyStaff.update({ where: { id: current.id }, data });
  if (data.status !== undefined) await syncAcademicRole(staff.userId, staff.status === 'active');
  auditAcademy(actor(req), 'staff.update', 'staff', staff.id, { before: { title: current.title, permissions: current.permissions, status: current.status, expiresAt: current.expiresAt }, after: { title: staff.title, permissions: staff.permissions, status: staff.status, expiresAt: staff.expiresAt } });
  res.json(staff);
}));

router.delete('/staff/:id', handle(async (req: AuthRequest, res) => {
  const staff = await prisma.academyStaff.findUnique({ where: { id: String(req.params.id) } });
  if (!staff) throw new AcademyError(404, 'Capacitador no encontrado');
  await prisma.$transaction([
    prisma.classroomStaff.deleteMany({ where: { userId: staff.userId } }),
    prisma.academyStaff.delete({ where: { id: staff.id } }),
  ]);
  await syncAcademicRole(staff.userId, false);
  auditAcademy(actor(req), 'staff.remove', 'staff', staff.id, { userId: staff.userId });
  res.json({ success: true });
}));

// ─── Aulas ───────────────────────────────────────────────────────────────────

const CLASSROOM_STATUS = ['draft', 'published', 'paused', 'closed'];
const MODALITIES = ['live', 'on_demand', 'hybrid', 'permanent'];
const ACCESS = ['membership', 'purchase', 'invite', 'private', 'free'];
const ELIGIBILITY = ['any', 'ingenio', 'graduate'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpo sin tipar: se valida campo por campo
const classroomFields = async (body: any, creating: boolean) => {
  const { maxLive: globalMaxLive } = await getAcademySettings();
  const data: Prisma.ClassroomUncheckedUpdateInput = {};
  if (creating || body.name !== undefined) {
    const name = text(body.name, 120);
    if (!name) throw new AcademyError(400, 'Poné un nombre al aula');
    data.name = name;
  }
  if (body.description !== undefined) data.description = text(body.description, 4000) ?? '';
  if (body.coverImage !== undefined) data.coverImage = text(body.coverImage, 500);
  if (body.category !== undefined) data.category = text(body.category, 60) ?? 'General';
  if (body.objectives !== undefined) data.objectives = Array.isArray(body.objectives) ? body.objectives.map((o: unknown) => text(o, 200)).filter(Boolean) : [];
  if (body.maxEnrolled !== undefined) {
    const n = parseInt(body.maxEnrolled, 10);
    if (!Number.isFinite(n) || n < 1 || n > 10000) throw new AcademyError(400, 'Cupo de inscriptos inválido (1 a 10000)');
    data.maxEnrolled = n;
  }
  if (creating || body.maxLive !== undefined) {
    const n = body.maxLive === undefined ? globalMaxLive : parseInt(body.maxLive, 10);
    if (!Number.isFinite(n) || n < 2) throw new AcademyError(400, 'Conexiones simultáneas inválidas (mínimo 2)');
    if (n > globalMaxLive) throw new AcademyError(400, `El máximo de conectados en vivo es ${globalMaxLive} (se cambia en Configuración de la Academia)`);
    data.maxLive = n;
  }
  if (body.staffCountsCapacity !== undefined) data.staffCountsCapacity = !!body.staffCountsCapacity;
  if (body.modality !== undefined) {
    if (!MODALITIES.includes(body.modality)) throw new AcademyError(400, 'Modalidad inválida');
    data.modality = body.modality;
  }
  if (body.access !== undefined) {
    if (!ACCESS.includes(body.access)) throw new AcademyError(400, 'Tipo de acceso inválido');
    data.access = body.access;
  }
  if (body.eligibility !== undefined) {
    if (!ELIGIBILITY.includes(body.eligibility)) throw new AcademyError(400, 'Elegibilidad inválida');
    data.eligibility = body.eligibility;
  }
  if (body.price !== undefined) {
    const p = Number(body.price);
    if (!Number.isFinite(p) || p < 0 || p > 1e10) throw new AcademyError(400, 'Precio inválido');
    data.price = p;
  }
  if (body.period !== undefined) {
    if (!isPeriod(body.period, true)) throw new AcademyError(400, 'Período inválido');
    data.period = body.period;
  }
  if (body.startsAt !== undefined) data.startsAt = body.startsAt ? parseDate(body.startsAt) : null;
  if (body.endsAt !== undefined) data.endsAt = body.endsAt ? parseDate(body.endsAt) : null;
  if (body.scheduleNote !== undefined) data.scheduleNote = text(body.scheduleNote, 300);
  if (body.waitlistEnabled !== undefined) data.waitlistEnabled = !!body.waitlistEnabled;
  if (body.recordingsEnabled !== undefined) data.recordingsEnabled = !!body.recordingsEnabled;
  if (body.requireApproval !== undefined) data.requireApproval = !!body.requireApproval;
  if (body.status !== undefined) {
    if (!CLASSROOM_STATUS.includes(body.status)) throw new AcademyError(400, 'Estado inválido');
    data.status = body.status;
  }
  return data;
};

const classroomSummary = () => ({
  _count: {
    select: {
      enrollments: { where: { status: { in: ['active', 'pending_approval', 'pending_payment'] } } },
      staff: true,
      sessions: { where: { status: { in: ['scheduled', 'live'] }, endsAt: { gt: new Date() } } },
    },
  },
}) satisfies Prisma.ClassroomInclude;

router.get('/classrooms', handle(async (_req, res) => {
  const [classrooms, waitlists] = await Promise.all([
    prisma.classroom.findMany({ include: classroomSummary(), orderBy: { createdAt: 'desc' } }),
    prisma.classroomEnrollment.groupBy({ by: ['classroomId'], where: { status: 'waitlist' }, _count: { _all: true } }),
  ]);
  res.json(classrooms.map((c) => ({
    ...c,
    seats: c._count.enrollments,
    waitlist: waitlists.find((w) => w.classroomId === c.id)?._count._all ?? 0,
    isFull: c._count.enrollments >= c.maxEnrolled,
  })));
}));

router.post('/classrooms', handle(async (req: AuthRequest, res) => {
  const data = await classroomFields(req.body, true);
  const classroom = await prisma.classroom.create({
    data: {
      ...(data as Prisma.ClassroomUncheckedCreateInput),
      slug: await uniqueClassroomSlug(data.name as string),
      accessCode: await generateAccessCode(data.name as string),
      createdById: actor(req),
    },
  });
  auditAcademy(actor(req), 'classroom.create', 'classroom', classroom.id, { name: classroom.name, maxEnrolled: classroom.maxEnrolled, maxLive: classroom.maxLive });
  res.status(201).json(classroom);
}));

router.get('/classrooms/:id', handle(async (req, res) => {
  const classroom = await prisma.classroom.findUnique({
    where: { id: String(req.params.id) },
    include: {
      staff: { include: { user: userCard }, orderBy: { createdAt: 'asc' } },
      enrollments: { include: { user: userCard }, orderBy: { joinedAt: 'asc' } },
      sessions: { include: { host: userCard, _count: { select: { attendances: true } } }, orderBy: { startsAt: 'desc' }, take: 100 },
    },
  });
  if (!classroom) throw new AcademyError(404, 'Aula no encontrada');
  const seats = await countSeats(classroom.id);
  res.json({ ...classroom, seats, isFull: seats >= classroom.maxEnrolled });
}));

router.put('/classrooms/:id', handle(async (req: AuthRequest, res) => {
  const current = await prisma.classroom.findUnique({ where: { id: String(req.params.id) } });
  if (!current) throw new AcademyError(404, 'Aula no encontrada');
  const data = await classroomFields(req.body, false);
  if (data.name && data.name !== current.name) data.slug = await uniqueClassroomSlug(data.name as string, current.id);
  const classroom = await prisma.classroom.update({ where: { id: current.id }, data });
  // Cambios de cupo y estado quedan registrados (quién y cuándo)
  const changes: Record<string, unknown> = {};
  for (const k of ['maxEnrolled', 'maxLive', 'status', 'price', 'access'] as const) {
    if (current[k] !== classroom[k]) changes[k] = { from: current[k], to: classroom[k] };
  }
  if (Object.keys(changes).length) auditAcademy(actor(req), 'classroom.update', 'classroom', classroom.id, changes);
  if (classroom.maxEnrolled > current.maxEnrolled) await promoteWaitlist(classroom.id);
  res.json(classroom);
}));

router.delete('/classrooms/:id', handle(async (req: AuthRequest, res) => {
  const classroom = await prisma.classroom.findUnique({ where: { id: String(req.params.id) }, include: { _count: { select: { enrollments: true, sessions: true } } } });
  if (!classroom) throw new AcademyError(404, 'Aula no encontrada');
  if (classroom._count.enrollments || classroom._count.sessions) {
    throw new AcademyError(409, 'El aula tiene alumnos o clases. Cerrala para conservar el historial.');
  }
  await prisma.classroom.delete({ where: { id: classroom.id } });
  auditAcademy(actor(req), 'classroom.delete', 'classroom', classroom.id, { name: classroom.name });
  res.json({ success: true });
}));

// Código para compartir: regenerarlo invalida el enlace anterior
router.post('/classrooms/:id/code', handle(async (req: AuthRequest, res) => {
  const c = await prisma.classroom.findUnique({ where: { id: String(req.params.id) }, select: { id: true, name: true, accessCode: true } });
  if (!c) throw new AcademyError(404, 'Aula no encontrada');
  const updated = await prisma.classroom.update({ where: { id: c.id }, data: { accessCode: await generateAccessCode(c.name) }, select: { accessCode: true } });
  auditAcademy(actor(req), 'classroom.code.regenerate', 'classroom', c.id, { from: c.accessCode, to: updated.accessCode });
  res.json(updated);
}));

// Staff del aula
router.post('/classrooms/:id/staff', handle(async (req: AuthRequest, res) => {
  const classroomId = req.params.id as string;
  const userId = text(req.body.userId, 64);
  const role = ['coordinator', 'teacher', 'moderator'].includes(req.body.role) ? req.body.role : 'teacher';
  if (!userId) throw new AcademyError(400, 'Elegí un capacitador');
  const [classroom, staff] = await Promise.all([
    prisma.classroom.findUnique({ where: { id: classroomId }, select: { id: true, name: true } }),
    prisma.academyStaff.findUnique({ where: { userId } }),
  ]);
  if (!classroom) throw new AcademyError(404, 'Aula no encontrada');
  if (!staff || staff.status !== 'active') throw new AcademyError(400, 'Esa cuenta no es un capacitador activo. Habilitala primero en Capacitadores.');
  const row = await prisma.classroomStaff.upsert({
    where: { classroomId_userId: { classroomId, userId } },
    update: { role, reservedSeat: req.body.reservedSeat !== false },
    create: { classroomId, userId, role, reservedSeat: req.body.reservedSeat !== false },
  });
  auditAcademy(actor(req), 'classroom.staff.assign', 'classroom', classroomId, { userId, role });
  sendPushToUser(userId, { title: 'Nueva aula asignada', body: `Te asignaron al aula "${classroom.name}".`, url: '/capacitador/aulas', tag: 'info' }).catch(() => {});
  res.status(201).json(row);
}));

router.delete('/classrooms/:id/staff/:userId', handle(async (req: AuthRequest, res) => {
  await prisma.classroomStaff.deleteMany({ where: { classroomId: String(req.params.id), userId: String(req.params.userId) } });
  auditAcademy(actor(req), 'classroom.staff.remove', 'classroom', req.params.id as string, { userId: String(req.params.userId) });
  res.json({ success: true });
}));

// Inscripciones
router.post('/classrooms/:id/enrollments', handle(async (req: AuthRequest, res) => {
  const classroomId = req.params.id as string;
  const userId = text(req.body.userId, 64);
  if (!userId) throw new AcademyError(400, 'Elegí una cuenta');
  const classroom = await prisma.classroom.findUnique({ where: { id: classroomId } });
  if (!classroom) throw new AcademyError(404, 'Aula no encontrada');
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw new AcademyError(404, 'Cuenta no encontrada');
  const existing = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId, userId } } });
  if (existing?.status === 'active') throw new AcademyError(409, 'Ya está inscripto');
  const seats = await countSeats(classroomId);
  const full = seats >= classroom.maxEnrolled && !req.body.ignoreCapacity;
  const expiresAt = classroom.access === 'purchase' && classroom.period !== 'once' ? addPeriod(new Date(), classroom.period) : null;
  const status = full ? 'waitlist' : 'active';
  const enrollment = await prisma.classroomEnrollment.upsert({
    where: { classroomId_userId: { classroomId, userId } },
    update: { status, source: 'admin', expiresAt },
    create: { classroomId, userId, status, source: 'admin', expiresAt },
  });
  auditAcademy(actor(req), 'enrollment.add', 'classroom', classroomId, { userId, status, overCapacity: !!req.body.ignoreCapacity && seats >= classroom.maxEnrolled });
  if (status === 'active') sendPushToUser(userId, { title: 'Te inscribieron en un aula', body: `Ya tenés acceso a "${classroom.name}".`, url: '/ingenio/aula', tag: 'success' }).catch(() => {});
  res.status(201).json(enrollment);
}));

router.patch('/enrollments/:id', handle(async (req: AuthRequest, res) => {
  const enrollment = await prisma.classroomEnrollment.findUnique({ where: { id: String(req.params.id) }, include: { classroom: true } });
  if (!enrollment) throw new AcademyError(404, 'Inscripción no encontrada');
  const action = req.body.action as string;
  // Pedidos de ingreso con el código: admitir o rechazar
  if (enrollment.status === 'requested' && (action === 'admit' || action === 'reject')) {
    return res.json(await resolveAccessRequest(enrollment.id, action, actor(req), !!req.body.ignoreCapacity));
  }
  if (action === 'approve') {
    if (enrollment.status !== 'pending_approval') throw new AcademyError(400, 'La inscripción no está pendiente de aprobación');
    const amount = Number(req.body.amount ?? enrollment.amount);
    const c = enrollment.classroom;
    const updated = await prisma.classroomEnrollment.update({
      where: { id: enrollment.id },
      data: { status: 'active', amount: Number.isFinite(amount) ? amount : enrollment.amount, expiresAt: c.period !== 'once' ? addPeriod(new Date(), c.period) : null },
    });
    auditAcademy(actor(req), 'enrollment.approve', 'classroom', c.id, { enrollmentId: enrollment.id, userId: enrollment.userId, amount });
    sendPushToUser(enrollment.userId, { title: 'Pago aprobado', body: `Ya tenés acceso al aula "${c.name}".`, url: '/ingenio/aula', tag: 'success' }).catch(() => {});
    return res.json(updated);
  }
  if (action === 'remove' || action === 'reject') {
    const updated = await prisma.classroomEnrollment.update({ where: { id: enrollment.id }, data: { status: 'removed' } });
    auditAcademy(actor(req), `enrollment.${action}`, 'classroom', enrollment.classroomId, { enrollmentId: enrollment.id, userId: enrollment.userId });
    if (action === 'reject') sendPushToUser(enrollment.userId, { title: 'Pago no aprobado', body: `Revisá el comprobante del aula "${enrollment.classroom.name}" o contactá a soporte.`, url: '/ingenio/aula', tag: 'warning' }).catch(() => {});
    await promoteWaitlist(enrollment.classroomId);
    return res.json(updated);
  }
  if (action === 'activate') {
    const seats = await countSeats(enrollment.classroomId);
    if (seats >= enrollment.classroom.maxEnrolled && !req.body.ignoreCapacity) throw new AcademyError(409, 'El aula está completa. Aumentá el cupo o marcá "exceder cupo".');
    const updated = await prisma.classroomEnrollment.update({ where: { id: enrollment.id }, data: { status: 'active' } });
    auditAcademy(actor(req), 'enrollment.activate', 'classroom', enrollment.classroomId, { enrollmentId: enrollment.id, userId: enrollment.userId });
    return res.json(updated);
  }
  throw new AcademyError(400, 'Acción inválida');
}));

// ─── Clases (sesiones) ───────────────────────────────────────────────────────

router.get('/sessions', handle(async (req, res) => {
  const from = parseDate(req.query.from) ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const to = parseDate(req.query.to) ?? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
  const sessions = await prisma.classSession.findMany({
    where: { startsAt: { gte: from, lte: to } },
    include: { classroom: { select: { id: true, name: true } }, host: userCard, _count: { select: { attendances: true } } },
    orderBy: { startsAt: 'asc' },
  });
  res.json(sessions);
}));

router.post('/classrooms/:id/sessions', handle(async (req: AuthRequest, res) => {
  const classroom = await prisma.classroom.findUnique({ where: { id: String(req.params.id) }, select: { id: true } });
  if (!classroom) throw new AcademyError(404, 'Aula no encontrada');
  const data = sessionInput(req.body);
  const session = await prisma.classSession.create({
    data: { classroomId: classroom.id, title: data.title!, description: data.description ?? null, startsAt: data.startsAt!, endsAt: data.endsAt!, hostId: data.hostId ?? null, roomName: newRoomName() },
  });
  auditAcademy(actor(req), 'session.create', 'session', session.id, { classroomId: classroom.id, startsAt: session.startsAt });
  res.status(201).json(session);
}));

router.put('/sessions/:id', handle(async (req: AuthRequest, res) => {
  const current = await prisma.classSession.findUnique({ where: { id: String(req.params.id) } });
  if (!current) throw new AcademyError(404, 'Clase no encontrada');
  if (current.status === 'ended') throw new AcademyError(400, 'La clase ya terminó');
  const data = sessionInput(req.body, true);
  const session = await prisma.classSession.update({ where: { id: current.id }, data: { ...data, reminderSentAt: data.startsAt ? null : undefined, startReminderSentAt: data.startsAt ? null : undefined } });
  auditAcademy(actor(req), 'session.update', 'session', session.id, { startsAt: session.startsAt });
  res.json(session);
}));

router.delete('/sessions/:id', handle(async (req: AuthRequest, res) => {
  const session = await prisma.classSession.findUnique({ where: { id: String(req.params.id) } });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  const updated = await prisma.classSession.update({ where: { id: session.id }, data: { status: 'cancelled' } });
  auditAcademy(actor(req), 'session.cancel', 'session', session.id, {});
  res.json(updated);
}));

// ─── Planes ──────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpo sin tipar: se valida campo por campo
const planFields = (body: any, creating: boolean) => {
  const data: Prisma.AcademyPlanUncheckedUpdateInput = {};
  if (creating || body.name !== undefined) {
    const name = text(body.name, 80);
    if (!name) throw new AcademyError(400, 'Poné un nombre al plan');
    data.name = name;
  }
  if (body.description !== undefined) data.description = text(body.description, 1000);
  if (body.benefits !== undefined) data.benefits = Array.isArray(body.benefits) ? body.benefits.map((b: unknown) => text(b, 160)).filter(Boolean) : [];
  if (creating || body.price !== undefined) {
    const p = Number(body.price);
    if (!Number.isFinite(p) || p < 0 || p > 1e10) throw new AcademyError(400, 'Precio inválido');
    data.price = p;
  }
  if (creating || body.period !== undefined) {
    if (!isPeriod(body.period)) throw new AcademyError(400, 'Período inválido');
    data.period = body.period;
  }
  if (body.includesAllClassrooms !== undefined) data.includesAllClassrooms = !!body.includesAllClassrooms;
  if (body.classroomIds !== undefined) data.classroomIds = Array.isArray(body.classroomIds) ? body.classroomIds.filter((x: unknown) => typeof x === 'string').slice(0, 200) : [];
  if (body.eligibility !== undefined) {
    if (!ELIGIBILITY.includes(body.eligibility)) throw new AcademyError(400, 'Elegibilidad inválida');
    data.eligibility = body.eligibility;
  }
  if (body.isActive !== undefined) data.isActive = !!body.isActive;
  if (body.order !== undefined) data.order = parseInt(body.order, 10) || 0;
  return data;
};

router.get('/plans', handle(async (_req, res) => {
  const plans = await prisma.academyPlan.findMany({
    include: { _count: { select: { memberships: { where: { status: 'active' } } } } },
    orderBy: [{ order: 'asc' }, { price: 'asc' }],
  });
  res.json(plans);
}));

router.post('/plans', handle(async (req: AuthRequest, res) => {
  const plan = await prisma.academyPlan.create({ data: planFields(req.body, true) as Prisma.AcademyPlanUncheckedCreateInput });
  auditAcademy(actor(req), 'plan.create', 'plan', plan.id, { name: plan.name, price: plan.price, period: plan.period });
  res.status(201).json(plan);
}));

router.put('/plans/:id', handle(async (req: AuthRequest, res) => {
  const current = await prisma.academyPlan.findUnique({ where: { id: String(req.params.id) } });
  if (!current) throw new AcademyError(404, 'Plan no encontrado');
  const plan = await prisma.academyPlan.update({ where: { id: current.id }, data: planFields(req.body, false) });
  auditAcademy(actor(req), 'plan.update', 'plan', plan.id, { price: { from: current.price, to: plan.price }, isActive: plan.isActive });
  res.json(plan);
}));

router.delete('/plans/:id', handle(async (req: AuthRequest, res) => {
  const plan = await prisma.academyPlan.findUnique({ where: { id: String(req.params.id) }, include: { _count: { select: { memberships: true } } } });
  if (!plan) throw new AcademyError(404, 'Plan no encontrado');
  if (plan._count.memberships) throw new AcademyError(409, 'El plan tiene membresías. Desactivalo para que no se pueda contratar más.');
  await prisma.academyPlan.delete({ where: { id: plan.id } });
  auditAcademy(actor(req), 'plan.delete', 'plan', plan.id, { name: plan.name });
  res.json({ success: true });
}));

// ─── Membresías ──────────────────────────────────────────────────────────────

router.get('/memberships', handle(async (req, res) => {
  const status = text(req.query.status, 30);
  const memberships = await prisma.academyMembership.findMany({
    where: status ? { status } : {},
    include: { user: userCard, plan: { select: { id: true, name: true, period: true, price: true } } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  res.json(memberships);
}));

/** Activa una membresía: si ya tiene una activa del mismo plan, se extiende desde su vencimiento. */
const activateMembership = async (membershipId: string, paid: number, approverId: string) => {
  const m = await prisma.academyMembership.findUnique({ where: { id: membershipId }, include: { plan: true } });
  if (!m) throw new AcademyError(404, 'Membresía no encontrada');
  const current = await prisma.academyMembership.findFirst({
    where: { userId: m.userId, planId: m.planId, status: 'active', id: { not: m.id }, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: 'desc' },
  });
  const from = current?.expiresAt ?? new Date();
  const updated = await prisma.$transaction(async (tx) => {
    if (current) await tx.academyMembership.update({ where: { id: current.id }, data: { status: 'cancelled', notes: `Renovada por ${m.id}` } });
    return tx.academyMembership.update({
      where: { id: m.id },
      data: { status: 'active', paidAmount: paid, approvedAt: new Date(), approvedById: approverId, startsAt: current?.startsAt ?? new Date(), expiresAt: addPeriod(from, m.plan.period), reminderSentAt: null },
    });
  });
  return { updated, plan: m.plan };
};

router.patch('/memberships/:id', handle(async (req: AuthRequest, res) => {
  const m = await prisma.academyMembership.findUnique({ where: { id: String(req.params.id) }, include: { plan: true } });
  if (!m) throw new AcademyError(404, 'Membresía no encontrada');
  const action = req.body.action as string;
  if (action === 'approve') {
    if (m.status !== 'pending_approval') throw new AcademyError(400, 'La membresía no está pendiente de aprobación');
    const amount = Number(req.body.amount ?? m.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new AcademyError(400, 'Monto inválido');
    const { updated, plan } = await activateMembership(m.id, amount, actor(req));
    auditAcademy(actor(req), 'membership.approve', 'membership', m.id, { userId: m.userId, amount });
    sendPushToUser(m.userId, { title: 'Membresía activada', body: `Tu plan "${plan.name}" está activo hasta el ${updated.expiresAt!.toLocaleDateString('es-PY')}.`, url: '/ingenio/aula', tag: 'success' }).catch(() => {});
    return res.json(updated);
  }
  if (action === 'reject') {
    if (m.status !== 'pending_approval') throw new AcademyError(400, 'La membresía no está pendiente de aprobación');
    const updated = await prisma.academyMembership.update({ where: { id: m.id }, data: { status: 'rejected', notes: text(req.body.notes, 500) } });
    auditAcademy(actor(req), 'membership.reject', 'membership', m.id, { userId: m.userId });
    sendPushToUser(m.userId, { title: 'Pago no aprobado', body: 'Revisá el comprobante de tu membresía o contactá a soporte.', url: '/ingenio/aula/membresia', tag: 'warning' }).catch(() => {});
    return res.json(updated);
  }
  if (action === 'suspend' || action === 'reactivate') {
    const status = action === 'suspend' ? 'suspended' : 'active';
    if (action === 'reactivate' && (!m.expiresAt || m.expiresAt < new Date())) throw new AcademyError(400, 'Está vencida: extendela en vez de reactivarla');
    const updated = await prisma.academyMembership.update({ where: { id: m.id }, data: { status } });
    auditAcademy(actor(req), `membership.${action}`, 'membership', m.id, { userId: m.userId });
    return res.json(updated);
  }
  if (action === 'extend') {
    const days = parseInt(req.body.days, 10);
    if (!Number.isFinite(days) || days < 1 || days > 730) throw new AcademyError(400, 'Días inválidos (1 a 730)');
    const base = m.expiresAt && m.expiresAt > new Date() ? m.expiresAt : new Date();
    const updated = await prisma.academyMembership.update({
      where: { id: m.id },
      data: { status: 'active', expiresAt: new Date(base.getTime() + days * 24 * 60 * 60 * 1000), startsAt: m.startsAt ?? new Date(), reminderSentAt: null },
    });
    auditAcademy(actor(req), 'membership.extend', 'membership', m.id, { userId: m.userId, days });
    return res.json(updated);
  }
  throw new AcademyError(400, 'Acción inválida');
}));

// Membresía otorgada por el admin (sin pago)
router.post('/memberships', handle(async (req: AuthRequest, res) => {
  const userId = text(req.body.userId, 64);
  const planId = text(req.body.planId, 64);
  if (!userId || !planId) throw new AcademyError(400, 'Elegí la cuenta y el plan');
  const [user, plan] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.academyPlan.findUnique({ where: { id: planId } }),
  ]);
  if (!user || !plan) throw new AcademyError(404, 'Cuenta o plan no encontrado');
  const created = await prisma.academyMembership.create({ data: { userId, planId, status: 'pending_approval', amount: 0, paymentMethod: 'ADMIN' } });
  const { updated } = await activateMembership(created.id, 0, actor(req));
  auditAcademy(actor(req), 'membership.grant', 'membership', created.id, { userId, planId });
  sendPushToUser(userId, { title: 'Te otorgaron una membresía', body: `Plan "${plan.name}" activo hasta el ${updated.expiresAt!.toLocaleDateString('es-PY')}.`, url: '/ingenio/aula', tag: 'success' }).catch(() => {});
  res.status(201).json(updated);
}));

// ─── Egresados ───────────────────────────────────────────────────────────────

router.patch('/graduates/:userId', handle(async (req: AuthRequest, res) => {
  const userId = req.params.userId as string;
  const graduated = !!req.body.graduated;
  const student = await prisma.ingenioStudent.findUnique({ where: { userId } });
  if (!student) throw new AcademyError(404, 'La cuenta no tiene perfil de alumno de Ingenio');
  const updated = await prisma.ingenioStudent.update({ where: { userId }, data: { graduatedAt: graduated ? (student.graduatedAt ?? new Date()) : null } });
  auditAcademy(actor(req), graduated ? 'graduate.mark' : 'graduate.unmark', 'user', userId, {});
  res.json(updated);
}));

router.get('/students', handle(async (req, res) => {
  const q = text(req.query.q, 80);
  const students = await prisma.ingenioStudent.findMany({
    where: q ? { user: { OR: [{ email: { contains: q, mode: 'insensitive' } }, { firstName: { contains: q, mode: 'insensitive' } }, { lastName: { contains: q, mode: 'insensitive' } }] } } : {},
    include: { user: userCard },
    orderBy: { joinedAt: 'desc' },
    take: 200,
  });
  res.json(students);
}));

// ─── Configuración y auditoría ───────────────────────────────────────────────

router.get('/settings', handle(async (_req, res) => {
  res.json(await getAcademySettings());
}));

router.put('/settings', handle(async (req: AuthRequest, res) => {
  const before = await getAcademySettings();
  const map: Record<string, string> = {
    maxLive: 'academy_max_live_participants',
    graceDays: 'academy_grace_days',
    waitlistEnabled: 'academy_waitlist_enabled',
    storageQuotaMb: 'academy_storage_quota_mb',
  };
  for (const [field, key] of Object.entries(map)) {
    if (req.body[field] === undefined) continue;
    const value = String(field === 'waitlistEnabled' ? !!req.body[field] : parseInt(req.body[field], 10));
    if (value === 'NaN') throw new AcademyError(400, `Valor inválido en ${field}`);
    const def = ACADEMY_SETTINGS.find((s) => s.key === key)!;
    await prisma.systemSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value, group: 'academia', isPublic: false, description: def.description },
    });
  }
  const after = await getAcademySettings();
  auditAcademy(actor(req), 'settings.update', 'settings', null, { before, after });
  res.json(after);
}));

router.get('/audit', handle(async (req, res) => {
  const take = Math.min(500, parseInt(String(req.query.limit ?? '200'), 10) || 200);
  const logs = await prisma.academyAuditLog.findMany({ include: { actor: userCard }, orderBy: { createdAt: 'desc' }, take });
  res.json(logs);
}));

export default router;
