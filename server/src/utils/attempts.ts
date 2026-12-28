import type { Request } from 'express';

// Freno a quien prueba contraseñas o PIN hasta acertar. En memoria: hay un solo proceso de servidor.
const WINDOW_MS = 15 * 60 * 1000;
const tries = new Map<string, { count: number; until: number }>();

/** Cuenta el intento ANTES de comparar (así pedidos simultáneos no se saltean el tope). false = demasiados. */
export const allowAttempt = (key: string, max: number): boolean => {
  const now = Date.now();
  if (tries.size > 5000) for (const [k, v] of tries) if (v.until <= now) tries.delete(k);
  const entry = tries.get(key);
  if (!entry || entry.until <= now) {
    tries.set(key, { count: 1, until: now + WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= max;
};

/** Acertó: el contador vuelve a cero. */
export const clearAttempts = (key: string) => { tries.delete(key); };

/** IP que vio nuestro proxy: la última de la lista (las anteriores las puede inventar el navegador). */
export const clientIp = (req: Request): string =>
  String(req.headers['x-forwarded-for'] ?? '').split(',').pop()?.trim() || req.socket.remoteAddress || '';
