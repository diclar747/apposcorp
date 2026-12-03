import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { academyApi } from '@/lib/api';

// Sala de espera del aula (como en Meet): quien puede admitir ve al instante a quien pide entrar con el enlace.
// Tiempo real por socket.io propio + sondeo de respaldo por si la conexión se cae.

export interface AccessRequestRow {
  id: string; joinedAt: string;
  user: { id: string; firstName: string; lastName: string; email: string; avatar?: string | null };
}
export interface AccessRequestsData { requests: AccessRequestRow[]; seats: number; maxEnrolled: number; full: boolean }
type WatchEvent = { type: 'request'; name?: string } | { type: 'resolved' } | { type: 'poll' };

/** Escucha pedidos de entrada de un aula (null = no escuchar). La librería de tiempo real se carga recién acá. */
export function useAccessWatch(classroomId: string | null | undefined, onChange: (ev: WatchEvent) => void, pollMs = 20_000) {
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });

  useEffect(() => {
    if (!classroomId) return;
    let socket: Socket | null = null;
    let disposed = false;
    const mine = (p: { classroomId?: string } | undefined) => p?.classroomId === classroomId;
    const onRequest = (p: { classroomId?: string; name?: string }) => { if (mine(p)) cb.current({ type: 'request', name: p.name }); };
    const onResolved = (p: { classroomId?: string }) => { if (mine(p)) cb.current({ type: 'resolved' }); };
    const watch = () => { socket?.emit('access:watch', classroomId); };
    import('@/lib/realtime').then(({ getRealtime }) => {
      if (disposed) return;
      socket = getRealtime();
      if (!socket) return;
      socket.on('access:request', onRequest);
      socket.on('access:resolved', onResolved);
      socket.on('connect', watch); // al reconectar hay que volver a anotarse
      if (socket.connected) watch();
    }).catch(() => {});
    const timer = setInterval(() => cb.current({ type: 'poll' }), pollMs);
    return () => {
      disposed = true;
      clearInterval(timer);
      if (socket) {
        socket.off('access:request', onRequest);
        socket.off('access:resolved', onResolved);
        socket.off('connect', watch);
        socket.emit('access:unwatch', classroomId);
      }
    };
  }, [classroomId, pollMs]);
}

/** Lista de pedidos pendientes + admitir/rechazar. `onNew` se llama cuando llega un pedido nuevo en vivo. */
export function useAccessRequests(classroomId: string | null | undefined, onNew?: (name?: string) => void) {
  const [data, setData] = useState<AccessRequestsData | null>(null);
  const load = useCallback(() => {
    if (!classroomId) return;
    academyApi.requests.list(classroomId).then(setData).catch(() => {});
  }, [classroomId]);
  useEffect(() => { load(); }, [load]);
  useAccessWatch(classroomId, (ev) => {
    if (ev.type === 'request') onNew?.(ev.name);
    load();
  }, 15_000);

  const resolve = async (enrollmentId: string, action: 'admit' | 'reject', ignoreCapacity = false) => {
    if (!classroomId) return;
    await academyApi.requests.resolve(classroomId, enrollmentId, { action, ignoreCapacity });
    load();
  };
  return { data: classroomId ? data : null, load, resolve };
}
