import { useCallback, useEffect, useState } from 'react';
import { Plus, UserCog, Pencil, PauseCircle, PlayCircle, Trash2, School } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { STAFF_STATE, STAFF_TITLE_LABEL, formatDate, fullName, type UserCard } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { EmptyState, StatusPill } from '@/components/academy/AcademyUI';
import { StaffFormDialog } from '@/components/academy/AcademyDialogs';

interface StaffRow {
  id: string; userId: string; title: string; permissions: string[]; status: string; state: string; startsAt: string; expiresAt?: string | null;
  specialty?: string | null; notes?: string | null;
  user: UserCard & { classroomStaff: { classroomId: string; role: string; classroom: { name: string } }[] };
}
interface Meta { permissions: { key: string; label: string }[]; titles: { key: string; label: string; permissions: string[] }[] }

export default function AcademyStaffPage() {
  const [rows, setRows] = useState<StaffRow[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRow | null>(null);

  const load = useCallback(() => { academyApi.admin.staff().then(setRows).catch(() => setRows([])); }, []);
  useEffect(() => { load(); academyApi.admin.meta().then(setMeta).catch(() => {}); }, [load]);

  const permLabel = (key: string) => meta?.permissions.find((p) => p.key === key)?.label ?? key;

  const toggle = async (s: StaffRow) => {
    try {
      await academyApi.admin.updateStaff(s.id, { status: s.status === 'active' ? 'suspended' : 'active' });
      toast.success(s.status === 'active' ? 'Capacitador suspendido' : 'Capacitador reactivado');
      load();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); }
  };
  const remove = async (s: StaffRow) => {
    if (!confirm(`¿Quitar a ${fullName(s.user)} como capacitador? Pierde el panel y sus aulas asignadas; su cuenta OSCORP sigue igual.`)) return;
    try { await academyApi.admin.removeStaff(s.id); toast.success('Capacitador quitado'); load(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Capacitadores</h1>
          <p className="text-sm text-slate-500">Habilitá cuentas OSCORP como docentes, coordinadores o moderadores, con permisos y vigencia.</p>
        </div>
        <Button onClick={() => { setEditing(null); setFormOpen(true); }} className="rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400"><Plus className="mr-1 h-4 w-4" />Habilitar capacitador</Button>
      </div>
      <AcademyAdminNav />

      {rows && rows.length === 0 ? (
        <EmptyState icon={UserCog} title="Todavía no hay capacitadores" text="Buscá una cuenta OSCORP existente y asignale un título, permisos y fecha de vigencia." action={<Button onClick={() => setFormOpen(true)} className="rounded-xl bg-amber-500 font-black text-amber-950">Habilitar el primero</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(rows ?? []).map((s) => {
            const state = STAFF_STATE[s.state] ?? STAFF_STATE.none;
            return (
              <article key={s.id} className="space-y-3 rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#0b1b3a] text-lg font-black text-amber-300">
                      {s.user.avatar ? <img src={s.user.avatar} alt="" className="h-full w-full object-cover" /> : (s.user.firstName?.[0] ?? '?')}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-black text-slate-900 dark:text-white">{fullName(s.user)}</p>
                      <p className="truncate text-xs text-slate-500">{STAFF_TITLE_LABEL[s.title] ?? s.title}{s.specialty ? ` · ${s.specialty}` : ''}</p>
                    </div>
                  </div>
                  <StatusPill label={state.label} tone={state.tone} />
                </div>
                <p className="text-xs text-slate-500">
                  {s.user.email} · Vigencia: {formatDate(s.startsAt)} → {s.expiresAt ? formatDate(s.expiresAt) : 'sin vencimiento'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {s.permissions.map((p) => <span key={p} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{permLabel(p)}</span>)}
                </div>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <School className="h-3.5 w-3.5" />
                  {s.user.classroomStaff.length ? s.user.classroomStaff.map((c) => c.classroom.name).join(', ') : 'Sin aulas asignadas'}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" variant="outline" className="rounded-xl" onClick={() => { setEditing(s); setFormOpen(true); }}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
                  <Button size="sm" variant="outline" className="rounded-xl" onClick={() => toggle(s)}>
                    {s.status === 'active' ? <><PauseCircle className="mr-1 h-4 w-4" />Suspender</> : <><PlayCircle className="mr-1 h-4 w-4" />Reactivar</>}
                  </Button>
                  <Button size="sm" variant="ghost" className="rounded-xl text-rose-600" onClick={() => remove(s)}><Trash2 className="mr-1 h-4 w-4" />Quitar</Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <StaffFormDialog open={formOpen} onOpenChange={setFormOpen} staff={editing} meta={meta} onSaved={load} />
    </div>
  );
}
