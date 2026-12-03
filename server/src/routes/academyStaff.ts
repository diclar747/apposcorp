import { Router, Response, NextFunction } from 'express';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import {
  AcademyError, STAFF_PERMISSIONS, STAFF_TITLES, StaffPermission, auditAcademy, canManageAccess, countSeats, generateAccessCode,
  getActiveStaff, getClassroomRole, handle, newRoomName, parseDate, resolveAccessRequest, sessionInput, staffCan, staffState, userCard,
} from '../services/academyService.js';

// Panel del capacitador. Requiere rol `academic` y ficha vigente; /me responde siempre (para mostrar "vencida").
const router = Router();
router.use(authenticate);

type StaffRequest = AuthRequest & { staff?: NonNullable<Awaited<ReturnType<typeof getActiveStaff>>> };

router.get('/me', handle(async (req: AuthRequest, res) => {
  const staff = await prisma.academyStaff.findUnique({ where: { userId: req.user!.userId } });
  const isAdmin = req.user!.roles.includes('superadmin');
  res.json({
    staff: staff && {
      ...staff,
      titleLabel: STAFF_TITLES[staff.title as keyof typeof STAFF_TITLES]?.label ?? staff.title,
      permissionLabels: staff.permissions.map((p) => STAFF_PERMISSIONS[p as StaffPermission]).filter(Boolean),
    },
    state: isAdmin && !staff ? 'admin' : staffState(staff),
    hasRole: req.user!.roles.includes('academic'),
  });
}));

/** Solo capacitadores vigentes. El superadmin también entra (para revisar el panel). */
const requireActiveStaff = handle(async (req: StaffRequest, _res: Response, next: NextFunction) => {
  if (req.user!.roles.includes('superadmin')) return next();
  if (!req.user!.roles.includes('academic')) throw new AcademyError(403, 'No sos capacitador de la Academia');
  const staff = await getActiveStaff(req.user!.userId);
  if (!staff) throw new AcademyError(403, 'Tu habilitación de capacitador no está vigente. Contactá al administrador.');
  req.staff = staff;
  next();
});
router.use(requireActiveStaff);

const isAdmin = (req: StaffRequest) => req.user!.roles.includes('superadmin');
const can = (req: StaffRequest, perm: StaffPermission) => isAdmin(req) || staffCan(req.staff ?? null, perm);
const requirePerm = (req: StaffRequest, perm: StaffPermission) => {
  if (!can(req, perm)) throw new AcademyError(403, `No tenés permiso para: ${STAFF_PERMISSIONS[perm]}`);
};

/** Ids de aulas que ve este capacitador: asignadas, o todas con classrooms.manage. */
const myClassroomIds = async (req: StaffRequest): Promise<string[] | 'all'> => {
  if (can(req, 'classrooms.manage')) return 'all';
  const rows = await prisma.classroomStaff.findMany({ where: { userId: req.user!.userId }, select: { classroomId: true } });
  return rows.map((r) => r.classroomId);
};
const classroomWhere = (ids: string[] | 'all') => (ids === 'all' ? {} : { id: { in: ids } });

/** El aula tiene que ser suya (404 si no, para no revelar aulas ajenas). */
const requireMyClassroom = async (req: StaffRequest, classroomId: string) => {
  const role = await getClassroomRole(req.user!, classroomId);
  if (!role || role.role === 'member') throw new AcademyError(404, 'Aula no encontrada');
  return role;
};

router.get('/dashboard', handle(async (req: StaffRequest, res) => {
  const ids = await myClassroomIds(req);
  const now = new Date();
  const [classrooms, upcoming, students] = await Promise.all([
    prisma.classroom.findMany({
      where: { ...classroomWhere(ids), status: { not: 'closed' } },
      include: { _count: { select: { enrollments: { where: { status: 'active' } }, sessions: { where: { status: { in: ['scheduled', 'live'] }, endsAt: { gt: now } } } } } },
      orderBy: { name: 'asc' },
    }),
    prisma.classSession.findMany({
      where: { classroom: classroomWhere(ids), status: { in: ['scheduled', 'live'] }, endsAt: { gt: now } },
      include: { classroom: { select: { id: true, name: true } } },
      orderBy: { startsAt: 'asc' },
      take: 10,
    }),
    prisma.classroomEnrollment.findMany({
      where: { status: 'active', classroom: classroomWhere(ids) },
      select: { userId: true },
      distinct: ['userId'],
    }),
  ]);
  res.json({
    staff: req.staff ? { title: req.staff.title, permissions: req.staff.permissions, expiresAt: req.staff.expiresAt } : null,
    classrooms,
    nextSession: upcoming[0] ?? null,
    upcoming,
    stats: {
      classrooms: classrooms.length,
      students: students.length,
      sessionsThisWeek: upcoming.filter((s) => s.startsAt.getTime() - now.getTime() < 7 * 24 * 60 * 60 * 1000).length,
      liveNow: upcoming.filter((s) => s.status === 'live').length,
    },
  });
}));

router.get('/classrooms', handle(async (req: StaffRequest, res) => {
  const ids = await myClassroomIds(req);
  const classrooms = await prisma.classroom.findMany({
    where: classroomWhere(ids),
    include: {
      staff: { where: { userId: req.user!.userId }, select: { role: true } },
      _count: { select: { enrollments: { where: { status: 'active' } }, sessions: { where: { status: { in: ['scheduled', 'live'] }, endsAt: { gt: new Date() } } } } },
    },
    orderBy: [{ status: 'asc' }, { name: 'asc' }],
  });
  res.json(classrooms);
}));

