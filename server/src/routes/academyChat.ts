import crypto from 'crypto';
import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { sendPushToUser, sendPushToUsers } from '../services/pushService.js';
import { isImageDataUri, storeImage } from '../services/mediaStore.js';
import { emitToClassroom } from '../services/realtime.js';
import { AcademyError, accessibleMemberIds, auditAcademy, getAcademySettings, getClassroomRole, handle, text } from '../services/academyService.js';
import { deleteObject, headObject, presignRead, presignUpload, storageConfigured } from '../services/storageService.js';

// Chat permanente del aula: canales General, Preguntas al docente y Anuncios.
// Mensajes con emojis, reacciones y adjuntos (fotos, videos, audios, notas de voz y archivos) que se suben
// directo al almacenamiento propio de OSCORP (MinIO) con enlace firmado. Moderan el admin y los capacitadores con chat.moderate.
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
// Subidas: hasta 30 por 10 minutos por persona
const recentUploads = new Map<string, number[]>();
const uploadLimit = (userId: string) => {
  const now = Date.now();
  const list = (recentUploads.get(userId) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 30) throw new AcademyError(429, 'Subiste muchos archivos seguidos. Esperá unos minutos.');
  list.push(now);
  recentUploads.set(userId, list);
};
const ATTACHMENT_LABEL: Record<string, string> = { image: 'Foto', video: 'Video', audio: 'Audio', voice: 'Nota de voz', file: 'Archivo' };

const access = async (req: AuthRequest, classroomId: string) => {
  const role = await getClassroomRole(req.user!, classroomId);
  if (!role) throw new AcademyError(404, 'Aula no encontrada');
  const perms = role.permissions ?? [];
  return { role, isStaff: role.role !== 'member', canModerate: role.role === 'admin' || (role.role === 'staff' && perms.includes('chat.moderate')) };
};

const author = { select: { id: true, firstName: true, lastName: true, avatar: true } } as const;
const withUser = { user: author, reactions: { select: { emoji: true, userId: true }, orderBy: { createdAt: 'asc' as const } } };

