import { useEffect, useState } from 'react';
import {
  Radio, Search, CalendarRange, Download, Trash2, Users, TrendingUp, Timer, Clock, ChevronLeft, ChevronRight, X, Loader2,
  BarChart3, UserX, Eye,
} from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { TZ, formatDate, formatDay, formatTime, fullName, type Tone } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Panel, StatusPill } from '@/components/academy/AcademyUI';

// Historial completo de las clases de un aula: buscador, estado, fechas, páginas de 15,
// estadísticas de asistencia por clase (asistentes, pico de conectados, minutos) y reporte detallado.

interface Stats {
  attendees: number; students: number; staff: number; online: number; peak: number; totalMinutes: number; avgStudentMinutes: number;
  plannedMinutes: number; actualMinutes: number | null; members: number; attendanceRate: number | null;
}
interface Item {
  id: string; title: string; description?: string | null; startsAt: string; endsAt: string; status: string;
  startedAt?: string | null; endedAt?: string | null; host?: { firstName: string; lastName: string } | null; stats: Stats;
}
interface HistoryData {
  items: Item[]; total: number; page: number; pageSize: number; pages: number; canDelete: boolean; members: number;
  counts: Record<string, number>; summary: { totalMinutes: number; attendances: number; uniqueStudents: number };
}
interface Report {
  session: Item & { classroom: { id: string; name: string } };
  stats: Stats;
  attendees: { userId: string; user: { firstName: string; lastName: string; email: string }; role: string; joinedAt: string; leftAt: string | null; online: boolean; minutes: number; connections: number }[];
  absent: { id: string; firstName: string; lastName: string; email: string }[];
  canDelete: boolean;
}

