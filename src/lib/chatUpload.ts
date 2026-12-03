import { academyApi } from '@/lib/api';

// Adjuntos del chat del aula: se suben directo al almacenamiento propio de OSCORP con un enlace firmado.

export type AttachmentKind = 'image' | 'video' | 'audio' | 'voice' | 'file';
export interface ChatAttachment {
  kind: AttachmentKind; name: string; mime?: string | null; size?: number | null; duration?: number | null;
  url: string | null; downloadUrl: string | null;
}

export const CHAT_MAX_BYTES = 100 * 1024 * 1024;
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|pif|vbs|vbe|js|mjs|jse|ws|wsf|ps1|psm1|sh|bash|jar|apk|app|dmg|deb|rpm|html?|xhtml|svg|php|py|dll|lnk|reg|hta|cpl)$/i;

export const formatBytes = (n?: number | null) => {
  if (!n) return '';
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
};
export const formatDuration = (s?: number | null) => {
  const t = Math.max(0, Math.round(s ?? 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
export const attachmentLabel = (kind?: string | null) =>
  ({ image: '📷 Foto', video: '🎬 Video', audio: '🎵 Audio', voice: '🎤 Nota de voz', file: '📎 Archivo' } as Record<string, string>)[kind ?? ''] ?? '📎 Adjunto';

/** Tipo del archivo para mostrar la vista previa antes de enviar. */
export const previewKind = (f: File): AttachmentKind => {
  if (/^image\/(jpeg|png|webp|gif)$/.test(f.type)) return 'image';
  if (f.type.startsWith('video/')) return 'video';
  if (f.type.startsWith('audio/')) return 'audio';
  return 'file';
};

/** Revisión rápida en el navegador (el servidor vuelve a validar todo). */
export const checkFile = (f: File): string | null => {
  if (BLOCKED_EXT.test(f.name)) return 'Ese tipo de archivo no se puede enviar por el chat';
  if (f.size <= 0) return 'El archivo está vacío';
  if (f.size > CHAT_MAX_BYTES) return `"${f.name}" supera los 100 MB. Para videos largos usá la Biblioteca del aula.`;
  return null;
};

/** Sube el archivo con progreso. Devuelve la clave para adjuntarlo al mensaje y una función para cancelar. */
export const uploadChatFile = (classroomId: string, channel: string, file: File, onProgress: (p: number) => void) => {
  let xhr: XMLHttpRequest | null = null;
  let cancelled = false;
  const promise = (async () => {
    const mimeType = (file.type || 'application/octet-stream').split(';')[0];
    const up = await academyApi.chat.requestUpload(classroomId, { channel, filename: file.name, mimeType, size: file.size });
    if (cancelled) throw new Error('cancelado');
    await new Promise<void>((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open('PUT', up.uploadUrl);
      xhr.setRequestHeader('Content-Type', up.headers?.['Content-Type'] ?? mimeType);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = () => (xhr!.status >= 200 && xhr!.status < 300 ? resolve() : reject(new Error(`No se pudo subir el archivo (${xhr!.status})`)));
      xhr.onerror = () => reject(new Error('No se pudo subir el archivo. Revisá tu conexión.'));
      xhr.onabort = () => reject(new Error('cancelado'));
      xhr.send(file);
    });
    return { key: up.key as string, mimeType };
  })();
  return { promise, cancel: () => { cancelled = true; xhr?.abort(); } };
};
