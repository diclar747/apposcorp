import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { School, Crown, BookOpen, CalendarClock, ChevronRight, Sparkles } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { useAuthStore } from '@/stores';
import { ENROLLMENT_STATUS, daysLeft, formatDate, fullName, type ClassSession, type Classroom, type Membership, type UserCard } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { AulaNav } from '@/components/academy/AulaNav';
import { AcademyHero, ClassroomCover, EmptyState, LiveJoinButton, NextSessionCard, Panel, ProgressRing, SessionRow, StatusPill } from '@/components/academy/AcademyUI';

interface Home {
  membership: Membership | null;
  pendingMembership: Membership | null;
  classrooms: { id: string; status: string; hasAccess: boolean; classroom: Classroom & { staff: { role: string; user: UserCard }[]; _count: { sessions: number } } }[];
  nextSession: ClassSession | null;
  upcoming: ClassSession[];
  courses: { id: string; progress: number; course: { id: string; title: string; coverImage?: string | null; category: string } }[];
  isGraduate: boolean;
}

/** Inicio del Aula Virtual: próxima clase, membresía, mis aulas, cursos y calendario (lo primero que pide la propuesta). */
export default function AulaHome() {
  const { user } = useAuthStore();
  const [h, setH] = useState<Home | null>(null);
  useEffect(() => { academyApi.student.home().then(setH).catch(() => {}); }, []);

  const avgProgress = h?.courses.length ? h.courses.reduce((s, c) => s + c.progress, 0) / h.courses.length : 0;
  const left = daysLeft(h?.membership?.expiresAt);
  const mine = (h?.classrooms ?? []).filter((e) => e.status !== 'removed');

  return (
    <div className="space-y-5">
      <AcademyHero
        eyebrow={h?.isGraduate ? 'Egresado · Ingenio Millonario' : 'Aula Virtual · Ingenio Millonario'}
        title={<>¡Hola, <span className="text-amber-300">{user?.firstName}</span>!</>}
        subtitle="“El conocimiento es la clave de tu libertad financiera.” Seguí aprendiendo con clases en vivo, tus aulas y la comunidad."
        aside={<div className="text-white"><ProgressRing value={avgProgress} size={96} label="progreso" /></div>}
      >
        <Button asChild className="rounded-xl bg-amber-400 font-black text-amber-950 hover:bg-amber-300"><Link to="/ingenio/aula/catalogo">Explorar aulas</Link></Button>
        <Button asChild variant="secondary" className="rounded-xl font-bold"><Link to="/ingenio/academia">Mis cursos</Link></Button>
      </AcademyHero>

      <AulaNav />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <NextSessionCard
          session={h?.nextSession}
          emptyText="No tenés clases programadas. Sumate a un aula para empezar."
          action={h?.nextSession ? (h.nextSession.status === 'live' ? <LiveJoinButton session={h.nextSession} size="lg" /> : <Button asChild className="rounded-xl bg-[#0b1b3a] font-black text-white hover:bg-[#122a55]"><Link to={`/ingenio/aula/${h.nextSession.classroomId}`}>Ir al aula</Link></Button>) : undefined}
        />
        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-amber-600"><Crown className="h-4 w-4" />Mi membresía</p>
          {h?.membership ? (
            <>
              <p className="mt-2 text-xl font-black">{h.membership.plan?.name}</p>
              <p className="text-sm text-slate-500">Vigente hasta {h.membership.expiresAt ? formatDate(h.membership.expiresAt) : '—'}</p>
              {left !== null && left <= 7 && <p className="mt-1 text-sm font-bold text-amber-600">Vence en {left} día{left === 1 ? '' : 's'}</p>}
              <Button asChild size="sm" variant="outline" className="mt-4 rounded-xl"><Link to="/ingenio/aula/membresia">Renovar o cambiar</Link></Button>
            </>
          ) : h?.pendingMembership ? (
            <>
              <p className="mt-2 text-xl font-black">{h.pendingMembership.plan?.name}</p>
              <StatusPill label="Pago en revisión" tone="warn" />
              <p className="mt-2 text-sm text-slate-500">Te avisamos apenas se apruebe.</p>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-500">Activá un plan para entrar a las aulas incluidas, clases en vivo y la biblioteca.</p>
              <Button asChild size="sm" className="mt-4 rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400"><Link to="/ingenio/aula/membresia">Ver planes</Link></Button>
            </>
          )}
        </div>
        <Panel title="Próximas clases" icon={CalendarClock}>
          {h && h.upcoming.length === 0 ? <p className="text-sm text-slate-500">Nada en agenda.</p> : (
            <div className="space-y-2">{(h?.upcoming ?? []).slice(0, 3).map((s) => <SessionRow key={s.id} session={s} />)}</div>
          )}
        </Panel>
      </div>

      <Panel title="Mis aulas" icon={School} action={<Link to="/ingenio/aula/catalogo" className="text-xs font-bold text-amber-600">Ver catálogo</Link>}>
        {h && mine.length === 0 ? (
          <EmptyState icon={Sparkles} title="Todavía no estás en ninguna aula" text="Explorá el catálogo: aulas en vivo, mentorías y talleres para egresados." action={<Button asChild className="rounded-xl bg-amber-500 font-black text-amber-950"><Link to="/ingenio/aula/catalogo">Explorar aulas</Link></Button>} />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((e) => {
              const st = ENROLLMENT_STATUS[e.status] ?? ENROLLMENT_STATUS.active;
              const teacher = e.classroom.staff.find((s) => s.role === 'teacher') ?? e.classroom.staff[0];
              return (
                <Link key={e.id} to={`/ingenio/aula/${e.classroom.id}`} className="group overflow-hidden rounded-2xl border border-slate-100 transition hover:shadow-lg dark:border-slate-800">
                  <div className="relative h-28"><ClassroomCover src={e.classroom.coverImage} name={e.classroom.name} />
                    <div className="absolute left-2 top-2">{e.status !== 'active' ? <StatusPill label={st.label} tone={st.tone} /> : !e.hasAccess ? <StatusPill label="Sin acceso: renová la membresía" tone="bad" /> : null}</div>
                  </div>
                  <div className="p-3">
                    <p className="truncate font-black">{e.classroom.name}</p>
                    <p className="flex items-center justify-between text-xs text-slate-500">
                      <span className="truncate">{teacher ? fullName(teacher.user) : 'Docente por asignar'}</span>
                      <span className="flex shrink-0 items-center gap-1">{e.classroom._count.sessions} clases <ChevronRight className="h-3.5 w-3.5" /></span>
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel title="Tus cursos activos" icon={BookOpen} action={<Link to="/ingenio/academia" className="text-xs font-bold text-amber-600">Ver todos</Link>}>
        {h && h.courses.length === 0 ? <p className="text-sm text-slate-500">Todavía no empezaste cursos.</p> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(h?.courses ?? []).map((c) => (
              <Link key={c.id} to={`/ingenio/cursos/${c.course.id}`} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 hover:bg-amber-50 dark:bg-slate-800/60 dark:hover:bg-amber-500/10">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl"><ClassroomCover src={c.course.coverImage} name={c.course.title} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black">{c.course.title}</p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full bg-amber-500" style={{ width: `${Math.round(c.progress)}%` }} /></div>
                </div>
                <span className="text-xs font-black text-slate-500 tnum">{Math.round(c.progress)}%</span>
              </Link>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
