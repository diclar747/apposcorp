import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { formatDate, type ClassSession } from '@/lib/academy';
import { AulaNav } from '@/components/academy/AulaNav';
import { EmptyState, Panel, SessionRow } from '@/components/academy/AcademyUI';

export default function AulaCalendar() {
  const [sessions, setSessions] = useState<ClassSession[] | null>(null);
  useEffect(() => { academyApi.student.calendar().then(setSessions).catch(() => setSessions([])); }, []);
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
        <p className="text-sm text-slate-500">Tus clases en vivo de las aulas en las que estás inscripto.</p>
      </div>
      <AulaNav />
      {sessions && groups.length === 0 ? <EmptyState icon={CalendarDays} title="Sin clases en agenda" text="Cuando tus docentes programen clases, aparecen acá." /> : (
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
