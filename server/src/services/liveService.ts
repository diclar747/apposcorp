import { AccessToken, RoomServiceClient, TrackType, WebhookReceiver, type ParticipantInfo } from 'livekit-server-sdk';
import { prisma } from '../utils/prisma.js';
import { sendPushToUsers } from './pushService.js';
import { AcademyError, accessibleMemberIds, auditAcademy, getAcademySettings } from './academyService.js';

// Clases en vivo con el servidor de video PROPIO de OSCORP (LiveKit de código abierto, autoalojado).
// Nada de servicios externos: el servidor de video corre en nuestro host y solo él ve el audio/video.
//
// Variables: LIVEKIT_URL (wss público para el navegador), LIVEKIT_API_KEY, LIVEKIT_API_SECRET,
// LIVEKIT_HOST (opcional, URL interna http(s) para administrar salas; por defecto se deriva de LIVEKIT_URL).

const cfg = () => {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  const host = process.env.LIVEKIT_HOST || url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
  return { url, key, secret, host };
};

export const liveConfigured = () => !!cfg();

const requireCfg = () => {
  const c = cfg();
  if (!c) throw new AcademyError(503, 'Las clases en vivo todavía no están habilitadas en el servidor.');
  return c;
};

const rooms = () => {
  const c = requireCfg();
  return new RoomServiceClient(c.host, c.key, c.secret);
};

/** Una clase se puede abrir desde 30 min antes del inicio hasta 2 h después del fin programado. */
export const OPEN_BEFORE_MS = 30 * 60 * 1000;
export const CLOSE_AFTER_MS = 2 * 60 * 60 * 1000;

export const participantsOf = async (roomName: string): Promise<ParticipantInfo[]> => {
  try {
    return await rooms().listParticipants(roomName);
  } catch {
    return []; // la sala todavía no existe
  }
};

/** Cupo efectivo de la sala: el menor entre el del aula y el tope global. */
export const effectiveMaxLive = async (classroomMaxLive: number) => {
  const { maxLive } = await getAcademySettings();
  return Math.max(2, Math.min(classroomMaxLive, maxLive));
};

interface JoinInput {
  sessionId: string;
  user: { userId: string; name: string };
  role: 'admin' | 'staff' | 'member';
  canHost: boolean; // staff con permiso sessions.host o admin
}

/**
 * Entrar a una clase. El docente (o admin) la abre; los alumnos entran solo con la clase en vivo.
 * Capacidad: todos cuentan contra el máximo (docente incluido). Cada capacitador asignado con lugar
 * reservado tiene su asiento guardado, así los alumnos nunca dejan afuera al docente.
 */
