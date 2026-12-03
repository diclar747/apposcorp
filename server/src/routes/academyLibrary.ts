import crypto from 'crypto';
import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { AcademyError, auditAcademy, getAcademySettings, getActiveMemberships, getActiveStaff, getClassroomRole, handle, staffCan, text } from '../services/academyService.js';
import { deleteObject, headObject, presignRead, presignUpload, storageConfigured } from '../services/storageService.js';

// Biblioteca de la Academia: por aula o general (classroomId null). Archivos en el almacenamiento propio
// (subida directa del navegador con enlace firmado) o enlaces. Cada lectura se valida en el servidor.
const router = Router();
router.use(authenticate);

const MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB (videos y grabaciones)
const MIME_KIND: Record<string, string> = {
  'application/pdf': 'document',
  'application/msword': 'document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'document',
  'application/vnd.ms-excel': 'document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'document',
  'application/vnd.ms-powerpoint': 'document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'document',
  'text/plain': 'document',
  'text/csv': 'document',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
  'audio/mpeg': 'audio',
  'audio/mp4': 'audio',
  'audio/x-m4a': 'audio',
  'audio/wav': 'audio',
  'audio/ogg': 'audio',
  'audio/webm': 'audio',
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'application/zip': 'package',
  'application/x-zip-compressed': 'package',
};
const KINDS = ['document', 'video', 'audio', 'image', 'package', 'link', 'activity'];

type Scope = { classroomId: string | null; role: 'admin' | 'staff' | 'member'; canUpload: boolean };

/** Quién ve y quién sube en un aula (o en la biblioteca general). */
const scopeFor = async (req: AuthRequest, classroomIdRaw: unknown): Promise<Scope> => {
  const classroomId = typeof classroomIdRaw === 'string' && classroomIdRaw && classroomIdRaw !== 'general' ? classroomIdRaw : null;
  const isAdmin = req.user!.roles.includes('superadmin');
  if (isAdmin) return { classroomId, role: 'admin', canUpload: true };
  if (classroomId) {
    const role = await getClassroomRole(req.user!, classroomId);
    if (!role) throw new AcademyError(404, 'Aula no encontrada');
    return { classroomId, role: role.role, canUpload: role.role !== 'member' && (role.permissions ?? []).includes('library.upload') };
  }
  // Biblioteca general: capacitadores vigentes o alumnos con membresía activa
  const staff = req.user!.roles.includes('academic') ? await getActiveStaff(req.user!.userId) : null;
  if (staff) return { classroomId: null, role: 'staff', canUpload: staffCan(staff, 'library.upload') };
  if ((await getActiveMemberships(req.user!.userId)).length) return { classroomId: null, role: 'member', canUpload: false };
  throw new AcademyError(402, 'La biblioteca general es para miembros con membresía activa.');
};

const scopeOfResource = async (req: AuthRequest, id: string) => {
  const r = await prisma.libraryResource.findUnique({ where: { id } });
  if (!r || r.deletedAt) throw new AcademyError(404, 'Material no encontrado');
  const scope = await scopeFor(req, r.classroomId ?? 'general');
  if (r.visibility === 'staff' && scope.role === 'member') throw new AcademyError(404, 'Material no encontrado');
  return { r, scope };
};

const canEdit = (req: AuthRequest, r: { authorId: string }, scope: Scope) => scope.role === 'admin' || (scope.canUpload && (r.authorId === req.user!.userId || scope.role === 'staff'));

const author = { select: { id: true, firstName: true, lastName: true } } as const;

router.get('/status', (_req, res) => { res.json({ configured: storageConfigured(), maxBytes: MAX_BYTES, types: Object.keys(MIME_KIND) }); });

router.get('/', handle(async (req: AuthRequest, res) => {
  const scope = await scopeFor(req, req.query.classroomId);
  const rows = await prisma.libraryResource.findMany({
    where: { classroomId: scope.classroomId, deletedAt: null, ...(scope.role === 'member' ? { visibility: 'members' } : {}) },
    include: { author },
    orderBy: [{ folder: 'asc' }, { createdAt: 'desc' }],
  });
  const used = scope.role !== 'member' ? rows.reduce((s, r) => s + r.size, 0) : undefined;
  const { storageQuotaMb } = await getAcademySettings();
  res.json({ resources: rows, canUpload: scope.canUpload, usedBytes: used, quotaBytes: scope.classroomId ? storageQuotaMb * 1024 * 1024 : null });
}));

