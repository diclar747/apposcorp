import crypto from 'crypto';
import type { Prisma } from '@prisma/client';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { prisma } from '../utils/prisma.js';
import { sendPushToUser } from './pushService.js';
import { emitToManagers, emitToUser } from './realtimeHub.js';

// Academia Digital de Ingenio Millonario.
// - Capacitador = rol global `academic` + ficha AcademyStaff activa y vigente (su "membresía").
// - Acceso a un aula: superadmin, staff asignado (o coordinador con classrooms.manage) o alumno con inscripción vigente.
// - Dos límites por aula: inscriptos (maxEnrolled) y conectados a la vez en vivo (maxLive, con tope global).

// ─── Permisos ────────────────────────────────────────────────────────────────

export const STAFF_PERMISSIONS = {
  'classrooms.manage': 'Ver y gestionar todas las aulas (no solo las asignadas)',
  'sessions.create': 'Crear y reprogramar clases',
  'sessions.host': 'Dar clases en vivo',
  'library.upload': 'Subir materiales',
  'chat.moderate': 'Moderar el chat',
  'students.view': 'Ver alumnos y su progreso',
  'attendance.manage': 'Gestionar asistencia',
  'evaluations.grade': 'Corregir evaluaciones',
  'reports.view': 'Ver reportes',
  'content.review': 'Revisar aportes de egresados',
} as const;
export type StaffPermission = keyof typeof STAFF_PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(STAFF_PERMISSIONS) as StaffPermission[];

export const STAFF_TITLES = {
  coordinator: { label: 'Coordinador académico', permissions: ALL_PERMISSIONS },
  teacher: {
    label: 'Docente',
    permissions: ['sessions.create', 'sessions.host', 'library.upload', 'chat.moderate', 'students.view', 'attendance.manage', 'evaluations.grade', 'reports.view'],
  },
  moderator: { label: 'Moderador', permissions: ['chat.moderate', 'students.view'] },
  instructor: { label: 'Instructor asociado', permissions: ['sessions.host', 'library.upload', 'students.view'] },
} as const satisfies Record<string, { label: string; permissions: readonly StaffPermission[] }>;
export type StaffTitle = keyof typeof STAFF_TITLES;

export const isStaffTitle = (v: unknown): v is StaffTitle => typeof v === 'string' && v in STAFF_TITLES;
export const cleanPermissions = (v: unknown): StaffPermission[] =>
  Array.isArray(v) ? [...new Set(v.filter((p): p is StaffPermission => typeof p === 'string' && p in STAFF_PERMISSIONS))] : [];

// ─── Configuración ───────────────────────────────────────────────────────────

export const ACADEMY_SETTINGS = [
  { key: 'academy_max_live_participants', default: '10', description: 'Máximo de personas conectadas a la vez en una clase en vivo (tope para todas las aulas)' },
  { key: 'academy_grace_days', default: '3', description: 'Días de gracia después del vencimiento de una membresía' },
  { key: 'academy_waitlist_enabled', default: 'true', description: 'Permitir lista de espera cuando un aula se llena' },
  { key: 'academy_storage_quota_mb', default: '2048', description: 'Cuota de almacenamiento por aula (MB)' },
] as const;

export const ensureAcademySettings = async () => {
  for (const s of ACADEMY_SETTINGS) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: {},
      create: { key: s.key, value: s.default, group: 'academia', isPublic: false, description: s.description },
    });
  }
};

export interface AcademySettings { maxLive: number; graceDays: number; waitlistEnabled: boolean; storageQuotaMb: number }

