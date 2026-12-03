import { useEffect, useState } from 'react';
import { Loader2, Search, Wallet, Landmark, Check } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ImageUpload } from '@/components/shared/ImageUpload';
import {
  ACCESS_LABEL, ELIGIBILITY_LABEL, MODALITY_LABEL, PERIOD_LABEL, STAFF_TITLE_LABEL, fromLocalInput, fullName, toLocalInput,
  type ClassSession, type Classroom, type Plan, type UserCard,
} from '@/lib/academy';

const errMsg = (e: unknown, fallback = 'No se pudo guardar') => (e instanceof Error && e.message ? e.message : fallback);

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="font-bold">{label}</Label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Choice({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
      <SelectContent>
        {Object.entries(options).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// ─── Aula ────────────────────────────────────────────────────────────────────

export function ClassroomFormDialog({ open, onOpenChange, classroom, maxLiveCap, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; classroom?: Classroom | null; maxLiveCap: number; onSaved: (c: Classroom) => void;
}) {
  const editing = !!classroom;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- formulario con campos heterogéneos
  const [f, setF] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF({
      name: classroom?.name ?? '',
      description: classroom?.description ?? '',
      category: classroom?.category ?? 'General',
      objectives: (classroom?.objectives ?? []).join('\n'),
      coverImage: classroom?.coverImage ?? null,
      maxEnrolled: String(classroom?.maxEnrolled ?? 50),
      maxLive: String(classroom?.maxLive ?? maxLiveCap),
      modality: classroom?.modality ?? 'live',
      access: classroom?.access ?? 'membership',
      eligibility: classroom?.eligibility ?? 'ingenio',
      price: classroom?.price ? Number(classroom.price).toLocaleString('es-PY') : '',
      period: classroom?.period ?? 'once',
      startsAt: classroom?.startsAt ? classroom.startsAt.slice(0, 10) : '',
      endsAt: classroom?.endsAt ? classroom.endsAt.slice(0, 10) : '',
      scheduleNote: classroom?.scheduleNote ?? '',
      waitlistEnabled: classroom?.waitlistEnabled ?? true,
      requireApproval: classroom?.requireApproval ?? true,
      status: classroom?.status ?? 'draft',
    });
  }, [open, classroom, maxLiveCap]);

  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...f,
        objectives: String(f.objectives ?? '').split('\n').map((s: string) => s.trim()).filter(Boolean),
        maxEnrolled: parseInt(f.maxEnrolled, 10),
        maxLive: parseInt(f.maxLive, 10),
        price: f.access === 'purchase' ? Number(String(f.price).replace(/\D/g, '')) || 0 : 0,
        startsAt: f.startsAt ? `${f.startsAt}T12:00:00.000Z` : null,
        endsAt: f.endsAt ? `${f.endsAt}T12:00:00.000Z` : null,
      };
      const saved = editing ? await academyApi.admin.updateClassroom(classroom!.id, payload) : await academyApi.admin.createClassroom(payload);
      toast.success(editing ? 'Aula actualizada' : 'Aula creada');
      onOpenChange(false);
      onSaved(saved);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">{editing ? 'Editar aula' : 'Nueva aula virtual'}</DialogTitle>
          <DialogDescription>Identidad, cupos, acceso y precio del aula.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
            <div className="space-y-4">
              <Field label="Nombre" htmlFor="cl-name">
                <Input id="cl-name" className="h-11 rounded-xl" value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} maxLength={120} required />
              </Field>
              <Field label="Categoría" htmlFor="cl-cat">
                <Input id="cl-cat" className="h-11 rounded-xl" value={f.category ?? ''} onChange={(e) => set('category', e.target.value)} placeholder="Ej: Inversiones" maxLength={60} />
              </Field>
            </div>
            <Field label="Portada">
              <ImageUpload value={f.coverImage} onChange={(v) => set('coverImage', v)} shape="rect" maxWidth={1200} maxHeight={675} label="Subir portada" />
            </Field>
          </div>
          <Field label="Descripción" htmlFor="cl-desc">
            <Textarea id="cl-desc" className="rounded-xl" rows={3} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} maxLength={4000} />
          </Field>
          <Field label="Objetivos (uno por línea)" htmlFor="cl-obj">
            <Textarea id="cl-obj" className="rounded-xl" rows={3} value={f.objectives ?? ''} onChange={(e) => set('objectives', e.target.value)} />
          </Field>

          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <p className="mb-3 text-xs font-black uppercase tracking-widest text-amber-600">Capacidad</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Cupo de inscriptos" htmlFor="cl-max" hint="Alumnos que pueden matricularse.">
                <Input id="cl-max" type="number" min={1} max={10000} className="h-11 rounded-xl" value={f.maxEnrolled ?? ''} onChange={(e) => set('maxEnrolled', e.target.value)} />
              </Field>
              <Field label="Conectados a la vez en vivo" htmlFor="cl-live" hint={`Máximo ${maxLiveCap} (se cambia en Configuración).`}>
                <Input id="cl-live" type="number" min={2} max={maxLiveCap} className="h-11 rounded-xl" value={f.maxLive ?? ''} onChange={(e) => set('maxLive', e.target.value)} />
              </Field>
            </div>
            <label className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span>Lista de espera cuando se llena</span>
              <Switch checked={!!f.waitlistEnabled} onCheckedChange={(v) => set('waitlistEnabled', v)} />
            </label>
            <label className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span>Aprobar a quien entra con el enlace o código <span className="block text-xs text-slate-500">Como en Meet: el admin o el docente lo admite. Apagado = entra directo.</span></span>
              <Switch checked={!!f.requireApproval} onCheckedChange={(v) => set('requireApproval', v)} />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Modalidad" htmlFor="cl-mod"><Choice id="cl-mod" value={f.modality ?? 'live'} onChange={(v) => set('modality', v)} options={MODALITY_LABEL} /></Field>
            <Field label="Acceso" htmlFor="cl-acc"><Choice id="cl-acc" value={f.access ?? 'membership'} onChange={(v) => set('access', v)} options={ACCESS_LABEL} /></Field>
            <Field label="Quién puede entrar" htmlFor="cl-eli"><Choice id="cl-eli" value={f.eligibility ?? 'ingenio'} onChange={(v) => set('eligibility', v)} options={ELIGIBILITY_LABEL} /></Field>
          </div>

          {f.access === 'purchase' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Precio (Gs.)" htmlFor="cl-price">
                <Input id="cl-price" inputMode="numeric" className="h-11 rounded-xl" value={f.price ?? ''} onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); set('price', d ? Number(d).toLocaleString('es-PY') : ''); }} />
              </Field>
              <Field label="Período" htmlFor="cl-period"><Choice id="cl-period" value={f.period ?? 'once'} onChange={(v) => set('period', v)} options={PERIOD_LABEL} /></Field>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Inicio" htmlFor="cl-start"><Input id="cl-start" type="date" className="h-11 rounded-xl" value={f.startsAt ?? ''} onChange={(e) => set('startsAt', e.target.value)} /></Field>
            <Field label="Fin" htmlFor="cl-end"><Input id="cl-end" type="date" className="h-11 rounded-xl" value={f.endsAt ?? ''} onChange={(e) => set('endsAt', e.target.value)} /></Field>
            <Field label="Estado" htmlFor="cl-status">
              <Choice id="cl-status" value={f.status ?? 'draft'} onChange={(v) => set('status', v)} options={{ draft: 'Borrador', published: 'Publicada', paused: 'Pausada', closed: 'Cerrada' }} />
            </Field>
          </div>
          <Field label="Horario (texto libre)" htmlFor="cl-sched" hint="Ej: Martes y jueves 19:00 a 20:30">
            <Input id="cl-sched" className="h-11 rounded-xl" value={f.scheduleNote ?? ''} onChange={(e) => set('scheduleNote', e.target.value)} maxLength={300} />
          </Field>

          <Button type="submit" disabled={saving} className="h-12 w-full rounded-xl bg-amber-500 text-base font-black text-amber-950 hover:bg-amber-400">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {editing ? 'Guardar cambios' : 'Crear aula'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Clase (sesión) ──────────────────────────────────────────────────────────

export function SessionFormDialog({ open, onOpenChange, session, onSubmit, hosts }: {
  open: boolean; onOpenChange: (o: boolean) => void; session?: ClassSession | null;
  onSubmit: (data: Record<string, unknown>) => Promise<unknown>; hosts?: UserCard[];
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [start, setStart] = useState('');
  const [minutes, setMinutes] = useState('90');
  const [hostId, setHostId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(session?.title ?? '');
    setDescription(session?.description ?? '');
    const s = session ? new Date(session.startsAt) : new Date(Date.now() + 24 * 60 * 60 * 1000);
    if (!session) s.setMinutes(0, 0, 0);
    setStart(toLocalInput(s));
    setMinutes(session ? String(Math.round((new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60000)) : '90');
    setHostId(session?.hostId ?? hosts?.[0]?.id ?? '');
  }, [open, session, hosts]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const startsAt = fromLocalInput(start);
    const endsAt = new Date(new Date(startsAt).getTime() + (parseInt(minutes, 10) || 60) * 60000).toISOString();
    setSaving(true);
    try {
      await onSubmit({ title, description, startsAt, endsAt, ...(hosts ? { hostId: hostId || null } : {}) });
      toast.success(session ? 'Clase actualizada' : 'Clase programada');
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">{session ? 'Reprogramar clase' : 'Programar clase'}</DialogTitle>
          <DialogDescription>Hora de Paraguay. Los alumnos reciben un aviso antes de empezar.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <Field label="Título" htmlFor="se-title"><Input id="se-title" className="h-11 rounded-xl" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required /></Field>
          <Field label="Descripción" htmlFor="se-desc"><Textarea id="se-desc" className="rounded-xl" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} /></Field>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <Field label="Fecha y hora" htmlFor="se-start"><Input id="se-start" type="datetime-local" className="h-11 rounded-xl" value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
            <Field label="Minutos" htmlFor="se-min"><Input id="se-min" type="number" min={15} max={720} className="h-11 rounded-xl" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
          </div>
          {hosts && hosts.length > 0 && (
            <Field label="Docente a cargo" htmlFor="se-host">
              <Choice id="se-host" value={hostId} onChange={setHostId} options={Object.fromEntries(hosts.map((h) => [h.id, fullName(h)]))} />
            </Field>
          )}
          <Button type="submit" disabled={saving} className="h-12 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {session ? 'Guardar' : 'Programar'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Capacitador ─────────────────────────────────────────────────────────────

interface Meta { permissions: { key: string; label: string }[]; titles: { key: string; label: string; permissions: string[] }[] }
interface StaffRow { id: string; userId: string; title: string; permissions: string[]; startsAt: string; expiresAt?: string | null; specialty?: string | null; notes?: string | null; user: UserCard }

export function StaffFormDialog({ open, onOpenChange, staff, meta, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; staff?: StaffRow | null; meta: Meta | null; onSaved: () => void;
}) {
  const editing = !!staff;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<(UserCard & { roles: string[]; academyStaff?: { id: string } | null })[]>([]);
  const [user, setUser] = useState<UserCard | null>(null);
  const [title, setTitle] = useState('teacher');
  const [perms, setPerms] = useState<string[]>([]);
  const [expiresAt, setExpiresAt] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    setUser(staff?.user ?? null);
    setTitle(staff?.title ?? 'teacher');
    setPerms(staff?.permissions ?? meta?.titles.find((t) => t.key === 'teacher')?.permissions ?? []);
    setExpiresAt(staff?.expiresAt ? staff.expiresAt.slice(0, 10) : '');
    setSpecialty(staff?.specialty ?? '');
    setNotes(staff?.notes ?? '');
  }, [open, staff, meta]);

  useEffect(() => {
    if (editing || query.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => academyApi.admin.searchUsers(query.trim()).then(setResults).catch(() => setResults([])), 300);
    return () => clearTimeout(t);
  }, [query, editing]);

  const pickTitle = (t: string) => {
    setTitle(t);
    setPerms(meta?.titles.find((x) => x.key === t)?.permissions ?? []);
  };

  const save = async () => {
    if (!user) { toast.error('Elegí una cuenta OSCORP'); return; }
    setSaving(true);
    try {
      const payload = { title, permissions: perms, expiresAt: expiresAt ? `${expiresAt}T23:59:59.000-03:00` : null, specialty, notes };
      if (editing) await academyApi.admin.updateStaff(staff!.id, payload);
      else await academyApi.admin.createStaff({ ...payload, userId: user.id });
      toast.success(editing ? 'Capacitador actualizado' : `${fullName(user)} ya es capacitador`);
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">{editing ? 'Editar capacitador' : 'Habilitar capacitador'}</DialogTitle>
          <DialogDescription>Entra con su misma cuenta OSCORP, en la web o en la app, y ve el panel de capacitador.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {!editing && !user && (
            <Field label="Buscar cuenta OSCORP" htmlFor="st-q">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input id="st-q" className="h-11 rounded-xl pl-9" placeholder="Nombre o email" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
              </div>
              <div className="space-y-1.5">
                {results.map((u) => (
                  <button key={u.id} type="button" onClick={() => setUser(u)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-left hover:border-amber-400 dark:border-slate-800">
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{fullName(u)}</span>
                      <span className="block truncate text-xs text-slate-500">{u.email}</span>
                    </span>
                    {u.academyStaff && <span className="text-[11px] font-bold text-amber-600">Ya es capacitador</span>}
                  </button>
                ))}
              </div>
            </Field>
          )}
          {user && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="min-w-0">
                <p className="truncate font-black">{fullName(user)}</p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
              {!editing && <Button variant="ghost" size="sm" onClick={() => setUser(null)}>Cambiar</Button>}
            </div>
          )}

          <Field label="Título">
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(STAFF_TITLE_LABEL).map(([k, label]) => (
                <button key={k} type="button" onClick={() => pickTitle(k)} className={cn('rounded-xl border p-3 text-left text-sm font-bold transition', title === k ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300' : 'border-slate-200 dark:border-slate-700')}>
                  {label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Permisos" hint="El título carga permisos sugeridos; podés ajustarlos uno por uno.">
            <div className="space-y-1.5">
              {meta?.permissions.map((p) => (
                <label key={p.key} className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <span>{p.label}</span>
                  <Switch checked={perms.includes(p.key)} onCheckedChange={(v) => setPerms((cur) => (v ? [...cur, p.key] : cur.filter((x) => x !== p.key)))} />
                </label>
              ))}
            </div>
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Membresía vigente hasta" htmlFor="st-exp" hint="Vacío = sin vencimiento.">
              <Input id="st-exp" type="date" className="h-11 rounded-xl" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </Field>
            <Field label="Especialidad" htmlFor="st-spec">
              <Input id="st-spec" className="h-11 rounded-xl" value={specialty} onChange={(e) => setSpecialty(e.target.value)} maxLength={120} placeholder="Ej: Inversiones" />
            </Field>
          </div>
          <Field label="Notas internas" htmlFor="st-notes">
            <Textarea id="st-notes" className="rounded-xl" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
          </Field>

          <Button onClick={save} disabled={saving || !user} className="h-12 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {editing ? 'Guardar cambios' : 'Habilitar capacitador'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Plan ────────────────────────────────────────────────────────────────────

export function PlanFormDialog({ open, onOpenChange, plan, classrooms, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; plan?: Plan | null; classrooms: Classroom[]; onSaved: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- formulario con campos heterogéneos
  const [f, setF] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF({
      name: plan?.name ?? '',
      description: plan?.description ?? '',
      benefits: (plan?.benefits ?? []).join('\n'),
      price: plan ? Number(plan.price).toLocaleString('es-PY') : '',
      period: plan?.period ?? 'monthly',
      includesAllClassrooms: plan?.includesAllClassrooms ?? true,
      classroomIds: plan?.classroomIds ?? [],
      eligibility: plan?.eligibility ?? 'ingenio',
      isActive: plan?.isActive ?? true,
    });
  }, [open, plan]);
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...f, price: Number(String(f.price).replace(/\D/g, '')) || 0, benefits: String(f.benefits).split('\n').map((s: string) => s.trim()).filter(Boolean) };
      if (plan) await academyApi.admin.updatePlan(plan.id, payload);
      else await academyApi.admin.createPlan(payload);
      toast.success(plan ? 'Plan actualizado' : 'Plan creado');
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">{plan ? 'Editar plan' : 'Nuevo plan de membresía'}</DialogTitle>
          <DialogDescription>Los alumnos lo contratan con su billetera o por transferencia.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <Field label="Nombre" htmlFor="pl-name"><Input id="pl-name" className="h-11 rounded-xl" value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} required maxLength={80} placeholder="Ej: Profesional" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Precio (Gs.)" htmlFor="pl-price"><Input id="pl-price" inputMode="numeric" className="h-11 rounded-xl" value={f.price ?? ''} onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); set('price', d ? Number(d).toLocaleString('es-PY') : ''); }} required /></Field>
            <Field label="Período" htmlFor="pl-period"><Choice id="pl-period" value={f.period ?? 'monthly'} onChange={(v) => set('period', v)} options={{ monthly: 'Mensual', quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual' }} /></Field>
          </div>
          <Field label="Beneficios (uno por línea)" htmlFor="pl-ben"><Textarea id="pl-ben" className="rounded-xl" rows={4} value={f.benefits ?? ''} onChange={(e) => set('benefits', e.target.value)} /></Field>
          <Field label="Quién puede contratarlo" htmlFor="pl-eli"><Choice id="pl-eli" value={f.eligibility ?? 'ingenio'} onChange={(v) => set('eligibility', v)} options={ELIGIBILITY_LABEL} /></Field>
          <label className="flex items-center justify-between gap-3 text-sm font-bold">
            <span>Incluye todas las aulas por membresía</span>
            <Switch checked={!!f.includesAllClassrooms} onCheckedChange={(v) => set('includesAllClassrooms', v)} />
          </label>
          {!f.includesAllClassrooms && (
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-100 p-2 dark:border-slate-800">
              {classrooms.length === 0 && <p className="p-2 text-xs text-slate-500">Todavía no hay aulas.</p>}
              {classrooms.map((c) => {
                const on = (f.classroomIds ?? []).includes(c.id);
                return (
                  <button key={c.id} type="button" onClick={() => set('classroomIds', on ? f.classroomIds.filter((x: string) => x !== c.id) : [...(f.classroomIds ?? []), c.id])} className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm', on ? 'bg-amber-50 font-bold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300' : 'hover:bg-slate-50 dark:hover:bg-slate-800')}>
                    {c.name} {on && <Check className="h-4 w-4" />}
                  </button>
                );
              })}
            </div>
          )}
          <label className="flex items-center justify-between gap-3 text-sm font-bold">
            <span>Disponible para contratar</span>
            <Switch checked={!!f.isActive} onCheckedChange={(v) => set('isActive', v)} />
          </label>
          <Button type="submit" disabled={saving} className="h-12 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {plan ? 'Guardar' : 'Crear plan'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Pago (alumno) ───────────────────────────────────────────────────────────

export function PayDialog({ open, onOpenChange, title, amount, periodLabel, onPay }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; amount: number; periodLabel?: string;
  onPay: (method: 'WALLET' | 'BANK_TRANSFER', receipt?: string) => Promise<unknown>;
}) {
  const [method, setMethod] = useState<'WALLET' | 'BANK_TRANSFER'>('WALLET');
  const [receipt, setReceipt] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  useEffect(() => { if (open) { setMethod('WALLET'); setReceipt(null); } }, [open]);

  const pay = async () => {
    if (method === 'BANK_TRANSFER' && !receipt) { toast.error('Subí el comprobante de la transferencia'); return; }
    setPaying(true);
    try {
      await onPay(method, receipt ?? undefined);
      onOpenChange(false);
    } catch (err) {
      toast.error(errMsg(err, 'No se pudo completar el pago'));
    } finally {
      setPaying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">{title}</DialogTitle>
          <DialogDescription>
            <span className="text-lg font-black text-slate-900 tnum dark:text-white">{formatCurrency(amount)}</span>
            {periodLabel ? <span className="text-slate-500"> {periodLabel}</span> : null}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {([['WALLET', 'Billetera OSCORP', Wallet, 'Se activa al instante'], ['BANK_TRANSFER', 'Transferencia', Landmark, 'Se activa al aprobarse']] as const).map(([k, label, Icon, hint]) => (
              <button key={k} type="button" onClick={() => setMethod(k)} className={cn('rounded-2xl border p-3 text-left transition', method === k ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10' : 'border-slate-200 dark:border-slate-700')}>
                <Icon className="mb-1 h-5 w-5 text-amber-600" />
                <span className="block text-sm font-black">{label}</span>
                <span className="block text-[11px] text-slate-500">{hint}</span>
              </button>
            ))}
          </div>
          {method === 'BANK_TRANSFER' && (
            <div className="space-y-3 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
              <div className="grid grid-cols-2 gap-2">
                <div><p className="text-[10px] font-black uppercase text-slate-400">Titular</p><p className="font-bold">OSCORP E.A.S.</p></div>
                <div><p className="text-[10px] font-black uppercase text-slate-400">RUC</p><p className="font-bold">80128841-0</p></div>
                <div><p className="text-[10px] font-black uppercase text-slate-400">Banco</p><p className="font-bold">ueno bank S.A.</p></div>
                <div><p className="text-[10px] font-black uppercase text-slate-400">Cuenta</p><p className="font-bold">6192654055</p></div>
              </div>
              <ImageUpload value={receipt} onChange={setReceipt} label="Subir comprobante" shape="rect" maxWidth={900} maxHeight={1200} />
            </div>
          )}
          <Button onClick={pay} disabled={paying} className="h-12 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
            {paying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {method === 'WALLET' ? 'Pagar con billetera' : 'Enviar comprobante'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
