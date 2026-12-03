import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuthStore } from '@/stores';
import { cn } from '@/lib/utils';

/** Botón para volver al panel de administración, visible solo para el super admin (en Ingenio y el panel del capacitador). */
export function AdminShortcut({ dark = false }: { dark?: boolean }) {
  const { user, setActiveRole } = useAuthStore();
  if (!user?.roles?.includes('superadmin')) return null;
  return (
    <Link
      to="/admin"
      onClick={() => setActiveRole('superadmin')}
      title="Volver al panel de administración"
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-black transition',
        dark ? 'bg-white/10 text-amber-300 hover:bg-white/20' : 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300',
      )}
    >
      <ShieldCheck className="h-4 w-4" />
      <span className="hidden sm:inline">Panel de administración</span>
    </Link>
  );
}
