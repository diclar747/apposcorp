import type { UserRole } from '@/types';

// Quién puede abrir cada panel. Siempre se decide con los roles REALES de la cuenta (los que manda el servidor),
// nunca con el "rol activo" guardado en el navegador. El servidor valida además cada dato por su cuenta.

export const ADMIN_ROLES: UserRole[] = ['superadmin'];
export const SELLER_ROLES: UserRole[] = ['seller'];
export const ACADEMIC_ROLES: UserRole[] = ['academic', 'superadmin'];

/** Paneles reservados. /app, /ingenio, /aula y /vivo son la zona personal: los usa cualquier cuenta con sesión. */
const RESTRICTED: [string, UserRole[]][] = [
  ['/admin', ADMIN_ROLES],
  ['/vendedor', SELLER_ROLES],
  ['/capacitador', ACADEMIC_ROLES],
];

const HOME: Record<UserRole, string> = {
  superadmin: '/admin',
  academic: '/capacitador',
  seller: '/vendedor',
  client: '/app',
  ingenio: '/ingenio',
};
// De mayor a menor: con varios roles, se entra por el primero que tenga
const PRIORITY: UserRole[] = ['superadmin', 'academic', 'seller', 'client', 'ingenio'];

export const defaultRole = (roles: UserRole[] = []): UserRole => PRIORITY.find((r) => roles.includes(r)) ?? 'client';

/** El rol activo solo vale si la cuenta lo tiene; si no, el que le corresponde. */
export const validRole = (active: UserRole | null | undefined, roles: UserRole[] = []): UserRole =>
  active && roles.includes(active) ? active : defaultRole(roles);

export const homeForRole = (role: UserRole | null | undefined) => (role ? HOME[role] : '/') ?? '/';
export const homeFor = (roles: UserRole[] = []) => HOME[defaultRole(roles)];

/** ¿Esta cuenta puede abrir esa página? (para no volver, tras el login, al panel de otra persona) */
export const canOpenPath = (path: string, roles: UserRole[] = []): boolean => {
  const clean = path.split(/[?#]/)[0].replace(/\/{2,}/g, '/').toLowerCase();
  const area = RESTRICTED.find(([base]) => clean === base || clean.startsWith(`${base}/`));
  return !area || area[1].some((r) => roles.includes(r));
};
