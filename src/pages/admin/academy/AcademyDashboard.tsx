import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Wallet, TrendingUp, Radio, School, UserCog, Hourglass, Gauge, Plus } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { formatDate, fullName, type ClassSession, type Membership } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { AcademyHero, EmptyState, Panel, SessionRow, StatTile } from '@/components/academy/AcademyUI';

interface Dashboard {
  kpis: { activeMembers: number; mrr: number; revenueMonth: number; pendingApprovals: number; liveNow: number; activeClassrooms: number; staffCount: number; avgOccupancy: number };
  occupancy: { id: string; name: string; status: string; seats: number; maxEnrolled: number; maxLive: number }[];
  upcoming: ClassSession[];
  expiring: Membership[];
  growth: { month: string; count: number }[];
}

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export default function AcademyDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    academyApi.admin.dashboard().then(setData).catch((e) => setError(e.message || 'No se pudo cargar'));
  }, []);

  const k = data?.kpis;
  const growth = (data?.growth ?? []).map((g) => ({ name: MONTHS.at(Number(g.month.slice(5, 7)) - 1), alumnos: g.count }));

  return (
    <div className="space-y-5">
      <AcademyHero
        eyebrow="Academia Digital · Ingenio Millonario"
        title={<>Aprender · Conectar · <span className="text-amber-300">Crecer</span></>}
        subtitle="Aulas virtuales, capacitadores, membresías y clases en vivo de los egresados."
        aside={
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-2xl bg-white/10 px-5 py-3"><p className="text-2xl font-black tnum">{k?.activeClassrooms ?? '–'}</p><p className="text-[10px] uppercase tracking-widest text-slate-300">Aulas activas</p></div>
            <div className="rounded-2xl bg-white/10 px-5 py-3"><p className="text-2xl font-black tnum text-amber-300">{k?.liveNow ?? '–'}</p><p className="text-[10px] uppercase tracking-widest text-slate-300">En vivo</p></div>
          </div>
        }
      >
        <Button asChild className="rounded-xl bg-amber-400 font-black text-amber-950 hover:bg-amber-300"><Link to="/admin/academia/aulas?nueva=1"><Plus className="mr-1 h-4 w-4" />Nueva aula</Link></Button>
        <Button asChild variant="secondary" className="rounded-xl font-bold"><Link to="/admin/academia/capacitadores">Capacitadores</Link></Button>
      </AcademyHero>

      <AcademyAdminNav />

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Users} label="Alumnos activos" value={k?.activeMembers ?? '–'} accent="sky" />
        <StatTile icon={TrendingUp} label="Ingreso mensual (MRR)" value={k ? formatCurrency(k.mrr) : '–'} accent="emerald" />
        <StatTile icon={Wallet} label="Cobrado este mes" value={k ? formatCurrency(k.revenueMonth) : '–'} accent="amber" />
        <StatTile icon={Hourglass} label="Pagos por aprobar" value={k?.pendingApprovals ?? '–'} accent={k?.pendingApprovals ? 'rose' : 'indigo'} hint={k?.pendingApprovals ? <Link to="/admin/academia/planes" className="font-bold text-rose-600">Revisar</Link> : undefined} />
        <StatTile icon={Radio} label="Clases en vivo" value={k?.liveNow ?? '–'} accent="rose" />
        <StatTile icon={School} label="Aulas publicadas" value={k?.activeClassrooms ?? '–'} accent="indigo" />
        <StatTile icon={UserCog} label="Capacitadores" value={k?.staffCount ?? '–'} accent="amber" />
        <StatTile icon={Gauge} label="Ocupación promedio" value={k ? `${k.avgOccupancy}%` : '–'} accent="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Crecimiento de alumnos" icon={TrendingUp}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={growth} margin={{ left: -20, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="acadGrowth" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip formatter={(v) => [`${v} nuevas membresías`, '']} />
                <Area type="monotone" dataKey="alumnos" stroke="#f59e0b" strokeWidth={2.5} fill="url(#acadGrowth)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Ocupación por aula" icon={Gauge} action={<Link to="/admin/academia/aulas" className="text-xs font-bold text-amber-600">Ver aulas</Link>}>
          {data && data.occupancy.length === 0 ? (
            <EmptyState title="Sin aulas todavía" action={<Button asChild size="sm" className="rounded-xl bg-amber-500 font-bold text-amber-950"><Link to="/admin/academia/aulas?nueva=1">Crear la primera</Link></Button>} />
          ) : (
            <ul className="space-y-3">
              {(data?.occupancy ?? []).slice(0, 6).map((c) => {
                const pct = Math.min(100, Math.round((c.seats / Math.max(1, c.maxEnrolled)) * 100));
                return (
                  <li key={c.id}>
                    <Link to={`/admin/academia/aulas/${c.id}`} className="block">
                      <div className="mb-1 flex justify-between gap-2 text-sm">
                        <span className="truncate font-bold">{c.name}</span>
                        <span className="shrink-0 text-slate-500 tnum">{c.seats}/{c.maxEnrolled}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className={pct >= 100 ? 'h-full bg-rose-500' : 'h-full bg-gradient-to-r from-amber-400 to-amber-500'} style={{ width: `${pct}%` }} />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Próximas clases (7 días)" icon={Radio} action={<Link to="/admin/academia/calendario" className="text-xs font-bold text-amber-600">Calendario</Link>}>
          {data && data.upcoming.length === 0 ? <p className="text-sm text-slate-500">No hay clases programadas esta semana.</p> : (
            <div className="space-y-2">{(data?.upcoming ?? []).map((s) => <SessionRow key={s.id} session={s} />)}</div>
          )}
        </Panel>
        <Panel title="Membresías por vencer" icon={Hourglass}>
          {data && data.expiring.length === 0 ? <p className="text-sm text-slate-500">Ninguna vence en los próximos 7 días.</p> : (
            <ul className="space-y-2">
              {(data?.expiring ?? []).map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                  <span className="min-w-0"><span className="block truncate font-bold">{fullName(m.user)}</span><span className="block truncate text-xs text-slate-500">{m.plan?.name}</span></span>
                  <span className="shrink-0 text-xs font-bold text-amber-600">{m.expiresAt ? formatDate(m.expiresAt) : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
