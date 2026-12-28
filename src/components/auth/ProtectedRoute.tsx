import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores';
import type { UserRole } from '@/types';
import { homeFor } from '@/lib/access';
import { loginUrlFor, wasExplicitLogout } from '@/lib/redirect';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/shared/PageLoader';

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Roles que pueden entrar. Sin esto, alcanza con tener sesión. */
  allowedRoles?: UserRole[];
  /** Espera a que el servidor confirme los roles en esta visita antes de mostrar nada (panel de administración). */
  verified?: boolean;
  /** Qué mostrar a quien no tiene el rol. Por defecto se avisa y se lo lleva a su propio panel. */
  denied?: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles, verified = false, denied }) => {
  const { isAuthenticated, isHydrated, user, activeRole, sessionStatus, setActiveRole, fetchCurrentUser } = useAuthStore();
  const location = useLocation();

  // Se decide con los roles reales de la cuenta, no con el rol activo guardado en el navegador
  const areaRole = allowedRoles?.find((r) => user?.roles?.includes(r));

  // Al entrar a un panel, ese pasa a ser el rol activo (selector de contexto, página no encontrada, etc.)
  useEffect(() => {
    if (isAuthenticated && areaRole && activeRole !== areaRole) setActiveRole(areaRole);
  }, [isAuthenticated, areaRole, activeRole, setActiveRole]);

  if (!isHydrated) return null;

  if (!isAuthenticated) {
    const to = wasExplicitLogout() ? '/login' : loginUrlFor(location.pathname + location.search);
    return <Navigate to={to} state={{ from: location }} replace />;
  }

  if (!user || (verified && sessionStatus !== 'verified')) {
    return sessionStatus === 'error' ? <SessionError onRetry={fetchCurrentUser} /> : <PageLoader />;
  }

  if (allowedRoles && !areaRole) {
    return <>{denied ?? <NoAccess to={homeFor(user.roles)} />}</>;
  }

  return <>{children}</>;
};

function NoAccess({ to }: { to: string }) {
  useEffect(() => { toast.error('Tu cuenta no tiene acceso a esa sección', { id: 'sin-acceso' }); }, []);
  return <Navigate to={to} replace />;
}

function SessionError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-6 text-center dark:bg-slate-950">
      <WifiOff className="h-10 w-10 text-slate-400" />
      <p className="font-bold text-slate-800 dark:text-white">No pudimos confirmar tu sesión</p>
      <p className="max-w-sm text-sm text-slate-500">Revisá tu conexión a internet y volvé a intentar.</p>
      <Button onClick={onRetry}>Reintentar</Button>
    </div>
  );
}