export const joinSession = async ({ sessionId, user, role, canHost }: JoinInput) => {
  const c = requireCfg();
  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
    include: { classroom: { include: { staff: { select: { userId: true, reservedSeat: true } } } } },
  });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  if (session.status === 'cancelled') throw new AcademyError(400, 'La clase fue cancelada');
  if (session.status === 'ended') throw new AcademyError(400, 'La clase ya terminó');

  const now = Date.now();
  const isHost = role !== 'member' && canHost;
  const max = await effectiveMaxLive(session.classroom.maxLive);

  if (session.status !== 'live') {
    if (!isHost) throw new AcademyError(409, 'La clase todavía no empezó. Te avisamos cuando el docente la abra.');
    if (now < session.startsAt.getTime() - OPEN_BEFORE_MS) throw new AcademyError(400, 'Podés abrir la sala desde 30 minutos antes del inicio.');
    if (now > session.endsAt.getTime() + CLOSE_AFTER_MS) throw new AcademyError(400, 'Pasó el horario de esta clase. Reprogramala.');
    await rooms().createRoom({ name: session.roomName, maxParticipants: max, emptyTimeout: 15 * 60, departureTimeout: 120 }).catch(() => {});
    await prisma.classSession.update({ where: { id: session.id }, data: { status: 'live', startedAt: new Date(), hostId: session.hostId ?? user.userId } });
    auditAcademy(user.userId, 'session.start', 'session', session.id, { classroomId: session.classroomId });
    // Aviso a los alumnos: la clase empezó
    notifySessionMembers(session.id, 'La clase empezó', `"${session.title}" ya está en vivo. Entrá ahora.`).catch(() => {});
  }

  // Control de cupo (además, la sala tiene maxParticipants como segunda barrera)
  const present = (await participantsOf(session.roomName)).filter((p) => p.identity !== user.userId);
  if (role === 'member') {
    const reserved = session.classroom.staff.filter((s) => s.reservedSeat && !present.some((p) => p.identity === s.userId)).length;
    if (present.length + reserved >= max) {
      throw new AcademyError(409, `Clase llena: hay ${present.length} de ${max} personas conectadas. Probá en unos minutos.`);
    }
  } else if (present.length >= max) {
    throw new AcademyError(409, `La sala llegó al máximo de ${max} personas.`);
  }

  const at = new AccessToken(c.key, c.secret, {
    identity: user.userId,
    name: user.name,
    ttl: 6 * 60 * 60,
    metadata: JSON.stringify({ role: isHost ? 'host' : role === 'member' ? 'student' : 'staff' }),
  });
  at.addGrant({
    roomJoin: true,
    room: session.roomName,
    canSubscribe: true,
    canPublish: true,
    canPublishData: true,
    roomAdmin: isHost,
  });

  await prisma.sessionAttendance.upsert({
    where: { sessionId_userId: { sessionId: session.id, userId: user.userId } },
    update: { leftAt: null, lastJoinAt: new Date(), connections: { increment: 1 } },
    create: { sessionId: session.id, userId: user.userId, role: role === 'member' ? 'student' : 'staff' },
  });
  await updatePeak(session.id).catch(() => {});

  return {
    token: await at.toJwt(),
    url: c.url,
    isHost,
    maxLive: max,
    session: { id: session.id, title: session.title, startsAt: session.startsAt, endsAt: session.endsAt, classroomId: session.classroomId, classroomName: session.classroom.name },
  };
};

/** Guarda el pico de personas conectadas a la vez (para el historial de la clase). */
export const updatePeak = async (sessionId: string) => {
  const present = await prisma.sessionAttendance.count({ where: { sessionId, leftAt: null } });
  await prisma.classSession.updateMany({ where: { id: sessionId, peakLive: { lt: present } }, data: { peakLive: present } });
};

/** Registra salida y suma minutos (idempotente: solo si estaba conectado). */
export const markLeft = async (sessionId: string, userId: string) => {
  const att = await prisma.sessionAttendance.findUnique({ where: { sessionId_userId: { sessionId, userId } } });
  if (!att || att.leftAt) return;
  const secs = Math.max(0, Math.round((Date.now() - att.lastJoinAt.getTime()) / 1000));
  await prisma.sessionAttendance.update({ where: { id: att.id }, data: { leftAt: new Date(), durationSec: { increment: Math.min(secs, 12 * 3600) } } });
};

export const endSession = async (sessionId: string, actorId: string | null) => {
  const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  if (session.status !== 'live') throw new AcademyError(400, 'La clase no está en vivo');
  await rooms().deleteRoom(session.roomName).catch(() => {});
  await prisma.classSession.update({ where: { id: session.id }, data: { status: 'ended', endedAt: new Date() } });
  const open = await prisma.sessionAttendance.findMany({ where: { sessionId, leftAt: null }, select: { userId: true } });
  for (const a of open) await markLeft(sessionId, a.userId);
  auditAcademy(actorId, 'session.end', 'session', session.id, {});
};

export const moderate = async (sessionId: string, identity: string, action: 'mute' | 'remove', actorId: string) => {
  const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
  if (!session || session.status !== 'live') throw new AcademyError(400, 'La clase no está en vivo');
  const svc = rooms();
  if (action === 'remove') {
    await svc.removeParticipant(session.roomName, identity).catch(() => {});
    await markLeft(sessionId, identity);
  } else {
    const p = (await participantsOf(session.roomName)).find((x) => x.identity === identity);
    for (const t of p?.tracks ?? []) {
      if (t.type === TrackType.AUDIO) await svc.mutePublishedTrack(session.roomName, identity, t.sid, true).catch(() => {});
    }
  }
  auditAcademy(actorId, `session.${action}`, 'session', sessionId, { identity });
};

