import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Radio, Search, LayoutGrid } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { ACCESS_LABEL, ENROLLMENT_STATUS, MODALITY_LABEL, PERIOD_SHORT, fullName, type Classroom, type UserCard } from '@/lib/academy';
import { Input } from '@/components/ui/input';
import { AulaNav } from '@/components/academy/AulaNav';
import { ClassroomCover, EmptyState, StatusPill } from '@/components/academy/AcademyUI';

type Row = Classroom & { staff: { role: string; user: Pick<UserCard, 'firstName' | 'lastName' | 'avatar'> }[] };

export default function AulaCatalog() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { academyApi.student.catalog().then(setRows).catch(() => setRows([])); }, []);
  const visible = (rows ?? []).filter((c) => !q || `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Catálogo de aulas</h1>
        <p className="text-sm text-slate-500">Aulas en vivo, mentorías y talleres para seguir creciendo.</p>
      </div>
      <AulaNav />
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input className="h-11 rounded-xl pl-9" placeholder="Buscar aula" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {rows && visible.length === 0 ? <EmptyState icon={LayoutGrid} title="No hay aulas disponibles por ahora" text="Pronto se abren nuevas aulas. Te avisamos." /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((c) => {
            const teacher = c.staff.find((s) => s.role === 'teacher') ?? c.staff[0];
            const mine = c.myStatus && c.myStatus !== 'removed' ? ENROLLMENT_STATUS[c.myStatus] : null;
            return (
              <Link key={c.id} to={`/ingenio/aula/${c.id}`} className="group overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm transition hover:shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="relative h-36 overflow-hidden">
                  <ClassroomCover src={c.coverImage} name={c.name} className="transition group-hover:scale-105" />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    {mine ? <StatusPill label={mine.label} tone={mine.tone} /> : c.isFull ? <StatusPill label={c.waitlistEnabled ? 'Completa · lista de espera' : 'Completa'} tone="bad" /> : <StatusPill label="Disponible" tone="good" />}
                  </div>
                </div>
                <div className="space-y-2 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">{c.category} · {MODALITY_LABEL[c.modality]}</p>
                  <p className="text-lg font-black leading-tight">{c.name}</p>
                  <p className="line-clamp-2 text-sm text-slate-500">{c.description}</p>
                  <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{c.seats}/{c.maxEnrolled}</span>
                    <span className="flex items-center gap-1"><Radio className="h-3.5 w-3.5" />{c.maxLive} en vivo</span>
                    <span className="truncate">{teacher ? fullName(teacher.user) : ''}</span>
                  </div>
                  <p className="font-black text-slate-900 dark:text-white">
                    {c.access === 'purchase' && c.price > 0 ? <>{formatCurrency(c.price)}<span className="text-xs font-semibold text-slate-500">{PERIOD_SHORT[c.period]}</span></> : c.coveredByMembership ? <span className="text-emerald-600">Incluida en tu membresía</span> : ACCESS_LABEL[c.access]}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
