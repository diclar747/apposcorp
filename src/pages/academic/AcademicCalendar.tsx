import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { formatDate, type ClassSession } from '@/lib/academy';
import { EmptyState, Panel, SessionRow } from '@/components/academy/AcademyUI';

/** Calendario del capacitador: clases de sus aulas, agrupadas por día. */
export default function AcademicCalendar() {
  const [sessions, setSessions] = useState<ClassSession[] | null>(null);
  useEffect(() => { academyApi.staff.calendar().then(setSessions).catch(() => setSessions([])); }, []);
  const groups = useMemo(() => {
    const map = new Map<string, ClassSession[]>();
    for (const s of sessions ?? []) {
      if (s.status === 'cancelled' || new Date(s.endsAt) < new Date()) continue;
      const key = formatDate(s.startsAt);
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()];
  }, [sessions]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Calendario</h1>
        <p className="text-sm text-slate-500">Tus próximas clases (hora de Paraguay).</p>
      </div>
      {sessions && groups.length === 0 ? <EmptyState icon={CalendarDays} title="Sin clases próximas" text="Programalas desde el detalle de cada aula." /> : (
        <div className="space-y-4">
          {groups.map(([day, items]) => (
            <Panel key={day} title={day} icon={CalendarDays}>
              <div className="space-y-2">{items.map((s) => <SessionRow key={s.id} session={s} />)}</div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