export const getAcademySettings = async (): Promise<AcademySettings> => {
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: ACADEMY_SETTINGS.map((s) => s.key) } } });
  const get = (key: string) => rows.find((r) => r.key === key)?.value ?? ACADEMY_SETTINGS.find((s) => s.key === key)!.default;
  const int = (key: string, min: number, max: number) => {
    const n = parseInt(get(key), 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : parseInt(ACADEMY_SETTINGS.find((s) => s.key === key)!.default, 10);
  };
  return {
    maxLive: int('academy_max_live_participants', 2, 500),
    graceDays: int('academy_grace_days', 0, 60),
    waitlistEnabled: get('academy_waitlist_enabled') !== 'false',
    storageQuotaMb: int('academy_storage_quota_mb', 10, 1_000_000),
  };
};

// ─── Auditoría ───────────────────────────────────────────────────────────────

export const auditAcademy = (actorId: string | null, action: string, entity: string, entityId: string | null, details?: Record<string, unknown>) =>
  prisma.academyAuditLog
    .create({ data: { actorId, action, entity, entityId, details: (details ?? undefined) as Prisma.InputJsonValue | undefined } })
    .catch((e) => console.error('[academia] auditoría', e));

// ─── Capacitadores ───────────────────────────────────────────────────────────

/** Ficha de capacitador vigente (activa y no vencida) con rol `academic`, o null. */
export const getActiveStaff = async (userId: string) => {
  const staff = await prisma.academyStaff.findUnique({ where: { userId }, include: { user: { select: { roles: true } } } });
  if (!staff || staff.status !== 'active') return null;
  if (staff.expiresAt && staff.expiresAt < new Date()) return null;
  if (staff.startsAt > new Date()) return null;
  if (!staff.user.roles.includes('academic')) return null;
  return staff;
};

export const staffCan = (staff: { permissions: string[] } | null, perm: StaffPermission) => !!staff?.permissions.includes(perm);

/** Estado legible de la ficha (para paneles): active | suspended | expired | scheduled | none */
export const staffState = (staff: { status: string; startsAt: Date; expiresAt: Date | null } | null) => {
  if (!staff) return 'none';
  if (staff.status !== 'active') return 'suspended';
  if (staff.expiresAt && staff.expiresAt < new Date()) return 'expired';
  if (staff.startsAt > new Date()) return 'scheduled';
  return 'active';
};

// ─── Elegibilidad y membresías ───────────────────────────────────────────────

export const hasIngenioAccess = async (userId: string) => {
  const [sub, user] = await Promise.all([
    prisma.ingenioSubscription.findUnique({ where: { userId }, select: { status: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { ingenioAccess: true } }),
  ]);
  return sub?.status === 'ACTIVE' || !!user?.ingenioAccess;
};

export const isGraduate = async (userId: string) =>
  !!(await prisma.ingenioStudent.findUnique({ where: { userId }, select: { graduatedAt: true } }))?.graduatedAt;

/** any = cualquier cuenta OSCORP · ingenio = con Ingenio activo · graduate = egresado marcado por el admin */
export const meetsEligibility = async (userId: string, eligibility: string) => {
  if (eligibility === 'any') return true;
  if (eligibility === 'graduate') return isGraduate(userId);
  return hasIngenioAccess(userId);
};

export const ELIGIBILITY_ERROR: Record<string, string> = {
  ingenio: 'Necesitás tener Ingenio Millonario activo.',
  graduate: 'Es exclusivo para egresados de Ingenio Millonario.',
};

export const PERIOD_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };
export const isPeriod = (v: unknown, allowOnce = false): v is string =>
  typeof v === 'string' && (v in PERIOD_MONTHS || (allowOnce && v === 'once'));

export const addPeriod = (from: Date, period: string) => {
  const d = new Date(from);
  d.setMonth(d.getMonth() + (PERIOD_MONTHS[period] ?? 1));
  return d;
};

export const getActiveMemberships = (userId: string) =>
  prisma.academyMembership.findMany({
    where: { userId, status: 'active' },
    include: { plan: true },
    orderBy: { expiresAt: 'desc' },
  });

export const planCoversClassroom = (plan: { includesAllClassrooms: boolean; classroomIds: string[] }, classroomId: string) =>
  plan.includesAllClassrooms || plan.classroomIds.includes(classroomId);