router.get('/classrooms/:id', handle(async (req: StaffRequest, res) => {
  const role = await requireMyClassroom(req, String(req.params.id));
  const showStudents = can(req, 'students.view');
  const classroom = await prisma.classroom.findUnique({
    where: { id: String(req.params.id) },
    include: {
      staff: { include: { user: userCard } },
      enrollments: showStudents ? { where: { status: { in: ['active', 'waitlist', 'requested'] } }, include: { user: userCard }, orderBy: { joinedAt: 'asc' } } : false,
      sessions: { include: { host: userCard, _count: { select: { attendances: true } } }, orderBy: { startsAt: 'desc' }, take: 100 },
    },
  });
  if (!classroom) throw new AcademyError(404, 'Aula no encontrada');
  const manageAccess = await canManageAccess(req.user!, classroom.id);
  res.json({
    ...classroom,
    accessCode: manageAccess ? classroom.accessCode : null,
    seats: await countSeats(classroom.id),
    myRole: role.staffRole ?? role.role,
    can: {
      manageAccess,
      createSessions: can(req, 'sessions.create'),
      host: can(req, 'sessions.host'),
      viewStudents: showStudents,
      attendance: can(req, 'attendance.manage'),
      moderate: can(req, 'chat.moderate'),
      upload: can(req, 'library.upload'),
    },
  });
}));

// Código para compartir y pedidos de ingreso (docentes con permiso de ver alumnos)
router.post('/classrooms/:id/code', handle(async (req: StaffRequest, res) => {
  const id = String(req.params.id);
  if (!(await canManageAccess(req.user!, id))) throw new AcademyError(403, 'No tenés permiso para gestionar el acceso al aula');
  const c = await prisma.classroom.findUnique({ where: { id }, select: { name: true, accessCode: true } });
  if (!c) throw new AcademyError(404, 'Aula no encontrada');
  const updated = await prisma.classroom.update({ where: { id }, data: { accessCode: await generateAccessCode(c.name) }, select: { accessCode: true } });
  auditAcademy(req.user!.userId, 'classroom.code.regenerate', 'classroom', id, { from: c.accessCode, to: updated.accessCode });
  res.json(updated);
}));

router.post('/enrollments/:id', handle(async (req: StaffRequest, res) => {
  const e = await prisma.classroomEnrollment.findUnique({ where: { id: String(req.params.id) }, select: { id: true, classroomId: true } });
  if (!e || !(await canManageAccess(req.user!, e.classroomId))) throw new AcademyError(404, 'Solicitud no encontrada');
  const action = req.body.action === 'admit' ? 'admit' : req.body.action === 'reject' ? 'reject' : null;
  if (!action) throw new AcademyError(400, 'Acción inválida');
  res.json(await resolveAccessRequest(e.id, action, req.user!.userId, !!req.body.ignoreCapacity));
}));

router.get('/calendar', handle(async (req: StaffRequest, res) => {
  const ids = await myClassroomIds(req);
  const from = parseDate(req.query.from) ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const to = parseDate(req.query.to) ?? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
  const sessions = await prisma.classSession.findMany({
    where: { classroom: classroomWhere(ids), startsAt: { gte: from, lte: to } },
    include: { classroom: { select: { id: true, name: true } }, host: userCard },
    orderBy: { startsAt: 'asc' },
  });
  res.json(sessions);
}));

router.post('/classrooms/:id/sessions', handle(async (req: StaffRequest, res) => {
  requirePerm(req, 'sessions.create');
  await requireMyClassroom(req, String(req.params.id));
  const data = sessionInput(req.body);
  const session = await prisma.classSession.create({
    data: {
      classroomId: String(req.params.id),
      title: data.title!,
      description: data.description ?? null,
      startsAt: data.startsAt!,
      endsAt: data.endsAt!,
      hostId: req.user!.userId,
      roomName: newRoomName(),
    },
  });
  auditAcademy(req.user!.userId, 'session.create', 'session', session.id, { classroomId: String(req.params.id), startsAt: session.startsAt });
  res.status(201).json(session);
}));

const mySession = async (req: StaffRequest) => {
  const session = await prisma.classSession.findUnique({ where: { id: String(req.params.id) } });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  await requireMyClassroom(req, session.classroomId);
  return session;
};

router.put('/sessions/:id', handle(async (req: StaffRequest, res) => {
  requirePerm(req, 'sessions.create');
  const current = await mySession(req);
  if (current.status === 'ended' || current.status === 'cancelled') throw new AcademyError(400, 'La clase ya terminó o fue cancelada');
  // El docente no elige anfitrión: queda quien la creó
  const data = sessionInput(req.body, true);
  delete data.hostId;
  const session = await prisma.classSession.update({
    where: { id: current.id },
    data: { ...data, reminderSentAt: data.startsAt ? null : undefined, startReminderSentAt: data.startsAt ? null : undefined },
  });
  auditAcademy(req.user!.userId, 'session.update', 'session', session.id, { startsAt: session.startsAt });
  res.json(session);
}));

router.delete('/sessions/:id', handle(async (req: StaffRequest, res) => {
  requirePerm(req, 'sessions.create');
  const current = await mySession(req);
  if (current.status === 'live') throw new AcademyError(400, 'La clase está en vivo: finalizala desde la sala');
  const session = await prisma.classSession.update({ where: { id: current.id }, data: { status: 'cancelled' } });
  auditAcademy(req.user!.userId, 'session.cancel', 'session', session.id, {});
  res.json(session);
}));

export default router;
