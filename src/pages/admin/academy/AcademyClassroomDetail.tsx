import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Trash2, UserPlus, Users, Radio, CalendarClock, Check, X, Receipt, Search, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import {
  ACCESS_LABEL, CLASSROOM_ROLE_LABEL, CLASSROOM_STATUS, ELIGIBILITY_LABEL, MODALITY_LABEL, PERIOD_SHORT,
  formatDate, fullName, type ClassSession, type Classroom, type UserCard,
} from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { ClassroomCover, EmptyState, LiveJoinButton, Panel, SessionRow, StatusPill } from '@/components/academy/AcademyUI';
import { ClassroomFormDialog, SessionFormDialog } from '@/components/academy/AcademyDialogs';
import { ClassroomChat } from '@/components/academy/ClassroomChat';
import { LibraryPanel } from '@/components/academy/LibraryPanel';
import { AccessRequests, ShareAccessCard } from '@/components/academy/ShareAccess';
import { useAuthStore } from '@/stores';
import { useAccessWatch } from '@/hooks/useAccessRequests';

interface Enrollment { id: string; userId: string; status: string; source: string; amount: number; joinedAt: string; expiresAt?: string | null; receipts?: { url: string; date: string }[] | null; user: UserCard }
interface StaffLink { id: string; userId: string; role: string; user: UserCard }
type Detail = Classroom & { staff: StaffLink[]; enrollments: Enrollment[]; sessions: ClassSession[] };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