// ─── Acceso a aulas ──────────────────────────────────────────────────────────

export type ClassroomRole = 'admin' | 'staff' | 'member';

/** Rol efectivo de un usuario en un aula, o null si no tiene acceso. Se valida en cada pedido. */
export const getClassroomRole = async (
  user: { userId: string; roles: string[] },
  classroomId: string,
): Promise<{ role: ClassroomRole; staffRole?: string; permissions?: string[] } | null> => {
  if (user.roles.includes('superadmin')) return { role: 'admin' };

  if (user.roles.includes('academic')) {
    const staff = await getActiveStaff(user.userId);
    if (staff) {
      const assigned = await prisma.classroomStaff.findUnique({ where: { classroomId_userId: { classroomId, userId: user.userId } } });
      if (assigned) return { role: 'staff', staffRole: assigned.role, permissions: staff.permissions };
      if (staffCan(staff, 'classrooms.manage')) return { role: 'staff', staffRole: 'coordinator', permissions: staff.permissions };
    }
  }

  const enrollment = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId, userId: user.userId } } });
  if (!enrollment || enrollment.status !== 'active') return null;
  if (enrollment.expiresAt && enrollment.expiresAt < new Date()) return null;
  if (enrollment.source === 'membership') {
    const memberships = await getActiveMemberships(user.userId);
    if (!memberships.some((m) => planCoversClassroom(m.plan, classroomId))) return null;
  }
  return { role: 'member' };
};

/** Lugares ocupados: inscriptos activos + reservados (pagos pendientes de aprobación o de pago). */
export const countSeats = (classroomId: string) =>
  prisma.classroomEnrollment.count({ where: { classroomId, status: { in: ['active', 'pending_approval', 'pending_payment'] } } });

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'aula';

export const uniqueClassroomSlug = async (name: string, exceptId?: string) => {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const found = await prisma.classroom.findUnique({ where: { slug }, select: { id: true } });
    if (!found || found.id === exceptId) return slug;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
};

/** Pasa al primero de la lista de espera cuando se libera un lugar. Aulas pagas: queda "pendiente de pago". */
export const promoteWaitlist = async (classroomId: string) => {
  const classroom = await prisma.classroom.findUnique({ where: { id: classroomId } });
  if (!classroom) return;
  const seats = await countSeats(classroomId);
  const free = classroom.maxEnrolled - seats;
  if (free <= 0) return;
  const waiting = await prisma.classroomEnrollment.findMany({
    where: { classroomId, status: 'waitlist' },
    orderBy: { joinedAt: 'asc' },
    take: free,
  });
  for (const w of waiting) {
    const paid = classroom.access === 'purchase' && classroom.price > 0;
    await prisma.classroomEnrollment.update({
      where: { id: w.id },
      data: {
        status: paid ? 'pending_payment' : 'active',
        expiresAt: !paid && classroom.access === 'purchase' && classroom.period !== 'once' ? addPeriod(new Date(), classroom.period) : w.expiresAt,
      },
    });
    sendPushToUser(w.userId, {
      title: 'Se liberó un lugar en el aula',
      body: paid ? `Ya podés completar el pago de "${classroom.name}".` : `Ya estás inscripto en "${classroom.name}".`,
      url: '/ingenio/aula',
      tag: 'info',
    }).catch(() => {});
  }
};

// ─── Billetera ───────────────────────────────────────────────────────────────