/** Paso 1: pedir el enlace de subida (se valida permiso, tipo, tamaño y cuota). */
router.post('/uploads', handle(async (req: AuthRequest, res) => {
  const scope = await scopeFor(req, req.body.classroomId);
  if (!scope.canUpload) throw new AcademyError(403, 'No tenés permiso para subir materiales');
  const mimeType = String(req.body.mimeType || '').toLowerCase();
  const size = Number(req.body.size);
  if (!MIME_KIND[mimeType]) throw new AcademyError(400, 'Tipo de archivo no permitido');
  if (!Number.isFinite(size) || size <= 0 || size > MAX_BYTES) throw new AcademyError(400, 'Tamaño inválido (máximo 2 GB)');
  if (scope.classroomId) {
    const { storageQuotaMb } = await getAcademySettings();
    const used = await prisma.libraryResource.aggregate({ where: { classroomId: scope.classroomId, deletedAt: null }, _sum: { size: true } });
    if ((used._sum.size ?? 0) + size > storageQuotaMb * 1024 * 1024) throw new AcademyError(413, `Se supera la cuota del aula (${storageQuotaMb} MB). Borrá materiales o pedí más espacio al administrador.`);
  }
  const safe = (text(req.body.filename, 120) ?? 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_');
  const key = `academy/${scope.classroomId ?? 'general'}/${crypto.randomUUID()}-${safe}`;
  res.json({ key, uploadUrl: await presignUpload(key, mimeType, size), headers: { 'Content-Type': mimeType } });
}));

/** Paso 2: registrar el material (archivo ya subido, o un enlace). */
router.post('/', handle(async (req: AuthRequest, res) => {
  const scope = await scopeFor(req, req.body.classroomId);
  if (!scope.canUpload) throw new AcademyError(403, 'No tenés permiso para subir materiales');
  const title = text(req.body.title, 160);
  if (!title) throw new AcademyError(400, 'Poné un título');
  const base = {
    classroomId: scope.classroomId,
    folder: text(req.body.folder, 60) ?? 'General',
    title,
    description: text(req.body.description, 2000),
    authorId: req.user!.userId,
    visibility: req.body.visibility === 'staff' ? 'staff' : 'members',
    downloadable: req.body.downloadable !== false,
  };
  let data;
  if (req.body.key) {
    const key = String(req.body.key);
    if (!key.startsWith(`academy/${scope.classroomId ?? 'general'}/`)) throw new AcademyError(400, 'Archivo inválido');
    const head = await headObject(key);
    if (!head) throw new AcademyError(400, 'El archivo no terminó de subirse');
    const mime = (head.contentType || String(req.body.mimeType || '')).toLowerCase();
    data = { ...base, storageKey: key, mimeType: mime, size: head.size, kind: MIME_KIND[mime] ?? 'document' };
  } else {
    const url = text(req.body.url, 1000);
    if (!url || !/^https?:\/\//i.test(url)) throw new AcademyError(400, 'Pegá un enlace válido (http o https)');
    data = { ...base, url, kind: KINDS.includes(req.body.kind) && req.body.kind !== 'link' ? req.body.kind : 'link' };
  }
  const resource = await prisma.libraryResource.create({ data, include: { author } });
  auditAcademy(req.user!.userId, 'library.create', 'library', resource.id, { classroomId: scope.classroomId, title, size: resource.size });
  res.status(201).json(resource);
}));

/** Abrir o descargar: enlace firmado de 5 minutos, después de validar el acceso. */
router.get('/:id/open', handle(async (req: AuthRequest, res) => {
  const { r, scope } = await scopeOfResource(req, String(req.params.id));
  const download = req.query.download === '1';
  if (download && !r.downloadable && scope.role === 'member') throw new AcademyError(403, 'Este material se puede ver pero no descargar');
  await prisma.libraryResource.update({ where: { id: r.id }, data: download ? { downloads: { increment: 1 } } : { views: { increment: 1 } } });
  if (!r.storageKey) return res.json({ url: r.url, kind: r.kind, mimeType: null });
  const ext = r.storageKey.split('.').pop();
  const url = await presignRead(r.storageKey, { download, filename: `${r.title}${ext && ext.length <= 5 ? `.${ext}` : ''}`, contentType: r.mimeType });
  res.json({ url, kind: r.kind, mimeType: r.mimeType });
}));

router.patch('/:id', handle(async (req: AuthRequest, res) => {
  const { r, scope } = await scopeOfResource(req, String(req.params.id));
  if (!canEdit(req, r, scope)) throw new AcademyError(403, 'No podés editar este material');
  const updated = await prisma.libraryResource.update({
    where: { id: r.id },
    data: {
      ...(req.body.title !== undefined ? { title: text(req.body.title, 160) ?? r.title } : {}),
      ...(req.body.description !== undefined ? { description: text(req.body.description, 2000) } : {}),
      ...(req.body.folder !== undefined ? { folder: text(req.body.folder, 60) ?? 'General' } : {}),
      ...(req.body.visibility !== undefined ? { visibility: req.body.visibility === 'staff' ? 'staff' : 'members' } : {}),
      ...(req.body.downloadable !== undefined ? { downloadable: !!req.body.downloadable } : {}),
    },
    include: { author },
  });
  res.json(updated);
}));

/** Nueva versión del archivo: reemplaza el contenido y suma una versión. */
router.put('/:id/file', handle(async (req: AuthRequest, res) => {
  const { r, scope } = await scopeOfResource(req, String(req.params.id));
  if (!canEdit(req, r, scope) || !r.storageKey) throw new AcademyError(403, 'No podés reemplazar este material');
  const key = String(req.body.key || '');
  if (!key.startsWith(`academy/${r.classroomId ?? 'general'}/`)) throw new AcademyError(400, 'Archivo inválido');
  const head = await headObject(key);
  if (!head) throw new AcademyError(400, 'El archivo no terminó de subirse');
  const old = r.storageKey;
  const updated = await prisma.libraryResource.update({
    where: { id: r.id },
    data: { storageKey: key, size: head.size, mimeType: head.contentType ?? r.mimeType, version: { increment: 1 } },
    include: { author },
  });
  await deleteObject(old);
  auditAcademy(req.user!.userId, 'library.version', 'library', r.id, { version: updated.version });
  res.json(updated);
}));

router.delete('/:id', handle(async (req: AuthRequest, res) => {
  const { r, scope } = await scopeOfResource(req, String(req.params.id));
  if (!canEdit(req, r, scope)) throw new AcademyError(403, 'No podés borrar este material');
  await prisma.libraryResource.update({ where: { id: r.id }, data: { deletedAt: new Date() } });
  if (r.storageKey) await deleteObject(r.storageKey);
  auditAcademy(req.user!.userId, 'library.delete', 'library', r.id, { title: r.title });
  res.json({ ok: true });
}));

export default router;
