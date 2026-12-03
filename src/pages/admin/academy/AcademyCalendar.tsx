import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { academyApi } from '@/lib/api';
import { formatDate, type ClassSession } from '@/lib/academy';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { EmptyState, Panel, SessionRow } from '@/components/academy/AcademyUI';

/** Calendario académico: todas las clases de todas las aulas, agrupadas por día (hora de Paraguay). */
export default function AcademyCalendar() {
  const [sessions, setSessions] = useState<ClassSession[] | null>(null);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    const from = new Date(Date.now() - (showPast ? 60 : 1) * 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    academyApi.admin.sessions({ from, to }).then(setSessions).catch(() => setSessions([]));
  }, [showPast]);

  const groups = useMemo(() => {
    const map = new Map<string, ClassSession[]>();
    for (const s of sessions ?? []) {
      if (!showPast && new Date(s.endsAt) < new Date()) continue;
      const key = formatDate(s.startsAt);
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()];
  }, [sessions, showPast]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Calendario académico</h1>
          <p className="text-sm text-slate-500">Clases de todas las aulas, próximos 90 días.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} className="h-4 w-4" />Ver también las pasadas</label>
      </div>
      <AcademyAdminNav />
      {sessions && groups.length === 0 ? <EmptyState icon={CalendarDays} title="No hay clases programadas" text="Programalas desde el detalle de cada aula." /> : (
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