/** Debita la billetera dentro de una transacción. Falla si el saldo no alcanza (sin carreras). */
export const chargeWallet = async (tx: Prisma.TransactionClient, userId: string, amount: number, description: string, metadata: Record<string, unknown>) => {
  const wallet = await tx.wallet.findUnique({ where: { userId } });
  if (!wallet) throw new AcademyError(400, 'Necesitás una Billetera OSCORP para pagar con saldo.');
  const updated = await tx.wallet.updateMany({
    where: { id: wallet.id, balance: { gte: amount } },
    data: { balance: { decrement: amount }, totalOut: { increment: amount } },
  });
  if (!updated.count) throw new AcademyError(400, 'Saldo insuficiente en tu Billetera OSCORP.');
  return tx.transaction.create({
    data: {
      walletId: wallet.id,
      userId,
      type: 'purchase',
      amount: -amount,
      description,
      category: 'Education',
      status: 'completed',
      metadata: metadata as Prisma.InputJsonValue,
    },
  });
};

export class AcademyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ─── Notificar a los superadmin ──────────────────────────────────────────────

export const notifyAdmins = async (title: string, body: string, url: string) => {
  const admins = await prisma.user.findMany({ where: { roles: { has: 'superadmin' } }, select: { id: true } });
  for (const a of admins) sendPushToUser(a.id, { title, body, url, tag: 'info' }).catch(() => {});
};

// ─── Programador: vencimientos y recordatorios ───────────────────────────────

const DAY = 24 * 60 * 60 * 1000;

export const runMembershipMaintenance = async () => {
  const { graceDays } = await getAcademySettings();
  const now = Date.now();

  // Vencidas (pasado el período de gracia): se restringe solo lo pago; historial y aportes se conservan
  const expired = await prisma.academyMembership.findMany({
    where: { status: 'active', expiresAt: { lt: new Date(now - graceDays * DAY) } },
    include: { plan: { select: { name: true } } },
  });
  for (const m of expired) {
    const r = await prisma.academyMembership.updateMany({ where: { id: m.id, status: 'active' }, data: { status: 'expired' } });
    if (!r.count) continue;
    auditAcademy(null, 'membership.expired', 'membership', m.id, { userId: m.userId });
    sendPushToUser(m.userId, {
      title: 'Tu membresía de la Academia venció',
      body: `Renová "${m.plan.name}" para volver a tus aulas. Tu historial y certificados se conservan.`,
      url: '/ingenio/aula/membresia',
      tag: 'warning',
    }).catch(() => {});
  }

  // Aviso 3 días antes del vencimiento (una sola vez)
  const soon = await prisma.academyMembership.findMany({
    where: { status: 'active', reminderSentAt: null, expiresAt: { gt: new Date(now), lt: new Date(now + 3 * DAY) } },
    include: { plan: { select: { name: true } } },
  });
  for (const m of soon) {
    await prisma.academyMembership.update({ where: { id: m.id }, data: { reminderSentAt: new Date() } });
    sendPushToUser(m.userId, {
      title: 'Tu membresía vence pronto',
      body: `"${m.plan.name}" vence el ${m.expiresAt!.toLocaleDateString('es-PY')}. Renovala para no perder el acceso.`,
      url: '/ingenio/aula/membresia',
      tag: 'info',
    }).catch(() => {});
  }
  return { expired: expired.length, reminded: soon.length };
};

let timer: ReturnType<typeof setInterval> | null = null;
export const startAcademyScheduler = (intervalMs = 60 * 60 * 1000) => {
  if (timer) return;
  const run = () => runMembershipMaintenance().catch((e) => console.error('[academia] mantenimiento', e));
  setTimeout(run, 40_000);
  timer = setInterval(run, intervalMs);
};

// ─── Rutas: manejo de errores y validaciones comunes ─────────────────────────


