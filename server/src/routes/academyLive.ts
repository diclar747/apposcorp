import express, { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { AcademyError, canManageAccess, getClassroomRole, handle } from '../services/academyService.js';
import { effectiveMaxLive, endSession, joinSession, liveConfigured, markLeft, moderate, participantsOf, receiveWebhook } from '../services/liveService.js';

// Clases en vivo (servidor de video propio). Cada acción se valida contra el rol del usuario en el aula.
const router = Router();

// Webhook del servidor de video: firmado con nuestra clave, sin sesión de usuario. Cuerpo crudo para verificar la firma.
router.post('/webhook', express.raw({ type: ['application/webhook+json', 'application/json'] }), async (req, res) => {
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body ?? {});
    await receiveWebhook(raw, req.get('Authorization'));
    res.json({ ok: true });
  } catch (error) {
    console.error('[academia] webhook de video', error);
    res.status(401).json({ error: 'Webhook inválido' });
  }
});

router.use(authenticate);

router.get('/status', (_req, res) => { res.json({ configured: liveConfigured() }); });

/** Sesión + rol del usuario en su aula. 404 si no tiene acceso (no se revela la clase). */
const sessionAccess = async (req: AuthRequest) => {
  const session = await prisma.classSession.findUnique({ where: { id: String(req.params.id) }, select: { id: true, classroomId: true, roomName: true, status: true, classroom: { select: { maxLive: true } } } });
  if (!session) throw new AcademyError(404, 'Clase no encontrada');
  const role = await getClassroomRole(req.user!, session.classroomId);
  if (!role) {
    // Quien pidió entrar con el enlace y todavía espera: decirle qué pasa en vez de "no encontrada"
    const pending = await prisma.classroomEnrollment.findUnique({ where: { classroomId_userId: { classroomId: session.classroomId, userId: req.user!.userId } }, select: { status: true } });
    if (pending?.status === 'requested') throw new AcademyError(403, 'Todavía no te admitieron: el docente o el administrador ya ve tu pedido. Esperá en el enlace del aula (entrás solo apenas te acepten) o volvé a tocar "Entrar ahora" en un momento.');
    throw new AcademyError(404, 'Clase no encontrada');
  }
  const perms = role.permissions ?? [];
  return {
    session,
    role,
    canHost: role.role === 'admin' || (role.role === 'staff' && perms.includes('sessions.host')),
    canModerate: role.role === 'admin' || (role.role === 'staff' && (perms.includes('sessions.host') || perms.includes('chat.moderate'))),
  };
};

router.post('/sessions/:id/join', handle(async (req: AuthRequest, res) => {
  const { session, role, canHost } = await sessionAccess(req);
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { firstName: true, lastName: true } });
  const result = await joinSession({
    sessionId: session.id,
    user: { userId: req.user!.userId, name: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Participante' },
    role: role.role,
    canHost,
  });
  // Quien puede admitir ve, dentro de la clase, a quienes piden entrar (como en Meet)
  res.json({ ...result, canAdmit: await canManageAccess(req.user!, session.classroomId) });
}));

router.post('/sessions/:id/leave', handle(async (req: AuthRequest, res) => {
  await markLeft(String(req.params.id), req.user!.userId);
  res.json({ ok: true });
}));

router.get('/sessions/:id/occupancy', handle(async (req: AuthRequest, res) => {
  const { session } = await sessionAccess(req);
  const present = await participantsOf(session.roomName);
  res.json({ connected: present.length, max: await effectiveMaxLive(session.classroom.maxLive), status: session.status });
}));

router.post('/sessions/:id/end', handle(async (req: AuthRequest, res) => {
  const { session, canHost } = await sessionAccess(req);
  if (!canHost) throw new AcademyError(403, 'Solo el docente puede finalizar la clase');
  await endSession(session.id, req.user!.userId);
  res.json({ ok: true });
}));

router.post('/sessions/:id/participants/:identity/:action', handle(async (req: AuthRequest, res) => {
  const { session, canModerate } = await sessionAccess(req);
  if (!canModerate) throw new AcademyError(403, 'No tenés permiso para moderar la clase');
  const action = req.params.action === 'remove' ? 'remove' : req.params.action === 'mute' ? 'mute' : null;
  if (!action) throw new AcademyError(400, 'Acción inválida');
  if (String(req.params.identity) === req.user!.userId) throw new AcademyError(400, 'No podés moderarte a vos mismo');
  await moderate(session.id, String(req.params.identity), action, req.user!.userId);
  res.json({ ok: true });
}));

// Asistencia de una clase (docentes del aula y admin)
router.get('/sessions/:id/attendance', handle(async (req: AuthRequest, res) => {
  const { session, role } = await sessionAccess(req);
  if (role.role === 'member') throw new AcademyError(403, 'Solo el equipo del aula ve la asistencia');
  const rows = await prisma.sessionAttendance.findMany({
    where: { sessionId: session.id },
    include: { user: { select: { id: true, firstName: true, lastName: true, email: true, avatar: true } } },
    orderBy: { joinedAt: 'asc' },
  });
  res.json(rows);
}));

export default router;
