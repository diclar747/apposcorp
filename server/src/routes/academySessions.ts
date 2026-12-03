import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { sendPushToUsers } from '../services/pushService.js';
import { AcademyError, accessibleMemberIds, auditAcademy, getClassroomRole, handle } from '../services/academyService.js';

// Historial de clases de un aula (admin y equipo del aula): filtros, páginas, estadísticas de asistencia,
// reporte por clase (quién entró, minutos, pico de conectados, ausentes) y eliminar.
const router = Router();
router.use(authenticate);

const TZ = '-03:00'; // hora de Paraguay
const STATUSES = ['all', 'pending', 'live', 'ended', 'missed', 'cancelled'] as const;
type StatusFilter = (typeof STATUSES)[number];

/** Solo el admin o el equipo del aula ven el historial. Borrar: admin o capacitador con permiso de programar. */
const staffAccess = async (req: AuthRequest, classroomId: string) => {
  const role = await getClassroomRole(req.user!, classroomId);
  if (!role || role.role === 'member') throw new AcademyError(404, 'Aula no encontrada');
  return { role, canDelete: role.role === 'admin' || (role.permissions ?? []).includes('sessions.create') };
};

const parseDay = (v: unknown, end: boolean) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T${end ? '23:59:59.999' : '00:00:00'}${TZ}`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const statusWhere = (status: StatusFilter, now: Date): Prisma.ClassSessionWhereInput => {
  switch (status) {
    case 'pending': return { status: 'scheduled', endsAt: { gte: now } };
    case 'missed': return { status: 'scheduled', endsAt: { lt: now } }; // programada y nunca se abrió
    case 'live': return { status: 'live' };
    case 'ended': return { status: 'ended' };
    case 'cancelled': return { status: 'cancelled' };
    default: return {};
  }
};

type AttRow = { sessionId: string; userId: string; role: string; joinedAt: Date; lastJoinAt: Date; leftAt: Date | null; durationSec: number };

/** Segundos reales de una asistencia (si sigue conectado, suma lo que lleva la conexión actual). */
const secondsOf = (a: AttRow, now: number) => a.durationSec + (a.leftAt ? 0 : Math.max(0, Math.min(12 * 3600, Math.round((now - a.lastJoinAt.getTime()) / 1000))));

/** Pico estimado con los horarios de entrada/salida (para clases anteriores a que se guardara el pico). */
const estimatePeak = (rows: AttRow[], now: number) => {
  const events: [number, number][] = [];
  for (const r of rows) {
    events.push([r.joinedAt.getTime(), 1]);
    events.push([(r.leftAt ?? new Date(now)).getTime(), -1]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0; let peak = 0;
  for (const [, d] of events) { cur += d; peak = Math.max(peak, cur); }
  return peak;
};

const statsFor = (session: { peakLive: number; startedAt: Date | null; endedAt: Date | null; startsAt: Date; endsAt: Date; status: string }, rows: AttRow[], members: number, now: number) => {
  const students = rows.filter((r) => r.role === 'student');
  const totalSec = rows.reduce((s, r) => s + secondsOf(r, now), 0);
  const studentSec = students.reduce((s, r) => s + secondsOf(r, now), 0);
  const end = session.endedAt ?? (session.status === 'live' ? new Date(now) : null);
  return {
    attendees: rows.length,
    students: students.length,
    staff: rows.length - students.length,
    online: rows.filter((r) => !r.leftAt).length,
    peak: Math.max(session.peakLive, rows.length ? estimatePeak(rows, now) : 0),
    totalMinutes: Math.round(totalSec / 60),
    avgStudentMinutes: students.length ? Math.round(studentSec / students.length / 60) : 0,
    plannedMinutes: Math.round((session.endsAt.getTime() - session.startsAt.getTime()) / 60000),
    actualMinutes: session.startedAt && end ? Math.max(0, Math.round((end.getTime() - session.startedAt.getTime()) / 60000)) : null,
    members,
    attendanceRate: members ? Math.min(100, Math.round((students.length / members) * 100)) : null,
  };
};

const hostSelect = { select: { id: true, firstName: true, lastName: true } } as const;
const attSelect = { sessionId: true, userId: true, role: true, joinedAt: true, lastJoinAt: true, leftAt: true, durationSec: true } as const;

/** Historial del aula con buscador, estado, rango de fechas y páginas de 15. */
router.get('/classroom/:classroomId', handle(async (req: AuthRequest, res) => {
  const classroomId = String(req.params.classroomId);
  const { canDelete } = await staffAccess(req, classroomId);
  const now = new Date();
  const status: StatusFilter = (STATUSES as readonly string[]).includes(String(req.query.status)) ? (req.query.status as StatusFilter) : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const from = parseDay(req.query.from, false);
  const to = parseDay(req.query.to, true);
  const exporting = req.query.export === '1';
  const pageSize = exporting ? 2000 : Math.min(50, Math.max(5, Number(req.query.pageSize) || 15));
  const page = exporting ? 1 : Math.max(1, Math.floor(Number(req.query.page) || 1));

  const base: Prisma.ClassSessionWhereInput = {
    classroomId,
    ...(from || to ? { startsAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(q ? {
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { host: { OR: [{ firstName: { contains: q, mode: 'insensitive' } }, { lastName: { contains: q, mode: 'insensitive' } }] } },
      ],
    } : {}),
  };
  const where = { ...base, ...statusWhere(status, now) };

  const [total, rows, counts, members] = await Promise.all([
    prisma.classSession.count({ where }),
    prisma.classSession.findMany({
      where,
      include: { host: hostSelect },
      // Pendientes: la más próxima primero. El resto: lo más reciente primero
      orderBy: { startsAt: status === 'pending' ? 'asc' : 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    Promise.all(STATUSES.map((s) => prisma.classSession.count({ where: { ...base, ...statusWhere(s, now) } }))),
    accessibleMemberIds(classroomId).then((ids) => ids.length),
  ]);

  const ids = rows.map((r) => r.id);
  const att = ids.length ? await prisma.sessionAttendance.findMany({ where: { sessionId: { in: ids } }, select: attSelect }) : [];
  const nowMs = now.getTime();
  const items = rows.map((s) => {
    const mine = att.filter((a) => a.sessionId === s.id);
    const missed = s.status === 'scheduled' && s.endsAt < now;
    return {
      id: s.id, title: s.title, description: s.description, startsAt: s.startsAt, endsAt: s.endsAt,
      status: missed ? 'missed' : s.status, startedAt: s.startedAt, endedAt: s.endedAt, host: s.host,
      stats: statsFor(s, mine, members, nowMs),
    };
  });

  // Resumen del período filtrado (sin importar el estado elegido)
  const allAtt = await prisma.sessionAttendance.findMany({ where: { session: base }, select: { ...attSelect } });
  const studentIds = new Set(allAtt.filter((a) => a.role === 'student').map((a) => a.userId));
  res.json({
    items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), canDelete, members,
    counts: Object.fromEntries(STATUSES.map((s, i) => [s, counts[i]])),
    summary: {
      totalMinutes: Math.round(allAtt.reduce((sum, a) => sum + secondsOf(a, nowMs), 0) / 60),
      attendances: allAtt.filter((a) => a.role === 'student').length,
      uniqueStudents: studentIds.size,
    },
  });
}));

/** Reporte completo de una clase: estadísticas, cada asistente (entrada, salida, minutos, conexiones) y ausentes. */
router.get('/:id/report', handle(async (req: AuthRequest, res) => {
  const session = await prisma.classSession.findUnique({ where: { id: String(req.params.id) }, include: { host: hostSelect, classroom: { select: { id: true, name: true } } } });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  const { canDelete } = await staffAccess(req, session.classroomId);
  const now = Date.now();
  const [rows, memberIds] = await Promise.all([
    prisma.sessionAttendance.findMany({
      where: { sessionId: session.id },
      select: { ...attSelect, connections: true, user: { select: { id: true, firstName: true, lastName: true, email: true, avatar: true } } },
      orderBy: { joinedAt: 'asc' },
    }),
    accessibleMemberIds(session.classroomId),
  ]);
  const attended = new Set(rows.map((r) => r.userId));
  const absentIds = session.status === 'cancelled' ? [] : memberIds.filter((id) => !attended.has(id));
  const absent = absentIds.length ? await prisma.user.findMany({ where: { id: { in: absentIds } }, select: { id: true, firstName: true, lastName: true, email: true }, orderBy: { firstName: 'asc' } }) : [];
  const missed = session.status === 'scheduled' && session.endsAt.getTime() < now;
  res.json({
    session: {
      id: session.id, title: session.title, description: session.description, startsAt: session.startsAt, endsAt: session.endsAt,
      status: missed ? 'missed' : session.status, startedAt: session.startedAt, endedAt: session.endedAt, host: session.host, classroom: session.classroom,
    },
    stats: statsFor(session, rows, memberIds.length, now),
    attendees: rows.map((r) => ({
      userId: r.userId, user: r.user, role: r.role, joinedAt: r.joinedAt, leftAt: r.leftAt, online: !r.leftAt && session.status === 'live',
      minutes: Math.round(secondsOf(r, now) / 60), connections: r.connections,
    })),
    absent,
    canDelete,
  });
}));

/** Eliminar una clase del historial (con su asistencia). Si estaba por darse, se avisa a los alumnos. */
router.delete('/:id', handle(async (req: AuthRequest, res) => {
  const session = await prisma.classSession.findUnique({ where: { id: String(req.params.id) }, include: { classroom: { select: { name: true } }, _count: { select: { attendances: true } } } });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  const { canDelete } = await staffAccess(req, session.classroomId);
  if (!canDelete) throw new AcademyError(403, 'No tenés permiso para eliminar clases');
  if (session.status === 'live') throw new AcademyError(400, 'La clase está en vivo: finalizala desde la sala antes de eliminarla');
  const upcoming = session.status === 'scheduled' && session.endsAt.getTime() > Date.now();
  await prisma.classSession.delete({ where: { id: session.id } });
  auditAcademy(req.user!.userId, 'session.delete', 'session', session.id, {
    classroomId: session.classroomId, title: session.title, startsAt: session.startsAt, status: session.status, attendances: session._count.attendances,
  });
  if (upcoming) {
    const members = await accessibleMemberIds(session.classroomId);
    sendPushToUsers(members, {
      title: 'Clase cancelada',
      body: `"${session.title}" de ${session.classroom.name} ya no se va a dar.`,
      url: `/ingenio/aula/${session.classroomId}`,
      tag: 'warning',
    }).catch(() => {});
  }
  res.json({ ok: true });
}));

export default router;
