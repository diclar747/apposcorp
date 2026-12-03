import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AcademyError } from './academyService.js';

// Almacenamiento PROPIO de OSCORP (MinIO autoalojado, API compatible con S3). Nada de servicios externos.
// S3_ENDPOINT = URL pública (la usan los enlaces firmados que abre el navegador).
// S3_INTERNAL_ENDPOINT = URL interna opcional para operaciones del servidor (más rápida, sin salir del host).

const cfg = () => {
  const endpoint = process.env.S3_ENDPOINT;
  const accessKeyId = process.env.S3_ACCESS_KEY;
  const secretAccessKey = process.env.S3_SECRET_KEY;
  const bucket = process.env.S3_BUCKET;
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { endpoint, internal: process.env.S3_INTERNAL_ENDPOINT || endpoint, accessKeyId, secretAccessKey, bucket, region: process.env.S3_REGION || 'us-east-1' };
};

export const storageConfigured = () => !!cfg();

let clients: { pub: S3Client; int: S3Client; bucket: string } | null = null;
const getClients = () => {
  const c = cfg();
  if (!c) throw new AcademyError(503, 'El almacenamiento de archivos todavía no está habilitado en el servidor.');
  if (!clients) {
    const base = { region: c.region, credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey }, forcePathStyle: true };
    clients = { pub: new S3Client({ ...base, endpoint: c.endpoint }), int: new S3Client({ ...base, endpoint: c.internal }), bucket: c.bucket };
  }
  return clients;
};

/** Enlace firmado para que el navegador suba el archivo directo al almacenamiento (válido 15 min, tamaño y tipo fijos). */
export const presignUpload = async (key: string, contentType: string, size: number) => {
  const { pub, bucket } = getClients();
  return getSignedUrl(pub, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }), { expiresIn: 15 * 60 });
};

/** Enlace firmado de lectura (5 min por defecto). download=true fuerza la descarga con el nombre del archivo. */
export const presignRead = async (key: string, opts: { download?: boolean; filename?: string; contentType?: string | null; expiresIn?: number } = {}) => {
  const { pub, bucket } = getClients();
  const name = (opts.filename || 'archivo').replace(/[^\w.\- ()áéíóúñÁÉÍÓÚÑ]/g, '_').slice(0, 120);
  return getSignedUrl(pub, new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `${opts.download ? 'attachment' : 'inline'}; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    ...(opts.contentType ? { ResponseContentType: opts.contentType } : {}),
  }), { expiresIn: opts.expiresIn ?? 5 * 60 });
};

export const headObject = async (key: string) => {
  const { int, bucket } = getClients();
  try {
    const r = await int.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: Number(r.ContentLength ?? 0), contentType: r.ContentType ?? null };
  } catch {
    return null;
  }
};

export const deleteObject = async (key: string) => {
  const { int, bucket } = getClients();
  await int.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch((e) => console.error('[almacenamiento] borrar', key, e?.message));
};
