import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CalendarClock, Users, Radio, Lock, Target, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import {
  ACCESS_LABEL, CLASSROOM_ROLE_LABEL, ELIGIBILITY_LABEL, ENROLLMENT_STATUS, MODALITY_LABEL, PERIOD_LABEL, PERIOD_SHORT, formatDate, fullName,
  type ClassSession, type Classroom, type UserCard,
} from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { AulaNav } from '@/components/academy/AulaNav';
import { ClassroomCover, EmptyState, LiveJoinButton, Panel, SessionRow, StatusPill } from '@/components/academy/AcademyUI';
import { PayDialog } from '@/components/academy/AcademyDialogs';
import { ClassroomChat } from '@/components/academy/ClassroomChat';
import { LibraryPanel } from '@/components/academy/LibraryPanel';
import { useAuthStore } from '@/stores';

type Detail = Classroom & {
  staff: { role: string; user: UserCard }[];
  sessions?: ClassSession[] | false;
  myRole: 'admin' | 'staff' | 'member' | null;
  myEnrollment: { status: string; expiresAt?: string | null } | null;
};

export default function AulaClassroom() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [c, setC] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  const load = useCallback(() => { academyApi.student.classroom(id).then(setC).catch((e) => setError(e.message || 'No se pudo cargar')); }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <EmptyState title="Aula no disponible" text={error} action={<Button asChild variant="outline"><Link to="/ingenio/aula/catalogo">Ver catálogo</Link></Button>} />;
  if (!c) return <div className="p-8 text-slate-500 animate-pulse">Cargando aula...</div>;

  const hasAccess = !!c.myRole;
  const en = c.myEnrollment && c.myEnrollment.status !== 'removed' ? c.myEnrollment : null;
  const paid = c.access === 'purchase' && c.price > 0;
  const sessions = Array.isArray(c.sessions) ? c.sessions : [];
  // Una clase finalizada pasa al historial aunque no haya llegado su hora de fin
  const upcoming = sessions.filter((s) => s.status !== 'ended' && new Date(s.endsAt) > new Date());
  const past = sessions.filter((s) => !upcoming.includes(s)).reverse();

  const join = async () => {
    if (paid && (!en || en.status === 'pending_payment')) { setPayOpen(true); return; }
    setBusy(true);
    try {
      const r = await academyApi.student.join(c.id);
      toast.success(r.message || (r.status === 'waitlist' ? 'Quedaste en la lista de espera' : '¡Ya estás inscripto!'));
      load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo inscribir';
      if (msg.includes('membresía')) { toast.error(msg); navigate('/ingenio/aula/membresia'); } else toast.error(msg);
    } finally { setBusy(false); }
  };
  const leave = async () => {
    if (!confirm('¿Salir del aula? Tu lugar puede pasar a la lista de espera.')) return;
    try { await academyApi.student.leave(c.id); toast.success('Saliste del aula'); load(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); }
  };

  return (
    <div className="space-y-5">
      <Link to="/ingenio/aula" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Aula Virtual</Link>
      <AulaNav />

      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1b3a] via-[#122a55] to-[#0a1120] text-white shadow-2xl">
        <div className="grid grid-cols-1 md:grid-cols-[320px_1fr]">
          <div className="h-48 md:h-full"><ClassroomCover src={c.coverImage} name={c.name} /></div>
          <div className="space-y-3 p-6">
            <p className="text-xs font-black uppercase tracking-widest text-amber-300">{c.category} · {MODALITY_LABEL[c.modality]}</p>
            <h1 className="text-[clamp(1.5rem,5vw,2.2rem)] font-black leading-tight">{c.name}</h1>
            {c.description && <p className="text-sm text-slate-300">{c.description}</p>}
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-white/10 px-3 py-1"><Users className="mr-1 inline h-3.5 w-3.5" />{c.seats}/{c.maxEnrolled} inscriptos</span>
              <span className="rounded-full bg-white/10 px-3 py-1"><Radio className="mr-1 inline h-3.5 w-3.5" />Hasta {c.maxLive} en vivo</span>
              {c.scheduleNote && <span className="rounded-full bg-white/10 px-3 py-1"><CalendarClock className="mr-1 inline h-3.5 w-3.5" />{c.scheduleNote}</span>}
              {c.startsAt && <span className="rounded-full bg-white/10 px-3 py-1">Desde {formatDate(c.startsAt)}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {hasAccess ? (
                <>
                  <StatusPill label={c.myRole === 'member' ? 'Estás inscripto' : 'Sos parte del equipo'} tone="good" />
                  {c.myRole === 'member' && <button onClick={leave} className="text-xs font-bold text-slate-300 underline">Salir del aula</button>}
                </>
              ) : en && en.status !== 'pending_payment' ? (
                <StatusPill label={ENROLLMENT_STATUS[en.status]?.label ?? en.status} tone={ENROLLMENT_STATUS[en.status]?.tone ?? 'info'} />
              ) : (
                <Button onClick={join} disabled={busy} className="h-12 rounded-xl bg-amber-400 px-6 font-black text-amber-950 hover:bg-amber-300">
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {en?.status === 'pending_payment' ? 'Completar pago' : c.isFull ? 'Anotarme en lista de espera' : paid ? `Inscribirme · ${formatCurrency(c.price)}${PERIOD_SHORT[c.period]}` : c.access === 'membership' ? 'Entrar con mi membresía' : 'Inscribirme gratis'}
                </Button>
              )}
              {!hasAccess && en?.status === 'active' && <p className="text-sm text-amber-200">Tu acceso está pausado: renová tu membresía para volver a entrar.</p>}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {hasAccess ? (
            <>
              <Panel title="Próximas clases" icon={CalendarClock}>
                {upcoming.length === 0 ? <p className="text-sm text-slate-500">El docente todavía no programó clases.</p> : (
                  <div className="space-y-2">{upcoming.map((s) => <SessionRow key={s.id} session={s} showClassroom={false} action={<LiveJoinButton session={s} asHost={c.myRole !== 'member'} />} />)}</div>
                )}
                <p className="mt-3 text-xs text-slate-500">Vas a recibir un aviso antes de cada clase. La sala en vivo se abre desde acá.</p>
              </Panel>
              <ClassroomChat classroomId={c.id} myId={user?.id ?? ''} isStaff={c.myRole !== 'member'} canModerate={c.myRole === 'admin'} />
              <Panel title="Materiales del aula" icon={Target}><LibraryPanel classroomId={c.id} /></Panel>
              {past.length > 0 && <Panel title="Clases anteriores" icon={Radio}><div className="space-y-2">{past.slice(0, 10).map((s) => <SessionRow key={s.id} session={s} showClassroom={false} />)}</div></Panel>}
            </>
          ) : (
            <Panel title="Contenido del aula" icon={Lock}>
              <p className="text-sm text-slate-500">Las clases, el chat y los materiales se habilitan al inscribirte.</p>
            </Panel>
          )}
          {c.objectives.length > 0 && (
            <Panel title="Qué vas a lograr" icon={Target}>
              <ul className="space-y-2">{c.objectives.map((o) => <li key={o} className="flex gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{o}</li>)}</ul>
            </Panel>
          )}
        </div>
        <div className="space-y-5">
          <Panel title="Capacitadores" icon={Users}>
            {c.staff.length === 0 ? <p className="text-sm text-slate-500">Por asignar.</p> : (
              <ul className="space-y-2">
                {c.staff.map((s) => (
                  <li key={s.user.id} className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-[#0b1b3a] font-black text-amber-300">{s.user.avatar ? <img src={s.user.avatar} alt="" className="h-full w-full object-cover" /> : s.user.firstName?.[0]}</div>
                    <span><span className="block text-sm font-bold">{fullName(s.user)}</span><span className="text-xs text-slate-500">{CLASSROOM_ROLE_LABEL[s.role] ?? s.role}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Condiciones">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Acceso</dt><dd className="text-right font-bold">{ACCESS_LABEL[c.access]}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Quién puede entrar</dt><dd className="text-right font-bold">{ELIGIBILITY_LABEL[c.eligibility]}</dd></div>
              {paid && <div className="flex justify-between gap-3"><dt className="text-slate-500">Precio</dt><dd className="text-right font-bold">{formatCurrency(c.price)} · {PERIOD_LABEL[c.period]}</dd></div>}
              {en?.expiresAt && <div className="flex justify-between gap-3"><dt className="text-slate-500">Tu acceso vence</dt><dd className="text-right font-bold">{formatDate(en.expiresAt)}</dd></div>}
            </dl>
          </Panel>
        </div>
      </div>

      <PayDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        title={`Inscripción: ${c.name}`}
        amount={c.price}
        periodLabel={PERIOD_LABEL[c.period]}
        onPay={async (method, receipt) => {
          await academyApi.student.join(c.id, { method, receipt });
          toast.success(method === 'WALLET' ? '¡Listo! Ya estás inscripto.' : 'Comprobante enviado. Te avisamos cuando se apruebe.');
          load();
        }}
      />
    </div>
  );
}