export default function AcademyClassroomDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [c, setC] = useState<Detail | null>(null);
  const [maxLive, setMaxLive] = useState(10);
  const [editOpen, setEditOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<ClassSession | null>(null);
  const [staffOpen, setStaffOpen] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);

  const load = useCallback(() => {
    academyApi.admin.classroom(id).then(setC).catch((e) => { toast.error(errMsg(e)); navigate('/admin/academia/aulas'); });
  }, [id, navigate]);
  useEffect(() => {
    load();
    academyApi.admin.settings().then((s) => setMaxLive(s.maxLive)).catch(() => {});
  }, [load]);
  // Pedidos para entrar con el enlace: aparecen solos, sin recargar la página
  useAccessWatch(id, () => load(), 30_000);

  if (!c) return <div className="p-8 text-slate-500 animate-pulse">Cargando aula...</div>;

  const st = CLASSROOM_STATUS[c.status] ?? CLASSROOM_STATUS.draft;
  const active = c.enrollments.filter((e) => e.status === 'active');
  const pending = c.enrollments.filter((e) => e.status === 'pending_approval');
  const waitlist = c.enrollments.filter((e) => e.status === 'waitlist');
  const requested = c.enrollments.filter((e) => e.status === 'requested');
  const hosts = c.staff.map((s) => s.user);

  const setStatus = async (status: string) => {
    try { await academyApi.admin.updateClassroom(c.id, { status }); toast.success('Estado actualizado'); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const enrollmentAction = async (e: Enrollment, action: string) => {
    try { await academyApi.admin.enrollmentAction(e.id, { action }); toast.success('Listo'); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  const removeStaff = async (userId: string) => {
    try { await academyApi.admin.unassignStaff(c.id, userId); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const cancelSession = async (s: ClassSession) => {
    if (!confirm(`¿Cancelar la clase "${s.title}"?`)) return;
    try { await academyApi.admin.cancelSession(s.id); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async () => {
    if (!confirm('¿Eliminar el aula? Solo se puede si no tiene alumnos ni clases.')) return;
    try { await academyApi.admin.deleteClassroom(c.id); toast.success('Aula eliminada'); navigate('/admin/academia/aulas'); } catch (e) { toast.error(errMsg(e)); }
  };

  const upcoming = c.sessions.filter((s) => s.status !== 'cancelled' && s.status !== 'ended' && new Date(s.endsAt) > new Date()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = c.sessions.filter((s) => !upcoming.includes(s));

  return (
    <div className="space-y-5">
      <Link to="/admin/academia/aulas" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Aulas</Link>
      <AcademyAdminNav />

      <section className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr]">
          <div className="h-44 md:h-full"><ClassroomCover src={c.coverImage} name={c.name} /></div>
          <div className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill label={st.label} tone={st.tone} />
              {c.isFull && <StatusPill label="Completa" tone="bad" />}
              <span className="text-xs font-bold uppercase tracking-widest text-amber-600">{c.category} · {MODALITY_LABEL[c.modality]}</span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">{c.name}</h1>
            {c.description && <p className="text-sm text-slate-600 dark:text-slate-300">{c.description}</p>}
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Info label="Inscriptos" value={`${c.seats}/${c.maxEnrolled}`} />
              <Info label="En vivo a la vez" value={String(c.maxLive)} />
              <Info label="Acceso" value={ACCESS_LABEL[c.access] + (c.access === 'purchase' && c.price ? ` · ${formatCurrency(c.price)}${PERIOD_SHORT[c.period]}` : '')} />
              <Info label="Quién puede entrar" value={ELIGIBILITY_LABEL[c.eligibility]} />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setEditOpen(true)}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
              {c.status !== 'published' && <Button size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700" onClick={() => setStatus('published')}>Publicar</Button>}
              {c.status === 'published' && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setStatus('paused')}>Pausar</Button>}
              {c.status !== 'closed' && <Button size="sm" variant="outline" className="rounded-xl text-rose-600" onClick={() => setStatus('closed')}>Cerrar</Button>}
              {c.seats === 0 && c.sessions.length === 0 && <Button size="sm" variant="ghost" className="rounded-xl text-rose-600" onClick={remove}><Trash2 className="mr-1 h-4 w-4" />Eliminar</Button>}
            </div>
          </div>
        </div>
      </section>

      <ShareAccessCard
        code={c.accessCode}
        classroomName={c.name}
        requireApproval={c.requireApproval !== false}
        onRegenerate={async () => { await academyApi.admin.regenerateCode(c.id); load(); }}
      />

      <Tabs defaultValue={pending.length || requested.length ? 'alumnos' : 'clases'}>
        <TabsList className="rounded-2xl bg-slate-100 p-1 dark:bg-slate-900">
          <TabsTrigger value="clases" className="rounded-xl font-bold">Clases ({upcoming.length})</TabsTrigger>
          <TabsTrigger value="alumnos" className="rounded-xl font-bold">Alumnos ({active.length}){pending.length + requested.length ? ` · ${pending.length + requested.length} por aprobar` : ''}</TabsTrigger>
          <TabsTrigger value="staff" className="rounded-xl font-bold">Capacitadores ({c.staff.length})</TabsTrigger>
          <TabsTrigger value="chat" className="rounded-xl font-bold">Chat</TabsTrigger>
          <TabsTrigger value="materiales" className="rounded-xl font-bold">Materiales</TabsTrigger>
        </TabsList>

        <TabsContent value="clases" className="mt-4 space-y-4">
          <Panel title="Próximas clases" icon={CalendarClock} action={<Button size="sm" className="rounded-xl bg-amber-500 font-bold text-amber-950 hover:bg-amber-400" onClick={() => { setEditingSession(null); setSessionOpen(true); }}><Plus className="mr-1 h-4 w-4" />Programar</Button>}>
            {upcoming.length === 0 ? <p className="text-sm text-slate-500">No hay clases programadas.</p> : (
              <div className="space-y-2">
                {upcoming.map((s) => (
                  <SessionRow key={s.id} session={s} showClassroom={false} action={(
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      <LiveJoinButton session={s} asHost />
                      {s.status === 'scheduled' && <>
                      <button className="text-xs font-bold text-slate-500 hover:text-amber-600" onClick={() => { setEditingSession(s); setSessionOpen(true); }}>Editar</button>
                      <button className="text-xs font-bold text-rose-500" onClick={() => cancelSession(s)}>Cancelar</button>
                      </>}
                    </span>
                  )} />
                ))}
              </div>
            )}
          </Panel>
          {past.length > 0 && (
            <Panel title="Historial" icon={Radio}>
              <div className="space-y-2">{past.map((s) => <SessionRow key={s.id} session={s} showClassroom={false} action={<span className="text-[11px] text-slate-500">{s._count?.attendances ?? 0} asistentes</span>} />)}</div>
            </Panel>
          )}
        </TabsContent>

        <TabsContent value="alumnos" className="mt-4 space-y-4">
          <AccessRequests
            requests={requested}
            full={!!c.isFull}
            onAction={async (id, action, ignoreCapacity) => {
              await academyApi.admin.enrollmentAction(id, { action, ignoreCapacity });
              toast.success(action === 'admit' ? 'Admitido en el aula' : 'Solicitud rechazada');
              load();
            }}
          />
          {pending.length > 0 && (
            <Panel title="Pagos por aprobar" icon={Receipt}>
              <ul className="space-y-2">
                {pending.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 p-3 dark:bg-amber-500/10">
                    <span className="min-w-0"><span className="block font-bold">{fullName(e.user)}</span><span className="text-xs text-slate-500">{formatCurrency(e.amount)} · {formatDate(e.joinedAt)}</span></span>
                    <span className="flex gap-2">
                      {e.receipts?.[0] && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setReceipt(e.receipts![0].url)}>Comprobante</Button>}
                      <Button size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700" onClick={() => enrollmentAction(e, 'approve')}><Check className="mr-1 h-4 w-4" />Aprobar</Button>
                      <Button size="sm" variant="outline" className="rounded-xl text-rose-600" onClick={() => enrollmentAction(e, 'reject')}><X className="h-4 w-4" /></Button>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title={`Inscriptos (${active.length}/${c.maxEnrolled})`} icon={Users} action={<Button size="sm" variant="outline" className="rounded-xl" onClick={() => setEnrollOpen(true)}><UserPlus className="mr-1 h-4 w-4" />Inscribir</Button>}>
            {active.length === 0 ? <p className="text-sm text-slate-500">Todavía no hay alumnos inscriptos.</p> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {active.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0"><span className="block truncate font-bold">{fullName(e.user)}</span><span className="block truncate text-xs text-slate-500">{e.user.email} · desde {formatDate(e.joinedAt)}{e.expiresAt ? ` · vence ${formatDate(e.expiresAt)}` : ''}</span></span>
                    <span className="flex shrink-0 items-center gap-2">
                      <StatusPill label={e.source === 'membership' ? 'Membresía' : e.source === 'purchase' ? 'Compra' : e.source === 'admin' ? 'Admin' : 'Libre'} tone="muted" />
                      <button className="text-xs font-bold text-rose-500" onClick={() => confirm(`¿Quitar a ${fullName(e.user)} del aula?`) && enrollmentAction(e, 'remove')}>Quitar</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {waitlist.length > 0 && (
            <Panel title={`Lista de espera (${waitlist.length})`} icon={Users}>
              <ul className="space-y-2">
                {waitlist.map((e, i) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate"><span className="mr-2 font-black text-amber-600">{i + 1}.</span>{fullName(e.user)}</span>
                    <Button size="sm" variant="outline" className="rounded-xl" onClick={async () => {
                      try { await academyApi.admin.enrollmentAction(e.id, { action: 'activate', ignoreCapacity: true }); load(); } catch (err) { toast.error(errMsg(err)); }
                    }}>Dar lugar (excede cupo)</Button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </TabsContent>

        <TabsContent value="chat" className="mt-4">
          <ClassroomChat classroomId={c.id} myId={user?.id ?? ''} isStaff canModerate />
        </TabsContent>

        <TabsContent value="materiales" className="mt-4">
          <LibraryPanel classroomId={c.id} />
        </TabsContent>

        <TabsContent value="staff" className="mt-4">
          <Panel title="Capacitadores del aula" icon={Users} action={<Button size="sm" className="rounded-xl bg-amber-500 font-bold text-amber-950 hover:bg-amber-400" onClick={() => setStaffOpen(true)}><Plus className="mr-1 h-4 w-4" />Asignar</Button>}>
            {c.staff.length === 0 ? <EmptyState title="Sin capacitadores" text="Asigná al menos un docente para que pueda programar y dar las clases." /> : (
              <ul className="space-y-2">
                {c.staff.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="min-w-0"><span className="block truncate font-bold">{fullName(s.user)}</span><span className="block truncate text-xs text-slate-500">{CLASSROOM_ROLE_LABEL[s.role] ?? s.role} · {s.user.email}</span></span>
                    <button className="text-xs font-bold text-rose-500" onClick={() => removeStaff(s.userId)}>Quitar</button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </TabsContent>
      </Tabs>

      <ClassroomFormDialog open={editOpen} onOpenChange={setEditOpen} classroom={c} maxLiveCap={maxLive} onSaved={load} />
      <SessionFormDialog
        open={sessionOpen}
        onOpenChange={setSessionOpen}
        session={editingSession}
        hosts={hosts}
        onSubmit={async (data) => {
          if (editingSession) await academyApi.admin.updateSession(editingSession.id, data);
          else await academyApi.admin.createSession(c.id, data);
          load();
        }}
      />
      <AssignStaffDialog open={staffOpen} onOpenChange={setStaffOpen} classroomId={c.id} onSaved={load} />
      <EnrollDialog open={enrollOpen} onOpenChange={setEnrollOpen} classroomId={c.id} full={!!c.isFull} onSaved={load} />
      <Dialog open={!!receipt} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent className="max-w-2xl p-2">{receipt && <img src={receipt} alt="Comprobante" className="w-full rounded-xl" />}</DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p>
      <p className="truncate font-bold">{value}</p>
    </div>
  );
}

function AssignStaffDialog({ open, onOpenChange, classroomId, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; classroomId: string; onSaved: () => void }) {
  const [staff, setStaff] = useState<{ userId: string; title: string; status: string; user: UserCard }[]>([]);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState('teacher');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    academyApi.admin.staff().then((rows) => setStaff(rows.filter((r: { status: string }) => r.status === 'active'))).catch(() => setStaff([]));
    setUserId('');
    setRole('teacher');
  }, [open]);
  const save = async () => {
    setSaving(true);
    try { await academyApi.admin.assignStaff(classroomId, { userId, role }); toast.success('Capacitador asignado'); onOpenChange(false); onSaved(); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-black">Asignar capacitador</DialogTitle>
          <DialogDescription>Solo administra las aulas que tiene asignadas.</DialogDescription>
        </DialogHeader>
        {staff.length === 0 ? (
          <p className="text-sm text-slate-500">No hay capacitadores activos. <Link to="/admin/academia/capacitadores" className="font-bold text-amber-600">Habilitá uno</Link>.</p>
        ) : (
          <div className="space-y-4">
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Elegir capacitador" /></SelectTrigger>
              <SelectContent>{staff.map((s) => <SelectItem key={s.userId} value={s.userId}>{fullName(s.user)}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(CLASSROOM_ROLE_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
            <Button onClick={save} disabled={!userId || saving} className="h-11 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Asignar
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EnrollDialog({ open, onOpenChange, classroomId, full, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; classroomId: string; full: boolean; onSaved: () => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<UserCard[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setQ(''); setResults([]); } }, [open]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => academyApi.admin.searchUsers(q.trim()).then(setResults).catch(() => setResults([])), 300);
    return () => clearTimeout(t);
  }, [q]);
  const enroll = async (u: UserCard, ignoreCapacity = false) => {
    setBusy(true);
    try {
      const r = await academyApi.admin.enroll(classroomId, { userId: u.id, ignoreCapacity });
      toast.success(r.status === 'waitlist' ? `${fullName(u)} quedó en lista de espera` : `${fullName(u)} inscripto`);
      onOpenChange(false);
      onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-black">Inscribir alumno</DialogTitle>
          <DialogDescription>{full ? 'El aula está completa: queda en lista de espera, salvo que excedas el cupo.' : 'Acceso inmediato, sin pago.'}</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input className="h-11 rounded-xl pl-9" placeholder="Nombre o email" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        <ul className="space-y-1.5">
          {results.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5 dark:border-slate-800">
              <span className="min-w-0"><span className="block truncate text-sm font-bold">{fullName(u)}</span><span className="block truncate text-xs text-slate-500">{u.email}</span></span>
              <span className="flex shrink-0 gap-1">
                <Button size="sm" disabled={busy} className="rounded-lg bg-amber-500 font-bold text-amber-950 hover:bg-amber-400" onClick={() => enroll(u)}>Inscribir</Button>
                {full && <Button size="sm" variant="outline" disabled={busy} className="rounded-lg" onClick={() => enroll(u, true)}>Exceder</Button>}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
