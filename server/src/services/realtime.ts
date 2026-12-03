import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { verifyToken } from '../utils/jwt.js';
import { getUserState } from '../middleware/auth.js';
import { getClassroomRole } from './academyService.js';

// Tiempo real propio (socket.io en el mismo servidor): chat del aula y presencia.
// Autenticación con el token de la sesión; cada sala se valida contra el acceso al aula.

let io: Server | null = null;

export const initRealtime = (server: HttpServer) => {
  io = new Server(server, { path: '/api/socket.io', serveClient: false, cors: { origin: true, credentials: true } });

  io.use(async (socket, next) => {
    try {
      const token = String(socket.handshake.auth?.token ?? '');
      const decoded = verifyToken(token);
      const state = await getUserState(decoded.userId);
      if (!state.active) return next(new Error('unauthorized'));
      socket.data.user = { userId: decoded.userId, roles: state.roles as string[] };
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('classroom:join', async (classroomId: unknown, ack?: (r: { ok: boolean }) => void) => {
      if (typeof classroomId !== 'string') return ack?.({ ok: false });
      const role = await getClassroomRole(socket.data.user, classroomId).catch(() => null);
      if (!role) return ack?.({ ok: false });
      await socket.join(`cls:${classroomId}`);
      ack?.({ ok: true });
      emitPresence(classroomId);
    });
    socket.on('classroom:leave', async (classroomId: unknown) => {
      if (typeof classroomId !== 'string') return;
      await socket.leave(`cls:${classroomId}`);
      emitPresence(classroomId);
    });
    socket.on('disconnecting', () => {
      for (const room of socket.rooms) if (room.startsWith('cls:')) setTimeout(() => emitPresence(room.slice(4)), 100);
    });
  });
  console.log('🔌 Tiempo real listo (/api/socket.io)');
};

const emitPresence = async (classroomId: string) => {
  if (!io) return;
  const sockets = await io.in(`cls:${classroomId}`).fetchSockets();
  const online = new Set(sockets.map((s) => s.data.user?.userId)).size;
  io.to(`cls:${classroomId}`).emit('presence', { classroomId, online });
};

export const emitToClassroom = (classroomId: string, event: string, payload: unknown) => {
  io?.to(`cls:${classroomId}`).emit(event, payload);
};