const STATUS_TABS: { key: string; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'pending', label: 'Pendientes' },
  { key: 'live', label: 'En vivo' },
  { key: 'ended', label: 'Finalizadas' },
  { key: 'missed', label: 'Sin realizar' },
  { key: 'cancelled', label: 'Canceladas' },
];
const STATUS_PILL: Record<string, { label: string; tone: Tone }> = {
  scheduled: { label: 'Pendiente', tone: 'info' },
  live: { label: 'En vivo', tone: 'live' },
  ended: { label: 'Finalizada', tone: 'muted' },
  missed: { label: 'Sin realizar', tone: 'warn' },
  cancelled: { label: 'Cancelada', tone: 'bad' },
};
const PAGE_SIZE = 15;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const fmtMin = (m?: number | null) => {
  if (m === null || m === undefined) return '—';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const daysAgo = (n: number) => ymd(new Date(Date.now() - n * 86400000));
const monthStart = () => `${ymd(new Date()).slice(0, 8)}01`;

/** Descarga un CSV que Excel abre bien en español (separador ; y acentos). */
const downloadCsv = (name: string, rows: (string | number)[][]) => {
  const esc = (v: string | number) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'clase';

export function SessionHistory({ classroomId, classroomName, onChanged }: { classroomId: string; classroomName: string; onChanged?: () => void }) {
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<HistoryData | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // El buscador espera a que termines de escribir
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const key = JSON.stringify([classroomId, status, query, from, to, page, reload]);
  useEffect(() => {
    let alive = true;
    academyApi.sessions.history(classroomId, { status, q: query, from, to, page, pageSize: PAGE_SIZE })
      .then((d: HistoryData) => { if (alive) { setData(d); setError(''); setLoadedKey(key); } })
      .catch((e) => { if (alive) { setError(errMsg(e)); setLoadedKey(key); } });
    return () => { alive = false; };
  }, [key, classroomId, status, query, from, to, page]);
  const loading = loadedKey !== key;

  const changeStatus = (s: string) => { setStatus(s); setPage(1); };
  const setRange = (f: string, t: string) => { setFrom(f); setTo(t); setPage(1); };
  const filtered = !!(query || from || to || status !== 'all');
  const clear = () => { setSearch(''); setQuery(''); setRange('', ''); setStatus('all'); };
  const refresh = () => { setReload((r) => r + 1); onChanged?.(); };

  const remove = async (item: { id: string; title: string; status: string; stats?: Stats }) => {
    const warn = item.status === 'ended' && item.stats?.attendees
      ? `\n\nSe borra también su asistencia (${item.stats.attendees} personas). No se puede deshacer.`
      : item.status === 'scheduled' ? '\n\nLos alumnos reciben un aviso de que la clase se canceló.' : '\n\nNo se puede deshacer.';
    if (!confirm(`¿Eliminar la clase "${item.title}"?${warn}`)) return false;
    try {
      await academyApi.sessions.remove(item.id);
      toast.success('Clase eliminada');
      if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      refresh();
      return true;
    } catch (e) { toast.error(errMsg(e)); return false; }
  };

  const exportList = async () => {
    setExporting(true);
    try {
      const all: HistoryData = await academyApi.sessions.history(classroomId, { status, q: query, from, to, export: true });
      downloadCsv(`historial-${slug(classroomName)}-${ymd(new Date())}.csv`, [
        ['Fecha', 'Inicio', 'Fin', 'Clase', 'Estado', 'Docente', 'Asistentes', 'Alumnos', 'Equipo', 'Pico conectados', 'Minutos totales', 'Promedio min/alumno', 'Duración real (min)', 'Asistencia %', 'Miembros del aula'],
        ...all.items.map((s) => [
          formatDate(s.startsAt), formatTime(s.startsAt), formatTime(s.endsAt), s.title, STATUS_PILL[s.status]?.label ?? s.status, fullName(s.host),
          s.stats.attendees, s.stats.students, s.stats.staff, s.stats.peak, s.stats.totalMinutes, s.stats.avgStudentMinutes,
          s.stats.actualMinutes ?? '', s.stats.attendanceRate ?? '', s.stats.members,
        ]),
      ]);
      toast.success(`Exportadas ${all.items.length} clases`);
    } catch (e) { toast.error(errMsg(e)); } finally { setExporting(false); }
  };

  const counts = data?.counts ?? {};
  const first = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  return (
    <Panel title="Historial de clases" icon={Radio} action={(
      <Button size="sm" variant="outline" className="rounded-xl font-bold" onClick={exportList} disabled={exporting || !data?.total}>
        {exporting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}Exportar
      </Button>
    )}>
      {/* Resumen del período filtrado */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile icon={BarChart3} label="Clases" value={counts.all ?? '—'} hint={`${counts.ended ?? 0} finalizadas · ${counts.pending ?? 0} pendientes`} />
        <Tile icon={Users} label="Asistencias de alumnos" value={data?.summary.attendances ?? '—'} hint={`${data?.summary.uniqueStudents ?? 0} alumnos distintos de ${data?.members ?? 0}`} />
        <Tile icon={Timer} label="Minutos en vivo" value={data ? fmtMin(data.summary.totalMinutes) : '—'} hint="Suma de todos los conectados" />
        <Tile icon={UserX} label="Sin realizar" value={counts.missed ?? '—'} hint={`${counts.cancelled ?? 0} canceladas`} />
      </div>

      {/* Filtros */}
      <div className="space-y-3">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {STATUS_TABS.map((t) => (
            <button key={t.key} onClick={() => changeStatus(t.key)}
              className={cn('flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition', status === t.key ? 'bg-[#0b1b3a] text-amber-300 ring-1 ring-amber-400/50' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300')}>
              {t.key === 'live' && !!counts.live && <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />}
              {t.label}<span className={cn('rounded-full px-1.5 text-[10px]', status === t.key ? 'bg-amber-300/20' : 'bg-white dark:bg-slate-900')}>{counts[t.key] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por título, tema o docente…"
              className="h-10 w-full rounded-xl bg-slate-100 pl-9 pr-8 text-sm outline-none focus:ring-2 focus:ring-amber-400 dark:bg-slate-800" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-600" title="Borrar búsqueda"><X className="h-3.5 w-3.5" /></button>}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-2 dark:bg-slate-800">
              <CalendarRange className="h-4 w-4 shrink-0 text-slate-400" />
              <input type="date" value={from} max={to || undefined} onChange={(e) => setRange(e.target.value, to)} aria-label="Desde" className="h-10 bg-transparent text-sm outline-none" />
              <span className="text-xs text-slate-400">a</span>
              <input type="date" value={to} min={from || undefined} onChange={(e) => setRange(from, e.target.value)} aria-label="Hasta" className="h-10 bg-transparent text-sm outline-none" />
            </span>
            {[
              { label: '7 días', f: daysAgo(6), t: ymd(new Date()) },
              { label: '30 días', f: daysAgo(29), t: ymd(new Date()) },
              { label: 'Este mes', f: monthStart(), t: ymd(new Date()) },
            ].map((r) => (
              <button key={r.label} onClick={() => setRange(r.f, r.t)} className={cn('h-8 rounded-lg px-2.5 text-xs font-bold', from === r.f && to === r.t ? 'bg-amber-400 text-amber-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300')}>{r.label}</button>
            ))}
            {filtered && <button onClick={clear} className="h-8 rounded-lg px-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10">Limpiar filtros</button>}
          </div>
        </div>
      </div>

      {/* Lista */}
      <div className="relative mt-4 min-h-24">
        {loading && data && <div className="absolute inset-0 z-10 flex items-start justify-center bg-white/50 pt-10 dark:bg-slate-900/50"><Loader2 className="h-6 w-6 animate-spin text-amber-500" /></div>}
        {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>
          : !data ? <Loader2 className="mx-auto mt-6 h-6 w-6 animate-spin text-amber-500" />
            : data.items.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 p-8 text-center text-sm text-slate-500 dark:bg-slate-800/50">
                {filtered ? 'No hay clases con esos filtros.' : 'Todavía no hay clases en esta aula.'}
                {filtered && <button onClick={clear} className="ml-1 font-bold text-amber-600">Limpiar filtros</button>}
              </div>
            ) : (
              <ul className="space-y-2">
                {data.items.map((s) => <HistoryRow key={s.id} s={s} canDelete={data.canDelete} onOpen={() => setDetail(s.id)} onDelete={() => remove(s)} />)}
              </ul>
            )}
      </div>

      {/* Paginación */}
      {data && data.total > 0 && (
        <div className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-xs text-slate-500">Mostrando <b>{first}–{last}</b> de <b>{data.total}</b> clases</p>
          {data.pages > 1 && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
        </div>
      )}

      {detail && <SessionReport id={detail} onClose={() => setDetail(null)} onDelete={async (r) => { if (await remove({ id: r.session.id, title: r.session.title, status: r.session.status, stats: r.stats })) setDetail(null); }} />}
    </Panel>
  );
}

function Tile({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"><Icon className="h-3.5 w-3.5 text-amber-500" />{label}</p>
      <p className="mt-1 text-xl font-black text-slate-900 tnum dark:text-white">{value}</p>
      {hint && <p className="truncate text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

function HistoryRow({ s, canDelete, onOpen, onDelete }: { s: Item; canDelete: boolean; onOpen: () => void; onDelete: () => void }) {
  const pill = STATUS_PILL[s.status] ?? STATUS_PILL.scheduled;
  const happened = s.status === 'ended' || s.status === 'live';
  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-slate-50 p-3 transition hover:bg-slate-100 sm:flex-row sm:items-center dark:bg-slate-800/60 dark:hover:bg-slate-800">
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-white py-1.5 text-center shadow-sm dark:bg-slate-900">
          <span className="text-[10px] font-black uppercase text-amber-600">{formatDay(s.startsAt).split(' ')[0].replace(',', '')}</span>
          <span className="text-sm font-black text-slate-900 tnum dark:text-white">{formatTime(s.startsAt)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-slate-900 dark:text-white">{s.title}</p>
          <p className="truncate text-xs text-slate-500">{formatDay(s.startsAt)} · {formatTime(s.startsAt)}–{formatTime(s.endsAt)}{s.host ? ` · ${fullName(s.host)}` : ''}</p>
          {happened ? (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1" title="Alumnos que entraron / miembros del aula"><Users className="h-3 w-3 text-amber-500" />{s.stats.students} alumno{s.stats.students === 1 ? '' : 's'}{s.stats.members ? ` de ${s.stats.members}` : ''}{s.stats.attendanceRate !== null ? ` (${s.stats.attendanceRate}%)` : ''}</span>
              <span className="flex items-center gap-1" title="Máximo de personas conectadas a la vez"><TrendingUp className="h-3 w-3 text-amber-500" />Pico {s.stats.peak}</span>
              <span className="flex items-center gap-1" title="Suma de minutos de todos los conectados"><Timer className="h-3 w-3 text-amber-500" />{fmtMin(s.stats.totalMinutes)}</span>
              {s.stats.actualMinutes !== null && <span className="flex items-center gap-1" title="Duración real de la clase"><Clock className="h-3 w-3 text-amber-500" />Duró {fmtMin(s.stats.actualMinutes)}</span>}
              {s.status === 'live' && <span className="text-red-600">{s.stats.online} conectados ahora</span>}
            </p>
          ) : s.description ? <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">{s.description}</p> : null}
        </div>
      </button>
      <div className="flex shrink-0 items-center justify-between gap-2 sm:flex-col sm:items-end">
        <StatusPill label={pill.label} tone={pill.tone} />
        <span className="flex gap-1">
          <button onClick={onOpen} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-600 hover:bg-white hover:text-amber-600 dark:text-slate-300 dark:hover:bg-slate-900"><Eye className="h-3.5 w-3.5" />Detalle</button>
          {canDelete && s.status !== 'live' && <button onClick={onDelete} title="Eliminar clase" className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /></button>}
        </span>
      </div>
    </li>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const nums: (number | '…')[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) nums.push(p);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  return (
    <nav className="flex items-center gap-1" aria-label="Páginas">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300" aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></button>
      {nums.map((n, i) => n === '…'
        ? <span key={`e${i}`} className="px-1 text-xs text-slate-400">…</span>
        : <button key={n} onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined} className={cn('h-8 min-w-8 rounded-lg px-2 text-xs font-bold', n === page ? 'bg-[#0b1b3a] text-amber-300 ring-1 ring-amber-400/50' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300')}>{n}</button>)}
      <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300" aria-label="Siguiente"><ChevronRight className="h-4 w-4" /></button>
    </nav>
  );
}

/** Reporte de una clase: números, cada asistente con sus minutos y quiénes no entraron. */
function SessionReport({ id, onClose, onDelete }: { id: string; onClose: () => void; onDelete: (r: Report) => void }) {
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    academyApi.sessions.report(id).then((d: Report) => alive && setR(d)).catch((e) => alive && setError(errMsg(e)));
    return () => { alive = false; };
  }, [id]);

  const exportCsv = () => {
    if (!r) return;
    downloadCsv(`asistencia-${slug(r.session.title)}-${ymd(new Date(r.session.startsAt))}.csv`, [
      ['Clase', r.session.title], ['Aula', r.session.classroom.name], ['Fecha', `${formatDate(r.session.startsAt)} ${formatTime(r.session.startsAt)}–${formatTime(r.session.endsAt)}`],
      ['Docente', fullName(r.session.host)], ['Pico de conectados', r.stats.peak], ['Minutos totales', r.stats.totalMinutes], [],
      ['Nombre', 'Email', 'Rol', 'Entró', 'Salió', 'Minutos', 'Conexiones'],
      ...r.attendees.map((a) => [fullName(a.user), a.user.email, a.role === 'student' ? 'Alumno' : 'Equipo', `${formatDate(a.joinedAt)} ${formatTime(a.joinedAt)}`, a.leftAt ? formatTime(a.leftAt) : (a.online ? 'Conectado' : ''), a.minutes, a.connections]),
      ...(r.absent.length ? [[], ['No entraron'], ...r.absent.map((u) => [fullName(u), u.email])] : []),
    ]);
  };

  const pill = r ? STATUS_PILL[r.session.status] ?? STATUS_PILL.scheduled : null;
  const maxMin = Math.max(1, ...(r?.attendees.map((a) => a.minutes) ?? [1]));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6 text-xl font-black">{r?.session.title ?? 'Clase'}{pill && <StatusPill label={pill.label} tone={pill.tone} />}</DialogTitle>
          <DialogDescription>
            {r ? `${r.session.classroom.name} · ${formatDay(r.session.startsAt)} · ${formatTime(r.session.startsAt)}–${formatTime(r.session.endsAt)}${r.session.host ? ` · ${fullName(r.session.host)}` : ''}` : 'Cargando reporte…'}
          </DialogDescription>
        </DialogHeader>
        {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p> : !r ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-amber-500" /> : (
          <div className="space-y-5">
            {r.session.description && <p className="text-sm text-slate-600 dark:text-slate-300">{r.session.description}</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Tile icon={Users} label="Alumnos que entraron" value={`${r.stats.students}${r.stats.members ? ` / ${r.stats.members}` : ''}`} hint={r.stats.attendanceRate !== null ? `${r.stats.attendanceRate}% de asistencia · ${r.stats.staff} del equipo` : `${r.stats.staff} del equipo`} />
              <Tile icon={TrendingUp} label="Pico de conectados" value={r.stats.peak} hint="Máximo a la vez" />
              <Tile icon={Timer} label="Minutos totales" value={fmtMin(r.stats.totalMinutes)} hint="Suma de todos" />
              <Tile icon={Clock} label="Promedio por alumno" value={fmtMin(r.stats.avgStudentMinutes)} />
              <Tile icon={Radio} label="Duración real" value={fmtMin(r.stats.actualMinutes)} hint={`Programada: ${fmtMin(r.stats.plannedMinutes)}`} />
              <Tile icon={CalendarRange} label="Abierta / cerrada" value={r.session.startedAt ? formatTime(r.session.startedAt) : '—'} hint={r.session.endedAt ? `Cerró ${formatTime(r.session.endedAt)}` : r.session.status === 'live' ? 'En curso' : ''} />
            </div>

            <section>
              <h3 className="mb-2 text-sm font-black">Asistentes ({r.attendees.length})</h3>
              {r.attendees.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-800/50">Nadie entró a esta clase.</p> : (
                <div className="overflow-x-auto rounded-2xl ring-1 ring-slate-100 dark:ring-slate-800">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
                      <tr><th className="px-3 py-2">Persona</th><th className="px-3 py-2">Entró</th><th className="px-3 py-2">Salió</th><th className="px-3 py-2">Minutos</th><th className="px-3 py-2 text-center">Conex.</th></tr>
                    </thead>
                    <tbody>
                      {r.attendees.map((a) => (
                        <tr key={a.userId} className="border-t border-slate-100 dark:border-slate-800">
                          <td className="px-3 py-2">
                            <p className="font-bold">{fullName(a.user)} {a.role !== 'student' && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">EQUIPO</span>}</p>
                            <p className="text-[11px] text-slate-500">{a.user.email}</p>
                          </td>
                          <td className="px-3 py-2 tnum">{formatTime(a.joinedAt)}</td>
                          <td className="px-3 py-2 tnum">{a.online ? <span className="font-bold text-emerald-600">Conectado</span> : a.leftAt ? formatTime(a.leftAt) : '—'}</td>
                          <td className="px-3 py-2">
                            <span className="flex items-center gap-2"><span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(a.minutes / maxMin) * 100}%` }} /></span><span className="tnum">{fmtMin(a.minutes)}</span></span>
                          </td>
                          <td className="px-3 py-2 text-center tnum">{a.connections}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {r.absent.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-black">No entraron ({r.absent.length})</h3>
                <div className="flex flex-wrap gap-1.5">
                  {r.absent.map((u) => <span key={u.id} title={u.email} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{fullName(u)}</span>)}
                </div>
              </section>
            )}

            <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {r.canDelete && r.session.status !== 'live'
                ? <Button variant="ghost" className="rounded-xl font-bold text-rose-600 hover:bg-rose-50" onClick={() => onDelete(r)}><Trash2 className="mr-1 h-4 w-4" />Eliminar clase</Button>
                : <span />}
              <Button variant="outline" className="rounded-xl font-bold" onClick={exportCsv}><Download className="mr-1 h-4 w-4" />Exportar asistencia</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
