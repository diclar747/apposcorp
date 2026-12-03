import type { Server } from 'socket.io';

// Punto único para emitir eventos de tiempo real desde cualquier servicio sin importar realtime.ts
// (evita dependencias circulares con academyService). Salas:
//   user:<id>  cada usuario conectado (avisos, respuesta a su pedido de entrar)
//   mgr:<id>   quienes pueden admitir en el aula <id> (pedidos de entrada)
//   cls:<id>   miembros del aula (chat, presencia)

let io: Server | null = null;

export const setRealtimeServer = (server: Server) => { io = server; };

export const emitToUser = (userId: string, event: string, payload: unknown) => {
  io?.to(`user:${userId}`).emit(event, payload);
};

export const emitToManagers = (classroomId: string, event: string, payload: unknown) => {
  io?.to(`mgr:${classroomId}`).emit(event, payload);
};

export const emitToClassroomRoom = (classroomId: string, event: string, payload: unknown) => {
  io?.to(`cls:${classroomId}`).emit(event, payload);
};
