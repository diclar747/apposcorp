import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { sendPushToUser, sendPushToUsers } from '../services/pushService.js';
import { isImageDataUri, storeImage } from '../services/mediaStore.js';
import { emitToClassroom } from '../services/realtime.js';
import { AcademyError, accessibleMemberIds, auditAcademy, getClassroomRole, handle, text } from '../services/academyService.js';

// Chat permanente del aula: canales General, Preguntas al docente y Anuncios.
// Moderan el admin y los capacitadores del aula con permiso chat.moderate.
const router = Router();
router.use(authenticate);

const CHANNELS = ['general', 'questions', 'announcements'] as const;
type Channel = (typeof CHANNELS)[number];
const isChannel = (v: unknown): v is Channel => typeof v === 'string' && (CHANNELS as readonly string[]).includes(v);

// Límite simple: 20 mensajes por minuto por persona
const recent = new Map<string, number[]>();
const rateLimit = (userId: string) => {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 20) throw new AcademyError(429, 'Estás enviando muchos mensajes. Esperá un momento.');
  list.push(now);
  recent.set(userId, list);
};

const access = async (req: AuthRequest, classroomId: string) => {
  const role = await getClassroomRole(req.user!, classroomId);
  if (!role) throw new AcademyError(404, 'Aula no encontrada');
  const perms = role.permissions ?? [];
  return { role, isStaff: role.role !== 'member', canModerate: role.role === 'admin' || (role.role === 'staff' && perms.includes('chat.moderate')) };
};

const author = { select: { id: true, firstName: true, lastName: true, avatar: true } } as const;

type Row = Prisma.ClassroomMessageGetPayload<{ include: { user: typeof author } }>;
const serialize = (m: Row, staffIds: Set<string>) => ({
  id: m.id,
  classroomId: m.classroomId,
  channel: m.channel,
  body: m.deletedAt ? '' : m.body,
  imageUrl: m.deletedAt ? null : m.imageUrl,
  replyToId: m.replyToId,
  isPinned: m.isPinned,
  isAnswered: m.isAnswered,
  editedAt: m.editedAt,
  deleted: !!m.deletedAt,
  createdAt: m.createdAt,
  user: { ...m.user, isStaff: staffIds.has(m.userId) },
});

const staffIdsOf = async (classroomId: string) =>
  new Set((await prisma.classroomStaff.findMany({ where: { classroomId }, select: { userId: true } })).map((s) => s.userId));