/** Envuelve un handler: AcademyError → su status; el resto → 500 con log. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpo sin tipar: se valida campo por campo
export const handle = (fn: (req: any, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch((error: unknown) => {
      if (error instanceof AcademyError) return res.status(error.status).json({ error: error.message });
      console.error(`[academia] ${req.method} ${req.originalUrl}`, error);
      res.status(500).json({ error: 'Error en el servidor' });
    });
  };

export const text = (v: unknown, max = 200): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, max);
  return t || null;
};

export const parseDate = (v: unknown): Date | null => {
  if (typeof v !== 'string' && !(v instanceof Date)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Datos de una clase (sesión) validados: título, inicio y fin (máx. 12 h). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpo sin tipar: se valida campo por campo
export const sessionInput = (body: any, partial = false) => {
  const data: { title?: string; description?: string | null; startsAt?: Date; endsAt?: Date; hostId?: string | null } = {};
  if (!partial || body.title !== undefined) {
    const title = text(body.title, 120);
    if (!title) throw new AcademyError(400, 'Poné un título a la clase');
    data.title = title;
  }
  if (body.description !== undefined) data.description = text(body.description, 2000);
  if (!partial || body.startsAt !== undefined || body.endsAt !== undefined) {
    const startsAt = parseDate(body.startsAt);
    const endsAt = parseDate(body.endsAt);
    if (!startsAt || !endsAt) throw new AcademyError(400, 'Fecha u hora inválida');
    if (endsAt <= startsAt) throw new AcademyError(400, 'La clase tiene que terminar después de empezar');
    if (endsAt.getTime() - startsAt.getTime() > 12 * 60 * 60 * 1000) throw new AcademyError(400, 'Una clase no puede durar más de 12 horas');
    data.startsAt = startsAt;
    data.endsAt = endsAt;
  }
  if (body.hostId !== undefined) data.hostId = text(body.hostId, 64);
  return data;
};

export const newRoomName = () => `aula-${crypto.randomBytes(9).toString('hex')}`;

export const userCard = { select: { id: true, firstName: true, lastName: true, email: true, avatar: true } } as const;

/** Alumnos inscriptos con acceso vigente al aula (para avisos: no se avisa a quien no puede entrar). */
export const accessibleMemberIds = async (classroomId: string) => {
  const rows = await prisma.classroomEnrollment.findMany({ where: { classroomId, status: 'active' }, select: { userId: true } });
  const ids: string[] = [];
  for (const r of rows) {
    if (await getClassroomRole({ userId: r.userId, roles: [] }, classroomId)) ids.push(r.userId);
  }
  return ids;
};

// ─── Código de acceso del aula (enlace para compartir, tipo Meet) ────────────

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O, 1/I/L para que se dicte sin errores

/** Código legible: 3 letras del nombre + 4 al azar, ej. FIN-7K3Q. Único. */
export const generateAccessCode = async (name: string) => {
  const prefix = (name.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().replace(/[IOL]/g, '') + 'AUL').slice(0, 3);
  for (let i = 0; i < 20; i++) {
    const rand = Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
    const code = `${prefix}-${rand}`;
    if (!(await prisma.classroom.findUnique({ where: { accessCode: code }, select: { id: true } }))) return code;
  }
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
};

/** Normaliza lo que escribe la persona: mayúsculas, sin espacios, con o sin guion. */
export const normalizeCode = (raw: string) => {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
};

/** Aulas creadas antes del código: se les asigna uno al arrancar. */
export const ensureClassroomCodes = async () => {
  const rows = await prisma.classroom.findMany({ where: { accessCode: null }, select: { id: true, name: true } });
  for (const r of rows) await prisma.classroom.update({ where: { id: r.id }, data: { accessCode: await generateAccessCode(r.name) } });
  return rows.length;
};

/** Quién comparte el código y admite solicitudes: admin, o capacitador del aula con permiso de ver alumnos. */
export const canManageAccess = async (user: { userId: string; roles: string[] }, classroomId: string) => {
  const role = await getClassroomRole(user, classroomId);
  if (!role) return false;
  if (role.role === 'admin') return true;
  return role.role === 'staff' && (role.permissions ?? []).some((p) => p === 'students.view' || p === 'classrooms.manage');
};

