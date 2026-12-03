import { io, type Socket } from 'socket.io-client';

// Conexión de tiempo real propia (socket.io en el mismo servidor de OSCORP), una sola por pestaña.
let socket: Socket | null = null;
let socketToken: string | null = null;

const getToken = () => localStorage.getItem('oscorp-token') || sessionStorage.getItem('oscorp-token');

export const getRealtime = (): Socket | null => {
  const token = getToken();
  if (!token) return null;
  if (socket && socketToken === token) return socket;
  socket?.disconnect();
  socketToken = token;
  socket = io({ path: '/api/socket.io', auth: { token }, transports: ['websocket', 'polling'], reconnectionDelayMax: 10_000 });
  return socket;
};
