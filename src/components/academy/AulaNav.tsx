import { Link, useLocation } from 'react-router-dom';
import { Home, LayoutGrid, CalendarDays, Crown, Library } from 'lucide-react';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/ingenio/aula', label: 'Inicio', icon: Home },
  { href: '/ingenio/aula/catalogo', label: 'Catálogo de aulas', icon: LayoutGrid },
  { href: '/ingenio/aula/calendario', label: 'Calendario', icon: CalendarDays },
  { href: '/ingenio/aula/biblioteca', label: 'Biblioteca', icon: Library },
  { href: '/ingenio/aula/membresia', label: 'Mi membresía', icon: Crown },
];

/** Pestañas del Aula Virtual del alumno. */
export function AulaNav() {
  const { pathname } = useLocation();
  return (
    <nav className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex min-w-max gap-1.5 px-1">
        {TABS.map((t) => {
          const active = t.href === '/ingenio/aula' ? pathname === t.href : pathname.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link to={t.href} className={cn('flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition', active ? 'bg-[#0b1b3a] text-amber-300 shadow-md' : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800')}>
                <t.icon className="h-4 w-4" />{t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
