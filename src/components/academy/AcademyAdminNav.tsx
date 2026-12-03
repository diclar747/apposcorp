import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, School, UserCog, BadgeDollarSign, CalendarDays, Settings2, Library } from 'lucide-react';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/admin/academia', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/academia/aulas', label: 'Aulas', icon: School },
  { href: '/admin/academia/capacitadores', label: 'Capacitadores', icon: UserCog },
  { href: '/admin/academia/planes', label: 'Planes y membresías', icon: BadgeDollarSign },
  { href: '/admin/academia/calendario', label: 'Calendario', icon: CalendarDays },
  { href: '/admin/academia/biblioteca', label: 'Biblioteca', icon: Library },
  { href: '/admin/academia/configuracion', label: 'Configuración', icon: Settings2 },
];

/** Pestañas de la sección Academia del super admin (desplazables en el celular). */
export function AcademyAdminNav() {
  const { pathname } = useLocation();
  const active = (href: string) => (href === '/admin/academia' ? pathname === href : pathname.startsWith(href));
  return (
    <nav className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex min-w-max gap-1.5 px-1">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              to={t.href}
              className={cn(
                'flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition',
                active(t.href) ? 'bg-[#0b1b3a] text-amber-300 shadow-md' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
              )}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
