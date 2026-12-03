import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, CalendarClock, Users, Radio } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { CLASSROOM_ROLE_LABEL, ENROLLMENT_STATUS, MODALITY_LABEL, formatDate, fullName, type ClassSession, type Classroom, type UserCard } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ClassroomCover, EmptyState, LiveJoinButton, Panel, SessionRow, StatusPill } from '@/components/academy/AcademyUI';
import { SessionFormDialog } from '@/components/academy/AcademyDialogs';
import { ClassroomChat } from '@/components/academy/ClassroomChat';
import { LibraryPanel } from '@/components/academy/LibraryPanel';
import { AccessRequests, ShareAccessCard } from '@/components/academy/ShareAccess';
import { useAuthStore } from '@/stores';
import { useAccessWatch } from '@/hooks/useAccessRequests';

type Detail = Classroom & {
  staff: { userId: string; role: string; user: UserCard }[];
  enrollments?: { id: string; status: string; joinedAt: string; user: UserCard }[];
  sessions: ClassSession[];
  myRole: string;
  can: { manageAccess: boolean; createSessions: boolean; host: boolean; viewStudents: boolean; attendance: boolean; moderate: boolean; upload: boolean };
};

export default function AcademicClassroomDetail() {
  const { id = '' } = useParams();
  const { user } = useAuthStore();
  const [c, setC] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [sessionOpen, setSessionOpen] = useState(false);
  const [editing, setEditing] = useState<ClassSession | null>(null);
  const [now] = useState(() => Date.now());

  const load = useCallback(() => { academyApi.staff.classroom(id).then(setC).catch((e) => setError(e.message || 'No se pudo cargar')); }, [id]);
  useEffect(() => { load(); }, [load]);
  // Pedidos para entrar con el enlace: aparecen solos, sin recargar la página
  useAccessWatch(c?.can.manageAccess ? id : null, () => load(), 30_000);

  if (error) return <EmptyState title="Aula no disponible" text={error} action={<Button asChild variant="outline"><Link to="/capacitador/aulas">Volver</Link></Button>} />;
  if (!c) return <div className="p-8 text-slate-500 animate-pulse">Cargando aula...</div>;

  const upcoming = c.sessions.filter((s) => s.status !== 'cancelled' && s.status !== 'ended' && new Date(s.endsAt).getTime() > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = c.sessions.filter((s) => !upcoming.includes(s));
  const students = (c.enrollments ?? []).filter((e) => e.status === 'active');
  const waiting = (c.enrollments ?? []).filter((e) => e.status === 'waitlist');
  const requested = (c.enrollments ?? []).filter((e) => e.status === 'requested');

  const cancel = async (s: ClassSession) => {
    if (!confirm(`¿Cancelar la clase "${s.title}"? Los alumnos dejan de verla en su calendario.`)) return;
    try { await academyApi.staff.cancelSession(s.id); toast.success('Clase cancelada'); load(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); }
  };

  return (
    <div className="space-y-5">
      <Link to="/capacitador/aulas" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Mis aulas</Link>

      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1b3a] via-[#122a55] to-[#0a1120] text-white shadow-2xl">
        <div className="grid grid-cols-1 md:grid-cols-[260px_1fr]">
          <div className="h-40 md:h-full"><ClassroomCover src={c.coverImage} name={c.name} /></div>
          <div className="space-y-2 p-6">
            <p className="text-xs font-black uppercase tracking-widest text-amber-300">{MODALITY_LABEL[c.modality]} · Tu rol: {CLASSROOM_ROLE_LABEL[c.myRole] ?? 'Administrador'}</p>
            <h1 className="text-2xl font-black">{c.name}</h1>
            {c.description && <p className="text-sm text-slate-300">{c.description}</p>}
            <p className="text-sm text-slate-300">{students.length}/{c.maxEnrolled} alumnos · hasta {c.maxLive} conectados en vivo{c.scheduleNote ? ` · ${c.scheduleNote}` : ''}</p>
          </div>
        </div>
      </section>

      {c.can.manageAccess && (
        <ShareAccessCard
          code={c.accessCode}
          classroomName={c.name}
          requireApproval={c.requireApproval !== false}
          onRegenerate={async () => { await academyApi.staff.regenerateCode(c.id); load(); }}
        />
      )}
      {c.can.manageAccess && (
        <AccessRequests
          requests={requested}
          full={students.length >= c.maxEnrolled}
          onAction={async (id, action, ignoreCapacity) => {
            await academyApi.staff.enrollmentAction(id, { action, ignoreCapacity });
            toast.success(action === 'admit' ? 'Admitido en el aula' : 'Solicitud rechazada');
            load();
          }}
        />
      )}

      <Tabs defaultValue="clases">
        <TabsList className="rounded-2xl bg-slate-100 p-1 dark:bg-slate-900">
          <TabsTrigger value="clases" className="rounded-xl font-bold">Clases</TabsTrigger>
          <TabsTrigger value="chat" className="rounded-xl font-bold">Chat</TabsTrigger>
          <TabsTrigger value="materiales" className="rounded-xl font-bold">Materiales</TabsTrigger>
          {c.can.viewStudents && <TabsTrigger value="alumnos" className="rounded-xl font-bold">Participantes ({students.length})</TabsTrigger>}
          <TabsTrigger value="equipo" className="rounded-xl font-bold">Equipo</TabsTrigger>
        </TabsList>

        <TabsContent value="clases" className="mt-4 space-y-4">
          <Panel title="Próximas clases" icon={CalendarClock} action={c.can.createSessions ? <Button size="sm" className="rounded-xl bg-amber-500 font-bold text-amber-950 hover:bg-amber-400" onClick={() => { setEditing(null); setSessionOpen(true); }}><Plus className="mr-1 h-4 w-4" />Programar clase</Button> : undefined}>
            {upcoming.length === 0 ? <p className="text-sm text-slate-500">No hay clases programadas.</p> : (
              <div className="space-y-2">
                {upcoming.map((s) => (
                  <SessionRow key={s.id} session={s} showClassroom={false} action={(
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      <LiveJoinButton session={s} asHost={c.can.host} />
                      {c.can.createSessions && s.status === 'scheduled' && <>
                      <button className="text-xs font-bold text-slate-500 hover:text-amber-600" onClick={() => { setEditing(s); setSessionOpen(true); }}>Reprogramar</button>
                      <button className="text-xs font-bold text-rose-500" onClick={() => cancel(s)}>Cancelar</button>
                      </>}
                    </span>
                  )} />
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-slate-500">Podés abrir la sala desde 30 minutos antes. Los alumnos reciben un aviso 30 minutos antes y cuando la abrís.</p>
          </Panel>
          {past.length > 0 && (
            <Panel title="Historial" icon={Radio}>
              <div className="space-y-2">{past.map((s) => <SessionRow key={s.id} session={s} showClassroom={false} action={<span className="text-[11px] text-slate-500">{s._count?.attendances ?? 0} asistentes</span>} />)}</div>
            </Panel>
          )}
        </TabsContent>

        {c.can.viewStudents && (
          <TabsContent value="alumnos" className="mt-4 space-y-4">
            <Panel title="Alumnos inscriptos" icon={Users}>
              {students.length === 0 ? <p className="text-sm text-slate-500">Todavía no hay alumnos.</p> : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {students.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0"><span className="block truncate font-bold">{fullName(e.user)}</span><span className="block truncate text-xs text-slate-500">{e.user.email}</span></span>
                      <span className="shrink-0 text-xs text-slate-500">desde {formatDate(e.joinedAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {waiting.length > 0 && (
              <Panel title="Lista de espera" icon={Users}>
                <ul className="space-y-1 text-sm">{waiting.map((e, i) => <li key={e.id}><b className="text-amber-600">{i + 1}.</b> {fullName(e.user)} <StatusPill label={ENROLLMENT_STATUS.waitlist.label} tone="warn" /></li>)}</ul>
              </Panel>
            )}
          </TabsContent>
        )}

        <TabsContent value="chat" className="mt-4">
          <ClassroomChat classroomId={c.id} myId={user?.id ?? ''} isStaff canModerate={c.can.moderate} />
        </TabsContent>

        <TabsContent value="materiales" className="mt-4">
          <LibraryPanel classroomId={c.id} />
        </TabsContent>

        <TabsContent value="equipo" className="mt-4">
          <Panel title="Equipo del aula" icon={Users}>
            <ul className="space-y-2">
              {c.staff.map((s) => (
                <li key={s.userId} className="flex items-center justify-between rounded-2xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                  <span className="font-bold">{fullName(s.user)}</span>
                  <StatusPill label={CLASSROOM_ROLE_LABEL[s.role] ?? s.role} tone="info" />
                </li>
              ))}
            </ul>
          </Panel>
        </TabsContent>
      </Tabs>

      <SessionFormDialog
        open={sessionOpen}
        onOpenChange={setSessionOpen}
        session={editing}
        onSubmit={async (data) => {
          if (editing) await academyApi.staff.updateSession(editing.id, data);
          else await academyApi.staff.createSession(c.id, data);
          load();
        }}
      />
    </div>
  );
}
