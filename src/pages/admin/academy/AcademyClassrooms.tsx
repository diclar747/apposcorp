import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Users, Radio, CalendarClock, Search } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { ACCESS_LABEL, CLASSROOM_STATUS, MODALITY_LABEL, PERIOD_SHORT, type Classroom } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { ClassroomCover, EmptyState, StatusPill } from '@/components/academy/AcademyUI';
import { ClassroomFormDialog } from '@/components/academy/AcademyDialogs';

type Row = Classroom & { _count: { staff: number; sessions: number } };

export default function AcademyClassrooms() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [maxLive, setMaxLive] = useState(10);
  const [q, setQ] = useState('');
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(params.get('nueva') === '1');

  const load = useCallback(() => {
    academyApi.admin.classrooms().then(setRows).catch(() => setRows([]));
  }, []);
  useEffect(() => {
    load();
    academyApi.admin.settings().then((s) => setMaxLive(s.maxLive)).catch(() => {});
  }, [load]);

  const visible = (rows ?? []).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()) || r.category.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Aulas virtuales</h1>
          <p className="text-sm text-slate-500">Creá aulas, definí cupos y acceso, asigná capacitadores.</p>
        </div>
        <Button onClick={() => setFormOpen(true)} className="rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400"><Plus className="mr-1 h-4 w-4" />Nueva aula</Button>
      </div>
      <AcademyAdminNav />

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input className="h-11 rounded-xl pl-9" placeholder="Buscar aula" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {rows && rows.length === 0 ? (
        <EmptyState title="Todavía no hay aulas" text="Creá la primera aula: nombre, cupos de inscripción, conectados en vivo y tipo de acceso." action={<Button onClick={() => setFormOpen(true)} className="rounded-xl bg-amber-500 font-black text-amber-950">Crear aula</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(rows === null ? [] : visible).map((c) => {
            const st = CLASSROOM_STATUS[c.status] ?? CLASSROOM_STATUS.draft;
            const pct = Math.min(100, Math.round(((c.seats ?? 0) / Math.max(1, c.maxEnrolled)) * 100));
            return (
              <Link key={c.id} to={`/admin/academia/aulas/${c.id}`} className="group overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm transition hover:shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="relative h-32 overflow-hidden">
                  <ClassroomCover src={c.coverImage} name={c.name} className="transition group-hover:scale-105" />
                  <div className="absolute left-3 top-3 flex gap-1.5">
                    <StatusPill label={st.label} tone={st.tone} />
                    {c.isFull && <StatusPill label="Completa" tone="bad" />}
                  </div>
                </div>
                <div className="space-y-3 p-4">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">{c.category} · {MODALITY_LABEL[c.modality]}</p>
                    <p className="truncate text-lg font-black text-slate-900 dark:text-white">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {ACCESS_LABEL[c.access]}
                      {c.access === 'purchase' && c.price > 0 ? ` · ${formatCurrency(c.price)}${PERIOD_SHORT[c.period]}` : ''}
                    </p>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{c.seats}/{c.maxEnrolled} inscriptos{c.waitlist ? ` · ${c.waitlist} en espera` : ''}</span>
                      <span className="flex items-center gap-1"><Radio className="h-3.5 w-3.5" />{c.maxLive} en vivo</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className={pct >= 100 ? 'h-full bg-rose-500' : 'h-full bg-amber-500'} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <p className="flex items-center gap-3 text-xs text-slate-500">
                    <span>{c._count.staff} capacitador(es)</span>
                    <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{c._count.sessions} clase(s) próximas</span>
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <ClassroomFormDialog
        open={formOpen}
        onOpenChange={(o) => { setFormOpen(o); if (!o && params.get('nueva')) setParams({}); }}
        maxLiveCap={maxLive}
        onSaved={load}
      />
    </div>
  );
}
