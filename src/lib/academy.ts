// Academia Digital: etiquetas en español, tipos y formatos compartidos por los paneles de admin, capacitador y alumno.

export const TZ = 'America/Asuncion';

export interface UserCard { id: string; firstName: string; lastName: string; email: string; avatar?: string | null }

export interface Classroom {
  id: string; name: string; slug: string; description: string; coverImage?: string | null; category: string; objectives: string[];
  maxEnrolled: number; maxLive: number; staffCountsCapacity?: boolean; modality: string; access: string; eligibility: string;
  price: number; period: string; startsAt?: string | null; endsAt?: string | null; timezone: string; scheduleNote?: string | null;
  status: string; waitlistEnabled: boolean; recordingsEnabled?: boolean; accessCode?: string | null; requireApproval?: boolean;
  seats?: number; isFull?: boolean; waitlist?: number; myStatus?: string | null; coveredByMembership?: boolean;
}

export interface ClassSession {
  id: string; classroomId: string; title: string; description?: string | null; startsAt: string; endsAt: string; status: string;
  hostId?: string | null; host?: UserCard | null; classroom?: { id: string; name: string; coverImage?: string | null };
  _count?: { attendances: number };
}

export interface Plan {
  id: string; name: string; description?: string | null; benefits: string[]; price: number; period: string;
  includesAllClassrooms: boolean; classroomIds: string[]; eligibility: string; isActive: boolean; order: number;
  eligible?: boolean; eligibilityError?: string | null; _count?: { memberships: number };
}

export interface Membership {
  id: string; userId: string; planId: string; status: string; amount: number; paidAmount: number; paymentMethod?: string | null;
  receipts?: { url: string; date: string }[] | null; startsAt?: string | null; expiresAt?: string | null; createdAt: string;
  plan?: Plan; user?: UserCard; notes?: string | null;
}

export const CLASSROOM_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Borrador', tone: 'muted' },
  published: { label: 'Publicada', tone: 'good' },
  paused: { label: 'Pausada', tone: 'warn' },
  closed: { label: 'Cerrada', tone: 'bad' },
};

export const SESSION_STATUS: Record<string, { label: string; tone: Tone }> = {
  scheduled: { label: 'Programada', tone: 'info' },
  live: { label: 'En vivo', tone: 'live' },
  ended: { label: 'Finalizada', tone: 'muted' },
  cancelled: { label: 'Cancelada', tone: 'bad' },
};

export const MEMBERSHIP_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending_approval: { label: 'En revisión', tone: 'warn' },
  active: { label: 'Activa', tone: 'good' },
  expired: { label: 'Vencida', tone: 'bad' },
  suspended: { label: 'Suspendida', tone: 'bad' },
  cancelled: { label: 'Reemplazada', tone: 'muted' },
  rejected: { label: 'Rechazada', tone: 'bad' },
};

export const ENROLLMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: 'Inscripto', tone: 'good' },
  waitlist: { label: 'Lista de espera', tone: 'warn' },
  requested: { label: 'Esperando aprobación', tone: 'warn' },
  pending_approval: { label: 'Pago en revisión', tone: 'warn' },
  pending_payment: { label: 'Lugar reservado: falta pagar', tone: 'info' },
  removed: { label: 'Retirado', tone: 'muted' },
};

export const STAFF_STATE: Record<string, { label: string; tone: Tone }> = {
  active: { label: 'Vigente', tone: 'good' },
  expired: { label: 'Vencido', tone: 'bad' },
  suspended: { label: 'Suspendido', tone: 'bad' },
  scheduled: { label: 'Comienza pronto', tone: 'info' },
  none: { label: 'Sin habilitar', tone: 'muted' },
  admin: { label: 'Administrador', tone: 'info' },
};

export const STAFF_TITLE_LABEL: Record<string, string> = {
  coordinator: 'Coordinador académico',
  teacher: 'Docente',
  moderator: 'Moderador',
  instructor: 'Instructor asociado',
};

export const CLASSROOM_ROLE_LABEL: Record<string, string> = { coordinator: 'Coordinador', teacher: 'Docente', moderator: 'Moderador' };

export const MODALITY_LABEL: Record<string, string> = { live: 'En vivo', on_demand: 'Bajo demanda', hybrid: 'Híbrida', permanent: 'Permanente' };

export const ACCESS_LABEL: Record<string, string> = {
  membership: 'Incluida en membresía',
  purchase: 'Compra individual',
  invite: 'Por invitación',
  private: 'Privada',
  free: 'Gratis',
};

export const ELIGIBILITY_LABEL: Record<string, string> = {
  any: 'Cualquier cuenta OSCORP',
  ingenio: 'Con Ingenio Millonario activo',
  graduate: 'Solo egresados',
};

export const PERIOD_LABEL: Record<string, string> = {
  once: 'Pago único',
  monthly: 'Mensual',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
};
export const PERIOD_SHORT: Record<string, string> = { once: '', monthly: '/mes', quarterly: '/trimestre', semiannual: '/semestre', annual: '/año' };

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted' | 'live';
export const TONE_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  bad: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  info: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  muted: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
  live: 'bg-red-600 text-white',
};

export const fullName = (u?: { firstName?: string; lastName?: string } | null) => (u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() : '');

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-PY', { timeZone: TZ, ...opts });
export const formatDay = (d: string | Date) => fmt({ weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(d));
export const formatDate = (d: string | Date) => fmt({ day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(d));
export const formatTime = (d: string | Date) => fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));
export const formatDateTime = (d: string | Date) => `${formatDay(d)} · ${formatTime(d)}`;

/** "en 2 h", "en 3 días", "ahora" */
export const relativeFromNow = (d: string | Date, now = Date.now()) => {
  const diff = new Date(d).getTime() - now;
  const min = Math.round(diff / 60000);
  if (min <= 0) return 'ahora';
  if (min < 60) return `en ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `en ${h} h`;
  const days = Math.round(h / 24);
  return `en ${days} día${days === 1 ? '' : 's'}`;
};

/** Valor para <input type="datetime-local"> en hora de Paraguay */
export const toLocalInput = (d: string | Date) => {
  const parts = fmt({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`;
};

/** De <input type="datetime-local"> (hora de Paraguay) a ISO. Paraguay es UTC−3 todo el año. */
export const fromLocalInput = (v: string) => new Date(`${v}:00-03:00`).toISOString();

export const daysLeft = (d?: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000) : null);