// ---- Adjuntos ----
const CHAT_MAX_BYTES = 100 * 1024 * 1024; // 100 MB por archivo (videos cortos, audios, documentos)
const VOICE_MAX_SECONDS = 5 * 60;
const DOC_MIMES = new Set([
  'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet', 'application/vnd.oasis.opendocument.presentation',
  'text/plain', 'text/csv', 'application/rtf', 'application/zip', 'application/x-zip-compressed', 'application/vnd.rar', 'application/x-rar-compressed',
  'application/x-7z-compressed', 'application/octet-stream',
]);
// Nunca se aceptan ejecutables ni páginas/scripts (aunque lleguen como "archivo genérico")
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|pif|vbs|vbe|js|mjs|jse|ws|wsf|ps1|psm1|sh|bash|jar|apk|app|dmg|deb|rpm|html?|xhtml|svg|php|py|dll|lnk|reg|hta|cpl)$/i;
type FileKind = 'image' | 'video' | 'audio' | 'voice' | 'file';
const baseMime = (raw: unknown) => String(raw || '').toLowerCase().split(';')[0].trim();
const kindOf = (mime: string): Exclude<FileKind, 'voice'> | null => {
  if (/^image\/(jpeg|png|webp|gif)$/.test(mime)) return 'image';
  if (/^video\/(mp4|webm|quicktime|3gpp|x-matroska|ogg)$/.test(mime)) return 'video';
  if (/^audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|wav|x-wav|wave|ogg|opus|webm|3gpp|amr|flac)$/.test(mime)) return 'audio';
  if (DOC_MIMES.has(mime) || mime === 'image/heic' || mime === 'image/heif') return 'file';
  return null;
};
const safeName = (raw: unknown) => (text(raw, 120) ?? 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');

type Row = Prisma.ClassroomMessageGetPayload<{ include: typeof withUser }>;
const attachmentOf = async (m: Row) => {
  if (!m.fileKey || m.deletedAt) return null;
  const kind = (m.fileKind ?? 'file') as FileKind;
  const name = m.fileName ?? 'archivo';
  // Enlaces firmados de 12 h: se renuevan cada vez que se cargan los mensajes
  const expiresIn = 12 * 60 * 60;
  const [url, downloadUrl] = await Promise.all([
    kind === 'file' ? Promise.resolve(null) : presignRead(m.fileKey, { filename: name, contentType: m.fileMime, expiresIn }),
    presignRead(m.fileKey, { download: true, filename: name, contentType: m.fileMime, expiresIn }),
  ]).catch(() => [null, null]);
  return { kind, name, mime: m.fileMime, size: m.fileSize, duration: m.fileDuration, url: url ?? downloadUrl, downloadUrl };
};
const reactionsOf = (m: Row) => {
  const map = new Map<string, string[]>();
  for (const r of m.reactions) map.set(r.emoji, [...(map.get(r.emoji) ?? []), r.userId]);
  return [...map.entries()].map(([emoji, userIds]) => ({ emoji, userIds }));
};
const serialize = async (m: Row, staffIds: Set<string>) => ({
  id: m.id,
  classroomId: m.classroomId,
  channel: m.channel,
  body: m.deletedAt ? '' : m.body,
  imageUrl: m.deletedAt ? null : m.imageUrl,
  attachment: await attachmentOf(m),
  reactions: m.deletedAt ? [] : reactionsOf(m),
  replyToId: m.replyToId,
  isPinned: m.isPinned,
  isAnswered: m.isAnswered,
  editedAt: m.editedAt,
  deleted: !!m.deletedAt,
  createdAt: m.createdAt,
  user: { ...m.user, isStaff: staffIds.has(m.userId) },
});
const serializeAll = (rows: Row[], staffIds: Set<string>) => Promise.all(rows.map((m) => serialize(m, staffIds)));

const staffIdsOf = async (classroomId: string) =>
  new Set((await prisma.classroomStaff.findMany({ where: { classroomId }, select: { userId: true } })).map((s) => s.userId));

router.get('/classrooms/:id/messages', handle(async (req: AuthRequest, res) => {
  const classroomId = String(req.params.id);
  await access(req, classroomId);
  const channel = isChannel(req.query.channel) ? req.query.channel : 'general';
  const before = typeof req.query.before === 'string' ? new Date(req.query.before) : null;
  const rows = await prisma.classroomMessage.findMany({
    where: { classroomId, channel, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
    include: withUser,
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const pinned = await prisma.classroomMessage.findMany({ where: { classroomId, channel, isPinned: true, deletedAt: null }, include: withUser, orderBy: { createdAt: 'desc' }, take: 5 });
  const staff = await staffIdsOf(classroomId);
  res.json({ messages: await serializeAll(rows.reverse(), staff), pinned: await serializeAll(pinned, staff), uploads: storageConfigured(), maxBytes: CHAT_MAX_BYTES });
}));

/** Paso 1 de un adjunto: enlace firmado para subir el archivo directo al almacenamiento (valida tipo, tamaño y cuota). */
router.post('/classrooms/:id/uploads', handle(async (req: AuthRequest, res) => {
  const classroomId = String(req.params.id);
  const { isStaff } = await access(req, classroomId);
  if (req.body.channel === 'announcements' && !isStaff) throw new AcademyError(403, 'Solo el equipo del aula publica anuncios');
  const mimeType = baseMime(req.body.mimeType) || 'application/octet-stream';
  const filename = safeName(req.body.filename);
  const size = Number(req.body.size);
  if (!kindOf(mimeType) || BLOCKED_EXT.test(filename)) throw new AcademyError(400, 'Ese tipo de archivo no se puede enviar por el chat');
  if (!Number.isFinite(size) || size <= 0) throw new AcademyError(400, 'El archivo está vacío');
  if (size > CHAT_MAX_BYTES) throw new AcademyError(413, 'El archivo supera los 100 MB. Para videos largos usá la Biblioteca del aula.');
  uploadLimit(req.user!.userId);
  const { storageQuotaMb } = await getAcademySettings();
  const [lib, chat] = await Promise.all([
    prisma.libraryResource.aggregate({ where: { classroomId, deletedAt: null }, _sum: { size: true } }),
    prisma.classroomMessage.aggregate({ where: { classroomId, deletedAt: null, fileKey: { not: null } }, _sum: { fileSize: true } }),
  ]);
  if ((lib._sum.size ?? 0) + (chat._sum.fileSize ?? 0) + size > storageQuotaMb * 1024 * 1024) {
    throw new AcademyError(413, `El aula llegó a su espacio (${storageQuotaMb} MB). Pedile al administrador más espacio o borrá archivos viejos.`);
  }
  const key = `chat/${classroomId}/${crypto.randomUUID()}-${filename}`;
  res.json({ key, uploadUrl: await presignUpload(key, mimeType, size), headers: { 'Content-Type': mimeType } });
}));

router.post('/classrooms/:id/messages', handle(async (req: AuthRequest, res) => {
  const classroomId = String(req.params.id);
  const { isStaff } = await access(req, classroomId);
  const channel = isChannel(req.body.channel) ? req.body.channel : 'general';
  if (channel === 'announcements' && !isStaff) throw new AcademyError(403, 'Solo el equipo del aula publica anuncios');
  const body = text(req.body.body, 2000) ?? '';
  const image = req.body.image;
  const att = req.body.attachment as { key?: unknown; name?: unknown; mimeType?: unknown; duration?: unknown; voice?: unknown } | null | undefined;
  if (!body && !image && !att) throw new AcademyError(400, 'Escribí un mensaje');
  if (image !== undefined && image !== null && (!isImageDataUri(image) || image.length > 6_000_000)) throw new AcademyError(400, 'La imagen no es válida o es muy grande (máx. 4 MB)');
  rateLimit(req.user!.userId);
  const replyToId = text(req.body.replyToId, 64);
  if (replyToId && !(await prisma.classroomMessage.findFirst({ where: { id: replyToId, classroomId }, select: { id: true } }))) throw new AcademyError(400, 'Mensaje de respuesta no encontrado');

  // Adjunto ya subido: tiene que estar en la carpeta de esta aula y existir en el almacenamiento
  let file: { fileKey: string; fileName: string; fileMime: string; fileSize: number; fileKind: FileKind; fileDuration: number | null } | null = null;
  if (att) {
    const key = typeof att.key === 'string' ? att.key : '';
    if (!key.startsWith(`chat/${classroomId}/`) || key.includes('..')) throw new AcademyError(400, 'Adjunto inválido');
    if (await prisma.classroomMessage.findFirst({ where: { fileKey: key }, select: { id: true } })) throw new AcademyError(400, 'Ese adjunto ya se envió');
    const head = await headObject(key);
    if (!head || head.size <= 0) throw new AcademyError(400, 'El archivo no terminó de subirse. Probá de nuevo.');
    const mime = baseMime(head.contentType ?? att.mimeType);
    const kind = kindOf(mime);
    if (!kind) throw new AcademyError(400, 'Ese tipo de archivo no se puede enviar por el chat');
    const duration = Number(att.duration);
    const fileDuration = Number.isFinite(duration) && duration > 0 ? Math.min(Math.round(duration), 6 * 60 * 60) : null;
    if (att.voice === true && kind === 'audio' && (fileDuration ?? 0) > VOICE_MAX_SECONDS + 5) throw new AcademyError(400, 'La nota de voz puede durar hasta 5 minutos');
    file = { fileKey: key, fileName: (text(att.name, 160) ?? key.split('/').pop()!.slice(37)) || 'archivo', fileMime: mime, fileSize: head.size, fileKind: att.voice === true && kind === 'audio' ? 'voice' : kind, fileDuration };
  }

  const imageUrl = image ? await storeImage(image) : null;
  const msg = await prisma.classroomMessage.create({
    data: { classroomId, userId: req.user!.userId, channel, body, imageUrl, replyToId, ...(file ?? {}) },
    include: withUser,
  });
  const payload = await serialize(msg, await staffIdsOf(classroomId));
  emitToClassroom(classroomId, 'message:new', payload);

  if (channel === 'announcements') {
    const [classroom, members] = await Promise.all([
      prisma.classroom.findUnique({ where: { id: classroomId }, select: { name: true } }),
      accessibleMemberIds(classroomId),
    ]);
    sendPushToUsers(members.filter((u) => u !== req.user!.userId), {
      title: `Anuncio en ${classroom?.name ?? 'tu aula'}`,
      body: body.slice(0, 140) || (file ? `📎 ${ATTACHMENT_LABEL[file.fileKind]}` : 'Nuevo anuncio'),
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
  const m = await prisma.classroomMessage.findUnique({ where: { id }, include: withUser });
  if (!m) return null;
  const payload = await serialize(m, await staffIdsOf(m.classroomId));
  emitToClassroom(m.classroomId, 'message:update', payload);
  return payload;
};

// Reaccionar con un emoji (tocar de nuevo la quita)
const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f|\u20e3|[#*0-9])+$/u;
router.post('/messages/:id/react', handle(async (req: AuthRequest, res) => {
  const { msg } = await loadMessage(req);
  if (msg.deletedAt) throw new AcademyError(400, 'El mensaje fue eliminado');
  const emoji = typeof req.body.emoji === 'string' ? req.body.emoji.trim() : '';
  if (!emoji || emoji.length > 16 || !EMOJI_RE.test(emoji)) throw new AcademyError(400, 'Reacción inválida');
  const where = { messageId_userId_emoji: { messageId: msg.id, userId: req.user!.userId, emoji } };
  const existing = await prisma.messageReaction.findUnique({ where });
  if (existing) await prisma.messageReaction.delete({ where });
  else {
    const distinct = await prisma.messageReaction.findMany({ where: { messageId: msg.id }, distinct: ['emoji'], select: { emoji: true } });
    if (distinct.length >= 20 && !distinct.some((d) => d.emoji === emoji)) throw new AcademyError(400, 'Este mensaje ya tiene muchas reacciones distintas');
    await prisma.messageReaction.create({ data: { messageId: msg.id, userId: req.user!.userId, emoji } });
  }
  res.json(await broadcastUpdate(msg.id));
}));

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
  if (msg.fileKey) deleteObject(msg.fileKey).catch(() => {}); // libera el espacio del aula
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
    if (report.message.fileKey) deleteObject(report.message.fileKey).catch(() => {});
    await broadcastUpdate(report.messageId);
  }
  auditAcademy(req.user!.userId, `chat.report.${action}`, 'message', report.messageId, { classroomId: report.message.classroomId });
  res.json({ ok: true });
}));

export default router;