/** Pedidos pendientes para entrar al aula (los ve quien puede admitir, también desde la clase en vivo). */
export const listAccessRequests = async (classroomId: string) => {
  const [classroom, requests, seats] = await Promise.all([
    prisma.classroom.findUnique({ where: { id: classroomId }, select: { maxEnrolled: true } }),
    prisma.classroomEnrollment.findMany({
      where: { classroomId, status: 'requested' },
      select: { id: true, joinedAt: true, user: { select: { id: true, firstName: true, lastName: true, email: true, avatar: true } } },
      orderBy: { joinedAt: 'asc' },
    }),
    countSeats(classroomId),
  ]);
  return { requests, seats, maxEnrolled: classroom?.maxEnrolled ?? 0, full: seats >= (classroom?.maxEnrolled ?? 0) };
};

/** Avisar a quienes pueden admitir (admins + capacitadores del aula). */
export const notifyApprovers = async (classroomId: string, title: string, body: string) => {
  const [admins, staff] = await Promise.all([
    prisma.user.findMany({ where: { roles: { has: 'superadmin' } }, select: { id: true } }),
    prisma.classroomStaff.findMany({ where: { classroomId }, select: { userId: true } }),
  ]);
  for (const a of admins) sendPushToUser(a.id, { title, body, url: `/admin/academia/aulas/${classroomId}`, tag: 'info' }).catch(() => {});
  for (const s of staff) sendPushToUser(s.userId, { title, body, url: `/capacitador/aulas/${classroomId}`, tag: 'info' }).catch(() => {});
};

/**
 * Admitir o rechazar a quien pidió entrar con el código. Admitir da acceso directo (la aprobación
 * reemplaza el pago o la membresía) respetando el cupo, salvo que se pida exceder.
 */
export const resolveAccessRequest = async (enrollmentId: string, action: 'admit' | 'reject', actorId: string, ignoreCapacity = false) => {
  const e = await prisma.classroomEnrollment.findUnique({ where: { id: enrollmentId }, include: { classroom: true } });
  if (!e) throw new AcademyError(404, 'Solicitud no encontrada');
  if (e.status !== 'requested') throw new AcademyError(400, 'Esta solicitud ya fue resuelta');
  if (action === 'reject') {
    const r = await prisma.classroomEnrollment.update({ where: { id: e.id }, data: { status: 'removed' } });
    auditAcademy(actorId, 'access.reject', 'classroom', e.classroomId, { userId: e.userId });
    emitToUser(e.userId, 'access:update', { classroomId: e.classroomId, status: 'removed' });
    emitToManagers(e.classroomId, 'access:resolved', { classroomId: e.classroomId, enrollmentId: e.id, action: 'reject' });
    sendPushToUser(e.userId, { title: 'Solicitud no aprobada', body: `No se aprobó tu ingreso al aula "${e.classroom.name}".`, url: '/ingenio/aula', tag: 'warning' }).catch(() => {});
    return r;
  }
  const seats = await countSeats(e.classroomId);
  if (seats >= e.classroom.maxEnrolled && !ignoreCapacity) throw new AcademyError(409, `El aula está completa (${seats}/${e.classroom.maxEnrolled}). Aumentá el cupo o admitilo igual excediendo el cupo.`);
  const r = await prisma.classroomEnrollment.update({ where: { id: e.id }, data: { status: 'active', source: 'invite', joinedAt: new Date() } });
  auditAcademy(actorId, 'access.admit', 'classroom', e.classroomId, { userId: e.userId, overCapacity: seats >= e.classroom.maxEnrolled });
  // Quien esperaba entra al instante (su pantalla se actualiza sola) y el resto de quienes admiten ve el pedido resuelto
  emitToUser(e.userId, 'access:update', { classroomId: e.classroomId, status: 'active' });
  emitToManagers(e.classroomId, 'access:resolved', { classroomId: e.classroomId, enrollmentId: e.id, action: 'admit' });
  sendPushToUser(e.userId, { title: '¡Ya podés entrar al aula!', body: `Te aprobaron en "${e.classroom.name}".`, url: `/ingenio/aula/${e.classroomId}`, tag: 'success' }).catch(() => {});
  return r;
};