router.get('/classrooms/:id/messages', handle(async (req: AuthRequest, res) => {
  const classroomId = String(req.params.id);
  await access(req, classroomId);
  const channel = isChannel(req.query.channel) ? req.query.channel : 'general';
  const before = typeof req.query.before === 'string' ? new Date(req.query.before) : null;
  const rows = await prisma.classroomMessage.findMany({
    where: { classroomId, channel, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
    include: { user: author },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const pinned = await prisma.classroomMessage.findMany({ where: { classroomId, channel, isPinned: true, deletedAt: null }, include: { user: author }, orderBy: { createdAt: 'desc' }, take: 5 });
  const staff = await staffIdsOf(classroomId);
  res.json({ messages: rows.reverse().map((m) => serialize(m, staff)), pinned: pinned.map((m) => serialize(m, staff)) });
}));

router.post('/classrooms/:id/messages', handle(async (req: AuthRequest, res) => {
  const classroomId = String(req.params.id);
  const { isStaff } = await access(req, classroomId);
  const channel = isChannel(req.body.channel) ? req.body.channel : 'general';
  if (channel === 'announcements' && !isStaff) throw new AcademyError(403, 'Solo el equipo del aula publica anuncios');
  const body = text(req.body.body, 2000) ?? '';
  const image = req.body.image;
  if (!body && !image) throw new AcademyError(400, 'Escribí un mensaje');
  if (image !== undefined && image !== null && (!isImageDataUri(image) || image.length > 6_000_000)) throw new AcademyError(400, 'La imagen no es válida o es muy grande (máx. 4 MB)');
  rateLimit(req.user!.userId);
  const replyToId = text(req.body.replyToId, 64);
  if (replyToId && !(await prisma.classroomMessage.findFirst({ where: { id: replyToId, classroomId }, select: { id: true } }))) throw new AcademyError(400, 'Mensaje de respuesta no encontrado');

  const imageUrl = image ? await storeImage(image) : null;
  const msg = await prisma.classroomMessage.create({
    data: { classroomId, userId: req.user!.userId, channel, body, imageUrl, replyToId },
    include: { user: author },
  });
  const payload = serialize(msg, await staffIdsOf(classroomId));
  emitToClassroom(classroomId, 'message:new', payload);

  if (channel === 'announcements') {
    const [classroom, members] = await Promise.all([
      prisma.classroom.findUnique({ where: { id: classroomId }, select: { name: true } }),
      accessibleMemberIds(classroomId),
    ]);
    sendPushToUsers(members.filter((u) => u !== req.user!.userId), {
      title: `Anuncio en ${classroom?.name ?? 'tu aula'}`,
      body: body.slice(0, 140) || 'Nuevo anuncio',
      url: `/ingenio/aula/${classroomId}`,
      tag: 'info',
    }).catch(() => {});
  }
  res.status(201).json(payload);
}));

const loadMessage = async (req: AuthRequest) => {
  const msg = await prisma.classroomMessage.findUnique({ where: { id: String(req.params.id) } });
  if (!msg) throw new AcademyError(404, 'Mensaje no encontrado');
  const acc = await access(req, msg.classroomId);
  return { msg, ...acc };
};

const broadcastUpdate = async (id: string) => {
  const m = await prisma.classroomMessage.findUnique({ where: { id }, include: { user: author } });
  if (m) emitToClassroom(m.classroomId, 'message:update', serialize(m, await staffIdsOf(m.classroomId)));
  return m;
};

// Editar: solo el autor, dentro de 15 minutos
router.patch('/messages/:id', handle(async (req: AuthRequest, res) => {
  const { msg } = await loadMessage(req);
  if (msg.userId !== req.user!.userId) throw new AcademyError(403, 'Solo podés editar tus mensajes');
  if (msg.deletedAt) throw new AcademyError(400, 'El mensaje fue eliminado');
  if (Date.now() - msg.createdAt.getTime() > 15 * 60 * 1000) throw new AcademyError(400, 'Solo se puede editar durante 15 minutos');
  const body = text(req.body.body, 2000);
  if (!body) throw new AcademyError(400, 'El mensaje no puede quedar vacío');
  await prisma.classroomMessage.update({ where: { id: msg.id }, data: { body, editedAt: new Date() } });
  res.json(await broadcastUpdate(msg.id));
}));

// Eliminar: el autor o un moderador
router.delete('/messages/:id', handle(async (req: AuthRequest, res) => {
  const { msg, canModerate } = await loadMessage(req);
  if (msg.userId !== req.user!.userId && !canModerate) throw new AcademyError(403, 'No podés eliminar este mensaje');
  await prisma.classroomMessage.update({ where: { id: msg.id }, data: { deletedAt: new Date(), deletedById: req.user!.userId, isPinned: false } });
  if (msg.userId !== req.user!.userId) auditAcademy(req.user!.userId, 'chat.delete', 'message', msg.id, { classroomId: msg.classroomId, authorId: msg.userId });
  await broadcastUpdate(msg.id);
  res.json({ ok: true });
}));

router.post('/messages/:id/pin', handle(async (req: AuthRequest, res) => {
  const { msg, isStaff } = await loadMessage(req);
  if (!isStaff) throw new AcademyError(403, 'Solo el equipo del aula fija mensajes');
  await prisma.classroomMessage.update({ where: { id: msg.id }, data: { isPinned: !msg.isPinned } });
  res.json(await broadcastUpdate(msg.id));
}));

router.post('/messages/:id/answered', handle(async (req: AuthRequest, res) => {
  const { msg, isStaff } = await loadMessage(req);
  if (!isStaff) throw new AcademyError(403, 'Solo el equipo del aula marca preguntas como respondidas');
  if (msg.channel !== 'questions') throw new AcademyError(400, 'Solo aplica a preguntas');
  const updated = await prisma.classroomMessage.update({ where: { id: msg.id }, data: { isAnswered: !msg.isAnswered } });
  if (updated.isAnswered && msg.userId !== req.user!.userId) {
    sendPushToUser(msg.userId, { title: 'Tu pregunta fue respondida', body: msg.body.slice(0, 120), url: `/ingenio/aula/${msg.classroomId}`, tag: 'success' }).catch(() => {});
  }
  res.json(await broadcastUpdate(msg.id));
}));

router.post('/messages/:id/report', handle(async (req: AuthRequest, res) => {
  const { msg } = await loadMessage(req);
  if (msg.userId === req.user!.userId) throw new AcademyError(400, 'No podés reportar tu propio mensaje');
  const reason = text(req.body.reason, 300) ?? 'Sin motivo';
  await prisma.messageReport.upsert({
    where: { messageId_reporterId: { messageId: msg.id, reporterId: req.user!.userId } },
    update: { reason, status: 'open' },
    create: { messageId: msg.id, reporterId: req.user!.userId, reason },
  });
  res.status(201).json({ ok: true });
}));

// Reportes: el admin ve todos; el capacitador con chat.moderate, los de sus aulas
router.get('/reports', handle(async (req: AuthRequest, res) => {
  const isAdmin = req.user!.roles.includes('superadmin');
  let classroomIds: string[] | undefined;
  if (!isAdmin) {
    const staff = await prisma.academyStaff.findUnique({ where: { userId: req.user!.userId } });
    if (!staff?.permissions.includes('chat.moderate')) throw new AcademyError(403, 'No tenés permiso para moderar');
    classroomIds = (await prisma.classroomStaff.findMany({ where: { userId: req.user!.userId }, select: { classroomId: true } })).map((r) => r.classroomId);
  }
  const reports = await prisma.messageReport.findMany({
    where: { status: 'open', ...(classroomIds ? { message: { classroomId: { in: classroomIds } } } : {}) },
    include: { reporter: author, message: { include: { user: author, classroom: { select: { id: true, name: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  res.json(reports);
}));

router.patch('/reports/:id', handle(async (req: AuthRequest, res) => {
  const report = await prisma.messageReport.findUnique({ where: { id: String(req.params.id) }, include: { message: true } });
  if (!report) throw new AcademyError(404, 'Reporte no encontrado');
  const { canModerate } = await access(req, report.message.classroomId);
  if (!canModerate) throw new AcademyError(403, 'No tenés permiso para moderar');
  const action = req.body.action === 'hide' ? 'hidden' : 'dismissed';
  await prisma.messageReport.updateMany({ where: { messageId: report.messageId, status: 'open' }, data: { status: action, resolvedById: req.user!.userId, resolvedAt: new Date() } });
  if (action === 'hidden') {
    await prisma.classroomMessage.update({ where: { id: report.messageId }, data: { deletedAt: new Date(), deletedById: req.user!.userId, isPinned: false } });
    await broadcastUpdate(report.messageId);
  }
  auditAcademy(req.user!.userId, `chat.report.${action}`, 'message', report.messageId, { classroomId: report.message.classroomId });
  res.json({ ok: true });
}));

export default router;
