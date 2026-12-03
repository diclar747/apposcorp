import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, GraduationCap, Radio, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TONE_CLASS, formatDay, formatTime, fullName, relativeFromNow, SESSION_STATUS, type ClassSession, type Tone } from '@/lib/academy';

// Piezas visuales de la Academia: azul marino + dorado, tarjetas grandes y redondeadas (mismo lenguaje que Ingenio).

export function AcademyHero({ eyebrow, title, subtitle, children, aside }: { eyebrow: string; title: ReactNode; subtitle?: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-3xl sm:rounded-[2rem] bg-gradient-to-br from-[#0b1b3a] via-[#122a55] to-[#0a1120] text-white shadow-2xl">
      <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-amber-400/15 blur-3xl" />
      <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-indigo-500/15 blur-3xl" />
      <div className="relative z-10 flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-3">
          <p className="text-[11px] sm:text-xs font-black uppercase tracking-[0.22em] text-amber-300/90">{eyebrow}</p>
          <h1 className="text-[clamp(1.6rem,6vw,2.4rem)] font-black leading-tight tracking-tight">{title}</h1>
          {subtitle && <div className="max-w-2xl text-sm sm:text-base text-slate-300">{subtitle}</div>}
          {children && <div className="flex flex-wrap gap-3 pt-1">{children}</div>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
    </section>
  );
}

export function StatTile({ icon: Icon, label, value, hint, accent = 'amber' }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; accent?: 'amber' | 'emerald' | 'sky' | 'rose' | 'indigo' }) {
  const tint = {
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
    indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
  }[accent];
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tint)}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p>
        <p className="truncate text-xl font-black text-slate-900 tnum dark:text-white">{value}</p>
        {hint && <p className="truncate text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

export function Panel({ title, icon: Icon, action, children, className }: { title?: ReactNode; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="flex min-w-0 items-center gap-2 truncate text-base font-black text-slate-900 dark:text-white">
            {Icon && <Icon className="h-5 w-5 shrink-0 text-amber-500" />}
            {title}
          </h2>
          {action}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function EmptyState({ icon: Icon = GraduationCap, title, text, action }: { icon?: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-slate-200 px-6 py-10 text-center dark:border-slate-800">
      <Icon className="h-10 w-10 text-amber-500" />
      <p className="text-base font-black text-slate-900 dark:text-white">{title}</p>
      {text && <p className="max-w-md text-sm text-slate-500">{text}</p>}
      {action}
    </div>
  );
}

export function StatusPill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold', TONE_CLASS[tone])}>
      {tone === 'live' && <Radio className="h-3 w-3 animate-pulse" />}
      {label}
    </span>
  );
}

export function ClassroomCover({ src, name, className }: { src?: string | null; name: string; className?: string }) {
  if (src) return <img src={src} alt={name} className={cn('h-full w-full object-cover', className)} />;
  return (
    <div className={cn('flex h-full w-full items-center justify-center bg-gradient-to-br from-[#122a55] to-[#0a1120]', className)}>
      <GraduationCap className="h-10 w-10 text-amber-400/80" />
    </div>
  );
}

export function SessionRow({ session, action, showClassroom = true }: { session: ClassSession; action?: ReactNode; showClassroom?: boolean }) {
  const status = SESSION_STATUS[session.status] ?? SESSION_STATUS.scheduled;
  const [now] = useState(() => Date.now());
  const upcoming = session.status === 'scheduled' && new Date(session.startsAt).getTime() > now;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
      <div className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-white py-1.5 text-center shadow-sm dark:bg-slate-900">
        <span className="text-[10px] font-black uppercase text-amber-600">{formatDay(session.startsAt).split(' ')[0]}</span>
        <span className="text-sm font-black text-slate-900 tnum dark:text-white">{formatTime(session.startsAt)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-slate-900 dark:text-white">{session.title}</p>
        <p className="truncate text-xs text-slate-500">
          {formatDay(session.startsAt)} · {formatTime(session.startsAt)}–{formatTime(session.endsAt)}
          {showClassroom && session.classroom ? ` · ${session.classroom.name}` : ''}
          {session.host ? ` · ${fullName(session.host)}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <StatusPill label={upcoming ? relativeFromNow(session.startsAt, now) : status.label} tone={upcoming ? 'info' : status.tone} />
        {action}
      </div>
    </div>
  );
}

export function NextSessionCard({ session, action, emptyText }: { session?: ClassSession | null; action?: ReactNode; emptyText: string }) {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 to-amber-600 p-5 text-amber-950 shadow-xl shadow-amber-500/20">
      <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/20 blur-2xl" />
      <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest">
        <CalendarClock className="h-4 w-4" /> Próxima clase
      </p>
      {session ? (
        <>
          <p className="mt-2 line-clamp-2 text-xl font-black leading-tight">{session.title}</p>
          <p className="mt-1 text-sm font-semibold">
            {formatDay(session.startsAt)} · {formatTime(session.startsAt)} {session.classroom ? `· ${session.classroom.name}` : ''}
          </p>
          <p className="mt-1 text-xs font-bold opacity-80">{session.status === 'live' ? 'En vivo ahora' : relativeFromNow(session.startsAt)}</p>
          {action && <div className="mt-4">{action}</div>}
        </>
      ) : (
        <p className="mt-2 text-sm font-semibold">{emptyText}</p>
      )}
    </div>
  );
}

export function ProgressRing({ value, size = 72, label }: { value: number; size?: number; label?: string }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeWidth="8" fill="none" className="text-white/15" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeWidth="8" fill="none" strokeLinecap="round" className="text-amber-400" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-black tnum">{Math.round(v)}%</span>
        {label && <span className="text-[9px] uppercase tracking-wider opacity-70">{label}</span>}
      </div>
    </div>
  );
}

/**
 * Botón de la clase en vivo. Docente/admin: "Iniciar clase" desde 30 min antes hasta 2 h después del fin.
 * Alumno: "Entrar en vivo" solo cuando el docente ya la abrió.
 */
export function LiveJoinButton({ session, asHost = false, size = 'sm' }: { session: ClassSession; asHost?: boolean; size?: 'sm' | 'lg' }) {
  const [now] = useState(() => Date.now());
  const start = new Date(session.startsAt).getTime();
  const end = new Date(session.endsAt).getTime();
  const live = session.status === 'live';
  const canStart = asHost && session.status === 'scheduled' && now >= start - 30 * 60 * 1000 && now <= end + 2 * 60 * 60 * 1000;
  if (!live && !canStart) return null;
  return (
    <Link
      to={`/vivo/${session.id}`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl font-black text-white shadow-lg transition',
        live ? 'bg-red-600 shadow-red-600/30 hover:bg-red-500' : 'bg-[#0b1b3a] hover:bg-[#122a55]',
        size === 'lg' ? 'h-11 px-5 text-sm' : 'h-8 px-3 text-xs',
      )}
    >
      <Radio className={cn('h-4 w-4', live && 'animate-pulse')} />
      {live ? (asHost ? 'Volver a la sala' : 'Entrar en vivo') : 'Iniciar clase'}
    </Link>
  );
}
