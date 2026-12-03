import { useCallback, useEffect, useState } from 'react';
import { Plus, BadgeDollarSign, Check, X, Pencil, Receipt, GraduationCap, Search, CalendarPlus, PauseCircle, Gift } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { ELIGIBILITY_LABEL, MEMBERSHIP_STATUS, PERIOD_LABEL, PERIOD_SHORT, formatDate, fullName, type Classroom, type Membership, type Plan, type UserCard } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { EmptyState, Panel, StatusPill } from '@/components/academy/AcademyUI';
import { PlanFormDialog } from '@/components/academy/AcademyDialogs';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
interface Student { userId: string; graduatedAt?: string | null; joinedAt: string; user: UserCard }

export default function AcademyPlans() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [filter, setFilter] = useState('pending_approval');
  const [planOpen, setPlanOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [grantOpen, setGrantOpen] = useState(false);

  const loadPlans = useCallback(() => { academyApi.admin.plans().then(setPlans).catch(() => {}); }, []);
  const loadMemberships = useCallback(() => { academyApi.admin.memberships(filter === 'all' ? undefined : filter).then(setMemberships).catch(() => setMemberships([])); }, [filter]);
  useEffect(() => { loadPlans(); academyApi.admin.classrooms().then(setClassrooms).catch(() => {}); }, [loadPlans]);
  useEffect(() => { loadMemberships(); }, [loadMemberships]);

  const act = async (m: Membership, action: string, extra: Record<string, unknown> = {}) => {
    try { await academyApi.admin.membershipAction(m.id, { action, ...extra }); toast.success('Listo'); loadMemberships(); loadPlans(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Planes y membresías</h1>
        <p className="text-sm text-slate-500">Planes que contratan los alumnos, aprobación de transferencias y egresados.</p>
      </div>
      <AcademyAdminNav />

      <Tabs defaultValue="membresias">
        <TabsList className="rounded-2xl bg-slate-100 p-1 dark:bg-slate-900">
          <TabsTrigger value="membresias" className="rounded-xl font-bold">Membresías</TabsTrigger>
          <TabsTrigger value="planes" className="rounded-xl font-bold">Planes ({plans.length})</TabsTrigger>
          <TabsTrigger value="egresados" className="rounded-xl font-bold">Egresados</TabsTrigger>
        </TabsList>

        <TabsContent value="membresias" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[['pending_approval', 'Por aprobar'], ['active', 'Activas'], ['expired', 'Vencidas'], ['all', 'Todas']].map(([k, l]) => (
                <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${filter === k ? 'bg-[#0b1b3a] text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{l}</button>
              ))}
            </div>
            <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setGrantOpen(true)}><Gift className="mr-1 h-4 w-4" />Otorgar membresía</Button>
          </div>
          {memberships && memberships.length === 0 ? <EmptyState icon={BadgeDollarSign} title="No hay membresías en este estado" /> : (
            <ul className="space-y-2">
              {(memberships ?? []).map((m) => {
                const st = MEMBERSHIP_STATUS[m.status] ?? MEMBERSHIP_STATUS.active;
                return (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="min-w-0">
                      <p className="truncate font-black">{fullName(m.user)} <span className="font-normal text-slate-500">· {m.plan?.name}</span></p>
                      <p className="text-xs text-slate-500">
                        {formatCurrency(m.amount)} · {m.paymentMethod === 'WALLET' ? 'Billetera' : m.paymentMethod === 'BANK_TRANSFER' ? 'Transferencia' : m.paymentMethod === 'ADMIN' ? 'Otorgada' : m.paymentMethod ?? ''}
                        {m.expiresAt ? ` · vence ${formatDate(m.expiresAt)}` : ` · pedida ${formatDate(m.createdAt)}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill label={st.label} tone={st.tone} />
                      {m.receipts?.[0] && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setReceipt(m.receipts![0].url)}><Receipt className="mr-1 h-4 w-4" />Comprobante</Button>}
                      {m.status === 'pending_approval' && (
                        <>
                          <Button size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700" onClick={() => act(m, 'approve', { amount: m.amount })}><Check className="mr-1 h-4 w-4" />Aprobar</Button>
                          <Button size="sm" variant="outline" className="rounded-xl text-rose-600" onClick={() => act(m, 'reject')}><X className="h-4 w-4" /></Button>
                        </>
                      )}
                      {(m.status === 'active' || m.status === 'expired') && (
                        <Button size="sm" variant="outline" className="rounded-xl" onClick={() => { const d = prompt('¿Cuántos días extender?', '30'); if (d) act(m, 'extend', { days: parseInt(d, 10) }); }}><CalendarPlus className="mr-1 h-4 w-4" />Extender</Button>
                      )}
                      {m.status === 'active' && <Button size="sm" variant="ghost" className="rounded-xl text-rose-600" onClick={() => confirm('¿Suspender esta membresía?') && act(m, 'suspend')}><PauseCircle className="h-4 w-4" /></Button>}
                      {m.status === 'suspended' && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => act(m, 'reactivate')}>Reactivar</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="planes" className="mt-4">
          <div className="mb-3 flex justify-end">
            <Button onClick={() => { setEditing(null); setPlanOpen(true); }} className="rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400"><Plus className="mr-1 h-4 w-4" />Nuevo plan</Button>
          </div>
          {plans.length === 0 ? <EmptyState icon={BadgeDollarSign} title="Todavía no hay planes" text="Ejemplos: Comunidad, Profesional, Premium. Los precios los definís vos." /> : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {plans.map((p) => (
                <article key={p.id} className={`relative overflow-hidden rounded-3xl p-5 shadow-sm ${p.isActive ? 'bg-gradient-to-br from-[#0b1b3a] to-[#122a55] text-white' : 'border border-dashed border-slate-300 bg-white text-slate-500 dark:bg-slate-900'}`}>
                  <p className="text-xs font-black uppercase tracking-widest text-amber-300">{PERIOD_LABEL[p.period]}{!p.isActive && ' · inactivo'}</p>
                  <p className="mt-1 text-2xl font-black">{p.name}</p>
                  <p className="mt-1 text-3xl font-black tnum">{formatCurrency(p.price)}<span className="text-sm font-semibold opacity-70">{PERIOD_SHORT[p.period]}</span></p>
                  <ul className="mt-3 space-y-1 text-sm opacity-90">
                    {p.benefits.map((b) => <li key={b} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />{b}</li>)}
                    <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />{p.includesAllClassrooms ? 'Todas las aulas por membresía' : `${p.classroomIds.length} aula(s) incluidas`}</li>
                  </ul>
                  <p className="mt-3 text-xs opacity-70">{ELIGIBILITY_LABEL[p.eligibility]} · {p._count?.memberships ?? 0} activos</p>
                  <Button size="sm" variant="secondary" className="mt-4 rounded-xl" onClick={() => { setEditing(p); setPlanOpen(true); }}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
                </article>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="egresados" className="mt-4">
          <Graduates />
        </TabsContent>
      </Tabs>

      <PlanFormDialog open={planOpen} onOpenChange={setPlanOpen} plan={editing} classrooms={classrooms} onSaved={loadPlans} />
      <GrantDialog key={grantOpen ? 'grant-open' : 'grant-closed'} open={grantOpen} onOpenChange={setGrantOpen} plans={plans} onSaved={() => { loadMemberships(); loadPlans(); }} />
      <Dialog open={!!receipt} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent className="max-w-2xl p-2">{receipt && <img src={receipt} alt="Comprobante" className="w-full rounded-xl" />}</DialogContent>
      </Dialog>
    </div>
  );
}

function Graduates() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Student[] | null>(null);
  const load = useCallback(() => { academyApi.admin.students(q || undefined).then(setRows).catch(() => setRows([])); }, [q]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  const toggle = async (s: Student, v: boolean) => {
    try { await academyApi.admin.setGraduate(s.userId, v); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Panel title="Alumnos de Ingenio Millonario" icon={GraduationCap}>
      <p className="mb-3 text-sm text-slate-500">Marcá como egresados a quienes completaron el programa: habilita las aulas y planes "solo egresados".</p>
      <div className="relative mb-3 max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input className="h-11 rounded-xl pl-9" placeholder="Buscar alumno" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {(rows ?? []).map((s) => (
          <li key={s.userId} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0"><span className="block truncate font-bold">{fullName(s.user)}</span><span className="block truncate text-xs text-slate-500">{s.user.email}{s.graduatedAt ? ` · egresado ${formatDate(s.graduatedAt)}` : ''}</span></span>
            <label className="flex shrink-0 items-center gap-2 text-xs font-bold">Egresado <Switch checked={!!s.graduatedAt} onCheckedChange={(v) => toggle(s, v)} /></label>
          </li>
        ))}
        {rows && rows.length === 0 && <li className="py-3 text-sm text-slate-500">Sin resultados.</li>}
      </ul>
    </Panel>
  );
}

function GrantDialog({ open, onOpenChange, plans, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; plans: Plan[]; onSaved: () => void }) {
  // Se monta de nuevo en cada apertura (key en el padre): el estado arranca limpio sin efectos
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; users: UserCard[] }>({ q: '', users: [] });
  const [user, setUser] = useState<UserCard | null>(null);
  const [planId, setPlanId] = useState(plans[0]?.id ?? '');
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const t = setTimeout(() => academyApi.admin.searchUsers(term).then((users) => setFound({ q: term, users })).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [term]);
  const results = term.length >= 2 && found.q === term ? found.users : [];
  const grant = async () => {
    if (!user || !planId) return;
    try { await academyApi.admin.grantMembership({ userId: user.id, planId }); toast.success('Membresía otorgada'); onOpenChange(false); onSaved(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-black">Otorgar membresía</DialogTitle>
          <DialogDescription>Sin cobro: becas, cortesías o pagos fuera del sistema. Queda registrado en la auditoría.</DialogDescription>
        </DialogHeader>
        {!user ? (
          <>
            <Input className="h-11 rounded-xl" placeholder="Buscar cuenta por nombre o email" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            <ul className="space-y-1">{results.map((u) => <li key={u.id}><button onClick={() => setUser(u)} className="w-full rounded-xl border border-slate-100 p-2.5 text-left text-sm hover:border-amber-400 dark:border-slate-800"><b>{fullName(u)}</b> <span className="text-slate-500">{u.email}</span></button></li>)}</ul>
          </>
        ) : (
          <div className="space-y-3">
            <p className="rounded-xl bg-slate-50 p-3 text-sm font-bold dark:bg-slate-800">{fullName(user)} <button className="ml-2 text-xs text-amber-600" onClick={() => setUser(null)}>cambiar</button></p>
            <Select value={planId} onValueChange={setPlanId}>
              <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Plan" /></SelectTrigger>
              <SelectContent>{plans.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {PERIOD_LABEL[p.period]}</SelectItem>)}</SelectContent>
            </Select>
            <Button onClick={grant} disabled={!planId} className="h-11 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">Otorgar</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
