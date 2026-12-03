import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { School, Users, CalendarClock, Radio, ChevronRight } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { useAuthStore } from '@/stores';
import { formatDate, STAFF_TITLE_LABEL, type ClassSession, type Classroom } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { AcademyHero, ClassroomCover, EmptyState, LiveJoinButton, NextSessionCard, Panel, SessionRow, StatTile } from '@/components/academy/AcademyUI';

interface Dash {
  staff: { title: string; permissions: string[]; expiresAt?: string | null } | null;
  classrooms: (Classroom & { _count: { enrollments: number; sessions: number } })[];
  nextSession: ClassSession | null;
  upcoming: ClassSession[];
  stats: { classrooms: number; students: number; sessionsThisWeek: number; liveNow: number };
}

export default function AcademicDashboard() {
  const { user } = useAuthStore();
  const [d, setD] = useState<Dash | null>(null);
  useEffect(() => { academyApi.staff.dashboard().then(setD).catch(() => {}); }, []);

  return (
    <div className="space-y-5">
      <AcademyHero
        eyebrow={d?.staff ? STAFF_TITLE_LABEL[d.staff.title] ?? 'Capacitador' : 'Panel del capacitador'}
        title={<>¡Hola, <span className="text-amber-300">{user?.firstName}</span>!</>}
        subtitle={d?.staff?.expiresAt ? `Tu habilitación está vigente hasta el ${formatDate(d.staff.expiresAt)}.` : 'Tus aulas, clases y alumnos en un solo lugar.'}
      >
        <Button asChild className="rounded-xl bg-amber-400 font-black text-amber-950 hover:bg-amber-300"><Link to="/capacitador/aulas">Mis aulas</Link></Button>
        <Button asChild variant="secondary" className="rounded-xl font-bold"><Link to="/capacitador/calendario">Calendario</Link></Button>
      </AcademyHero>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={School} label="Mis aulas" value={d?.stats.classrooms ?? '–'} accent="indigo" />
        <StatTile icon={Users} label="Alumnos" value={d?.stats.students ?? '–'} accent="sky" />
        <StatTile icon={CalendarClock} label="Clases esta semana" value={d?.stats.sessionsThisWeek ?? '–'} accent="amber" />
        <StatTile icon={Radio} label="En vivo ahora" value={d?.stats.liveNow ?? '–'} accent="rose" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.4fr]">
        <NextSessionCard
          session={d?.nextSession}
          emptyText="No tenés clases programadas. Programalas desde tus aulas."
          action={d?.nextSession ? (
            <div className="flex flex-wrap gap-2">
              <LiveJoinButton session={d.nextSession} asHost={!!d.staff?.permissions.includes('sessions.host') || !d.staff} size="lg" />
              <Button asChild className="rounded-xl bg-white/90 font-black text-[#0b1b3a] hover:bg-white"><Link to={`/capacitador/aulas/${d.nextSession.classroomId}`}>Ir al aula</Link></Button>
            </div>
          ) : undefined}
        />
        <Panel title="Próximas clases" icon={CalendarClock}>
          {d && d.upcoming.length === 0 ? <p className="text-sm text-slate-500">Sin clases próximas.</p> : (
            <div className="space-y-2">{(d?.upcoming ?? []).slice(0, 5).map((s) => <SessionRow key={s.id} session={s} />)}</div>
          )}
        </Panel>
      </div>

      <Panel title="Mis aulas" icon={School} action={<Link to="/capacitador/aulas" className="text-xs font-bold text-amber-600">Ver todas</Link>}>
        {d && d.classrooms.length === 0 ? (
          <EmptyState icon={School} title="Todavía no tenés aulas asignadas" text="El administrador te asigna aulas desde la Academia." />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(d?.classrooms ?? []).map((c) => (
              <Link key={c.id} to={`/capacitador/aulas/${c.id}`} className="group flex items-center gap-3 rounded-2xl bg-slate-50 p-3 transition hover:bg-amber-50 dark:bg-slate-800/60 dark:hover:bg-amber-500/10">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl"><ClassroomCover src={c.coverImage} name={c.name} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-black">{c.name}</p>
                  <p className="text-xs text-slate-500">{c._count.enrollments} alumnos · {c._count.sessions} clases próximas</p>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-amber-600" />
              </Link>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
