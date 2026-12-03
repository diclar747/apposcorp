import { useCallback, useEffect, useState } from 'react';
import { Check, Crown, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { MEMBERSHIP_STATUS, PERIOD_LABEL, PERIOD_SHORT, formatDate, type Membership, type Plan } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { AulaNav } from '@/components/academy/AulaNav';
import { EmptyState, Panel, StatusPill } from '@/components/academy/AcademyUI';
import { PayDialog } from '@/components/academy/AcademyDialogs';

export default function AulaMembership() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [mine, setMine] = useState<Membership[]>([]);
  const [paying, setPaying] = useState<Plan | null>(null);

  const load = useCallback(() => {
    academyApi.student.plans().then(setPlans).catch(() => setPlans([]));
    academyApi.student.myMemberships().then(setMine).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const active = mine.find((m) => m.status === 'active');
  const pending = mine.find((m) => m.status === 'pending_approval');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Mi membresía</h1>
        <p className="text-sm text-slate-500">Elegí el plan que mejor te acompañe. Si vence, conservás tu historial, certificados y aportes.</p>
      </div>
      <AulaNav />

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-amber-400 to-amber-500 p-5 text-amber-950 shadow-lg">
          <div>
            <p className="text-xs font-black uppercase tracking-widest">Plan activo</p>
            <p className="text-2xl font-black">{active.plan?.name}</p>
            <p className="text-sm font-semibold">Vigente hasta {active.expiresAt ? formatDate(active.expiresAt) : '—'}</p>
          </div>
          <Crown className="h-10 w-10" />
        </div>
      )}
      {pending && <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Tu pago del plan "{pending.plan?.name}" está en revisión. Te avisamos apenas se apruebe.</p>}

      {plans && plans.length === 0 ? <EmptyState icon={Crown} title="Todavía no hay planes disponibles" /> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(plans ?? []).map((p, i) => {
            const current = active?.planId === p.id;
            const featured = i === 1;
            return (
              <article key={p.id} className={`relative flex flex-col overflow-hidden rounded-3xl p-6 shadow-sm ${featured ? 'bg-gradient-to-br from-[#0b1b3a] to-[#122a55] text-white shadow-2xl md:-translate-y-2' : 'border border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
                {featured && <span className="absolute right-4 top-4 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-950">Recomendado</span>}
                <p className={`text-xs font-black uppercase tracking-widest ${featured ? 'text-amber-300' : 'text-amber-600'}`}>{PERIOD_LABEL[p.period]}</p>
                <p className="mt-1 text-2xl font-black">{p.name}</p>
                <p className="mt-2 text-3xl font-black tnum">{formatCurrency(p.price)}<span className="text-sm font-semibold opacity-60">{PERIOD_SHORT[p.period]}</span></p>
                {p.description && <p className="mt-2 text-sm opacity-80">{p.description}</p>}
                <ul className="mt-4 flex-1 space-y-2 text-sm">
                  {p.benefits.map((b) => <li key={b} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{b}</li>)}
                </ul>
                {p.eligible === false ? (
                  <p className="mt-5 flex items-center gap-2 rounded-xl bg-slate-100 p-3 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Lock className="h-4 w-4" />{p.eligibilityError}</p>
                ) : (
                  <Button disabled={!!pending} onClick={() => setPaying(p)} className={`mt-5 h-12 rounded-xl font-black ${featured ? 'bg-amber-400 text-amber-950 hover:bg-amber-300' : 'bg-[#0b1b3a] text-white hover:bg-[#122a55] dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200'}`}>
                    {current ? 'Renovar' : 'Elegir plan'}
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {mine.length > 0 && (
        <Panel title="Historial" icon={Crown}>
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {mine.map((m) => {
              const st = MEMBERSHIP_STATUS[m.status] ?? MEMBERSHIP_STATUS.active;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span><b>{m.plan?.name}</b> · {formatCurrency(m.amount)} <span className="text-xs text-slate-500">{formatDate(m.createdAt)}{m.expiresAt ? ` → ${formatDate(m.expiresAt)}` : ''}</span></span>
                  <StatusPill label={st.label} tone={st.tone} />
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {paying && (
        <PayDialog
          open={!!paying}
          onOpenChange={(o) => !o && setPaying(null)}
          title={`Plan ${paying.name}`}
          amount={paying.price}
          periodLabel={PERIOD_LABEL[paying.period]}
          onPay={async (method, receipt) => {
            const m = await academyApi.student.subscribe({ planId: paying.id, method, receipt });
            toast.success(m.status === 'active' ? '¡Membresía activada!' : 'Comprobante enviado. Te avisamos cuando se apruebe.');
            load();
          }}
        />
      )}
    </div>
  );
}
