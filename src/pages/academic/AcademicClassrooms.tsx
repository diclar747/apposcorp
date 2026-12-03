import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, CalendarClock } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { CLASSROOM_ROLE_LABEL, CLASSROOM_STATUS, MODALITY_LABEL, type Classroom } from '@/lib/academy';
import { ClassroomCover, EmptyState, StatusPill } from '@/components/academy/AcademyUI';

type Row = Classroom & { staff: { role: string }[]; _count: { enrollments: number; sessions: number } };

export default function AcademicClassrooms() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { academyApi.staff.classrooms().then(setRows).catch(() => setRows([])); }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Mis aulas</h1>
        <p className="text-sm text-slate-500">Aulas que tenés asignadas.</p>
      </div>
      {rows && rows.length === 0 ? <EmptyState title="Sin aulas asignadas" text="Cuando el administrador te asigne un aula, aparece acá." /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(rows ?? []).map((c) => {
            const st = CLASSROOM_STATUS[c.status] ?? CLASSROOM_STATUS.draft;
            return (
              <Link key={c.id} to={`/capacitador/aulas/${c.id}`} className="group overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm transition hover:shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="relative h-32 overflow-hidden">
                  <ClassroomCover src={c.coverImage} name={c.name} className="transition group-hover:scale-105" />
                  <div className="absolute left-3 top-3"><StatusPill label={st.label} tone={st.tone} /></div>
                </div>
                <div className="space-y-2 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">{MODALITY_LABEL[c.modality]}{c.staff[0] ? ` · ${CLASSROOM_ROLE_LABEL[c.staff[0].role]}` : ' · Coordinación'}</p>
                  <p className="truncate text-lg font-black">{c.name}</p>
                  <p className="flex gap-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{c._count.enrollments} alumnos</span>
                    <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{c._count.sessions} clases próximas</span>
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
