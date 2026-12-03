import { useEffect, useState, Suspense } from 'react';
import { PageLoader } from '@/components/shared/PageLoader';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, School, CalendarDays, LogOut, Sun, Moon, ShieldAlert, Loader2 } from 'lucide-react';
import { useAuthStore, useThemeStore } from '@/stores';
import { academyApi } from '@/lib/api';
import { cn, getInitials } from '@/lib/utils';
import { STAFF_STATE, STAFF_TITLE_LABEL } from '@/lib/academy';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { RoleSelector } from '@/components/shared/RoleSelector';
import { AdminShortcut } from '@/components/shared/AdminShortcut';
import { NotificationDropdown } from '@/components/shared/NotificationDropdown';
import { IngenioBottomNav, type IngenioNavItem } from '@/components/ingenio/IngenioBottomNav';

// Panel del capacitador (docente, coordinador, moderador). Misma cuenta OSCORP, en la web y en la app (PWA).
const menu: (IngenioNavItem & { label: string })[] = [
  { icon: LayoutDashboard, label: 'Inicio', short: 'Inicio', href: '/capacitador' },
  { icon: School, label: 'Mis aulas', short: 'Aulas', href: '/capacitador/aulas' },
  { icon: CalendarDays, label: 'Calendario', short: 'Calendario', href: '/capacitador/calendario' },
];

interface StaffMe { state: string; staff: { title: string; titleLabel: string; expiresAt?: string | null } | null }

export default function AcademicLayout() {
  const { user, logout } = useAuthStore();
  const { resolvedTheme, toggleTheme } = useThemeStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [me, setMe] = useState<StaffMe | null>(null);

  useEffect(() => {
    academyApi.staff.me().then(setMe).catch(() => setMe({ state: 'none', staff: null }));
  }, [user?.id]);

  const isActive = (href: string) => (href === '/capacitador' ? location.pathname === href : location.pathname.startsWith(href));
  const title = me?.staff ? STAFF_TITLE_LABEL[me.staff.title] ?? me.staff.titleLabel : me?.state === 'admin' ? 'Administrador' : 'Capacitador';
  const allowed = me?.state === 'active' || me?.state === 'admin';

  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <div className="min-h-screen-safe flex flex-col bg-slate-50 font-sans dark:bg-slate-950 md:flex-row">
      <aside className="hidden w-64 shrink-0 flex-col bg-gradient-to-b from-[#0b1b3a] to-[#0a1120] text-white md:sticky md:top-0 md:flex md:h-screen">
        <div className="flex items-center gap-3 border-b border-white/10 p-5">
          <img src="/icons/icon-192x192.png" alt="Oscorp" className="h-10 w-10 rounded-xl object-cover" />
          <div>
            <p className="text-lg font-black leading-none tracking-tight">Academia</p>
            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-300">Panel capacitador</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {menu.map((item) => (
            <Link key={item.href} to={item.href} className={cn('flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition', isActive(item.href) ? 'bg-amber-400 text-amber-950 shadow-lg shadow-amber-500/20' : 'text-slate-300 hover:bg-white/5 hover:text-white')}>
              <item.icon className="h-5 w-5" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="mb-2 flex items-center gap-3 px-2">
            <Avatar className="h-9 w-9 border border-amber-400/40">
              <AvatarImage src={user?.avatar} />
              <AvatarFallback className="bg-amber-500 text-xs font-bold text-amber-950">{user ? getInitials(user.firstName, user.lastName || '') : 'C'}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{user?.firstName} {user?.lastName}</p>
              <p className="truncate text-[10px] font-bold uppercase tracking-wider text-amber-300">{title}</p>
            </div>
          </div>
          <button onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-rose-300 hover:bg-white/5">
            <LogOut className="h-5 w-5" />Cerrar sesión
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b1b3a]/95 pt-safe text-white backdrop-blur-xl md:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link to="/capacitador" className="flex items-center gap-2">
            <img src="/icons/icon-192x192.png" alt="Oscorp" className="h-8 w-8 rounded-lg object-cover" />
            <span className="text-lg font-black tracking-tight">Academia</span>
          </Link>
          <div className="flex items-center gap-1">
            <AdminShortcut dark />
            <RoleSelector />
            <button onClick={toggleTheme} className="p-2 text-slate-300" title={resolvedTheme === 'light' ? 'Modo oscuro' : 'Modo claro'}>
              {resolvedTheme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
            </button>
            <NotificationDropdown />
            <button onClick={handleLogout} className="p-2 text-rose-300" title="Cerrar sesión"><LogOut className="h-5 w-5" /></button>
          </div>
        </div>
      </header>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 hidden items-center justify-end gap-2 border-b border-slate-200/50 bg-white/50 px-8 py-4 backdrop-blur-md dark:border-slate-800/50 dark:bg-slate-900/50 md:flex">
          <AdminShortcut />
          <RoleSelector />
          <button onClick={toggleTheme} className="p-2 text-slate-400 hover:text-amber-600" title={resolvedTheme === 'light' ? 'Modo oscuro' : 'Modo claro'}>
            {resolvedTheme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
          </button>
          <NotificationDropdown />
        </header>
        <div className="flex-1 p-4 pb-navbar sm:p-6 md:p-8 md:pb-10">
          <div className="mx-auto max-w-6xl">
            {!me ? (
              <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-amber-500" /></div>
            ) : allowed ? (
              <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
            ) : (
              <NotEnabled state={me.state} expiresAt={me.staff?.expiresAt} />
            )}
          </div>
        </div>
      </main>

      {allowed && <IngenioBottomNav items={menu} rootHref="/capacitador" />}
    </div>
  );
}

function NotEnabled({ state, expiresAt }: { state: string; expiresAt?: string | null }) {
  const label = STAFF_STATE[state]?.label ?? 'Sin habilitar';
  const text = state === 'expired'
    ? `Tu habilitación como capacitador venció${expiresAt ? ` el ${new Date(expiresAt).toLocaleDateString('es-PY')}` : ''}. Pedile al administrador que la renueve.`
    : state === 'suspended'
      ? 'Tu habilitación como capacitador está suspendida. Contactá al administrador.'
      : state === 'scheduled'
        ? 'Tu habilitación como capacitador todavía no empezó.'
        : 'Tu cuenta no está habilitada como capacitador de la Academia.';
  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-3xl border border-slate-100 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <ShieldAlert className="mx-auto h-12 w-12 text-amber-500" />
      <p className="text-xl font-black text-slate-900 dark:text-white">Capacitador: {label.toLowerCase()}</p>
      <p className="text-sm text-slate-500">{text}</p>
      <Button asChild variant="outline" className="rounded-xl"><Link to="/ingenio">Ir a Ingenio Millonario</Link></Button>
    </div>
  );
}