// ─── Webhook del servidor de video (asistencia) ──────────────────────────────

export const receiveWebhook = async (rawBody: string, auth: string | undefined) => {
  const c = requireCfg();
  const event = await new WebhookReceiver(c.key, c.secret).receive(rawBody, auth);
  const roomName = event.room?.name;
  if (!roomName) return;
  const session = await prisma.classSession.findUnique({ where: { roomName } });
  if (!session) return;
  const identity = event.participant?.identity;
  if (event.event === 'participant_joined' && identity) {
    const exists = await prisma.user.findUnique({ where: { id: identity }, select: { id: true } });
    if (!exists) return;
    await prisma.sessionAttendance.upsert({
      where: { sessionId_userId: { sessionId: session.id, userId: identity } },
      update: {},
      create: { sessionId: session.id, userId: identity },
    });
    await updatePeak(session.id).catch(() => {});
  } else if (event.event === 'participant_left' && identity) {
    await markLeft(session.id, identity);
  } else if (event.event === 'room_finished' && session.status === 'live') {
    await prisma.classSession.update({ where: { id: session.id }, data: { status: 'ended', endedAt: new Date() } });
  }
};

// ─── Recordatorios y cierre automático ───────────────────────────────────────

/** Alumnos con acceso vigente al aula de la clase (los de membresía vencida no reciben avisos de clase). */
const memberIdsOf = async (sessionId: string) => {
  const s = await prisma.classSession.findUnique({ where: { id: sessionId }, select: { classroomId: true } });
  return s ? accessibleMemberIds(s.classroomId) : [];
};

const notifySessionMembers = async (sessionId: string, title: string, body: string) => {
  const s = await prisma.classSession.findUnique({ where: { id: sessionId }, select: { classroomId: true } });
  const ids = await memberIdsOf(sessionId);
  if (ids.length) await sendPushToUsers(ids, { title, body, url: s ? `/ingenio/aula/${s.classroomId}` : '/ingenio/aula', tag: 'info' });
};

export const runSessionMaintenance = async () => {
  const now = Date.now();
  // 30 min antes: aviso a alumnos y docentes
  const soon = await prisma.classSession.findMany({
    where: { status: 'scheduled', reminderSentAt: null, startsAt: { gt: new Date(now), lte: new Date(now + 30 * 60 * 1000) } },
    include: { classroom: { select: { staff: { select: { userId: true } } } } },
  });
  for (const s of soon) {
    const r = await prisma.classSession.updateMany({ where: { id: s.id, reminderSentAt: null }, data: { reminderSentAt: new Date() } });
    if (!r.count) continue;
    const mins = Math.max(1, Math.round((s.startsAt.getTime() - now) / 60000));
    await notifySessionMembers(s.id, 'Tu clase empieza pronto', `"${s.title}" empieza en ${mins} minutos.`);
    const staff = s.classroom.staff.map((x) => x.userId);
    if (staff.length) await sendPushToUsers(staff, { title: 'Tenés clase en breve', body: `"${s.title}" empieza en ${mins} minutos. Abrí la sala desde tu panel.`, url: `/capacitador/aulas/${s.classroomId}`, tag: 'info' });
  }
  // Clases en vivo olvidadas: se cierran 3 h después del fin programado
  const stale = await prisma.classSession.findMany({ where: { status: 'live', endsAt: { lt: new Date(now - 3 * 60 * 60 * 1000) } }, select: { id: true } });
  for (const s of stale) await endSession(s.id, null).catch(() => prisma.classSession.update({ where: { id: s.id }, data: { status: 'ended', endedAt: new Date() } }));
  return { reminded: soon.length, closed: stale.length };
};

let timer: ReturnType<typeof setInterval> | null = null;
export const startSessionScheduler = (intervalMs = 5 * 60 * 1000) => {
  if (timer) return;
  const run = () => runSessionMaintenance().catch((e) => console.error('[academia] clases', e));
  setTimeout(run, 50_000);
  timer = setInterval(run, intervalMs);
};
