import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarClock, Users, Radio, Clock, Loader2, CheckCircle2, Hourglass, KeyRound, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { useAuthStore } from '@/stores';
import { CLASSROOM_ROLE_LABEL, MODALITY_LABEL, formatDate, formatDay, formatTime, fullName } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ClassroomCover } from '@/components/academy/AcademyUI';

// Enlace para compartir el aula (oscorp.com.py/aula/CODIGO), como una invitación de Meet:
// muestra el aula, el horario y las próximas clases, y permite pedir acceso (o entrar directo).

interface Preview {
  id: string; name: string; description: string; coverImage?: string | null; category: string; modality: string;
  scheduleNote?: string | null; startsAt?: string | null; endsAt?: string | null; maxEnrolled: number; maxLive: number;
  requireApproval: boolean; paused: boolean; seats: number; isFull: boolean;
  staff: { role: string; user: { firstName: string; lastName: string; avatar?: string | null } }[];
  sessions: { id: string; title: string; startsAt: string; endsAt: string; status: string }[];
  myRole: string | null; myStatus: string | null;
}

export default function AulaJoin() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [c, setC] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');

  const prevStatus = useRef<string | null>(null);

  const load = useCallback(() => {
    academyApi.student.byCode(code).then((data: Preview) => {
      const wasWaiting = prevStatus.current === 'requested';
      prevStatus.current = data.myRole ? 'member' : data.myStatus;
      setError('');
      setC(data);
      if (wasWaiting && data.myRole) {
        // Como en Meet: al admitirlo, si la clase está en vivo entra directo
        const liveNow = data.sessions.find((s) => s.status === 'live');
        toast.success(liveNow ? '¡Te admitieron! Entrando a la clase en vivo…' : '¡Te admitieron! Ya estás en el aula.');
        if (liveNow) navigate(`/vivo/${liveNow.id}`);
      } else if (wasWaiting && data.myStatus === 'removed') {
        toast.error('No se aprobó tu ingreso a esta aula.');
      }
    }).catch((e) => { setC(null); setError(e instanceof Error ? e.message : 'No se pudo abrir el aula'); });
  }, [code, navigate]);
  useEffect(() => { load(); }, [load]);

  // Mientras espera que lo admitan: se entera al instante (tiempo real) y, de respaldo, consulta cada 6 s
  const waitingApproval = !!c && !c.myRole && c.myStatus === 'requested';
  const classroomId = c?.id;
  useEffect(() => {
    if (!waitingApproval || !classroomId) return;
    let socket: Socket | null = null;
    let disposed = false;
    const onUpdate = (p: { classroomId?: string }) => { if (p?.classroomId === classroomId) load(); };
    import('@/lib/realtime').then(({ getRealtime }) => {
      if (disposed) return;
      socket = getRealtime();
      socket?.on('access:update', onUpdate);
    }).catch(() => {});
    const timer = setInterval(load, 6000);
    return () => { disposed = true; clearInterval(timer); socket?.off('access:update', onUpdate); };
  }, [waitingApproval, classroomId, load]);

  const request = async () => {
    setBusy(true);
    try {
      const r = await academyApi.student.requestByCode(code);
      if (r.status === 'active') { toast.success('¡Listo! Ya estás en el aula'); navigate(`/ingenio/aula/${r.classroomId}`); return; }
      toast.success(r.status === 'requested' ? 'Pedido enviado. Te avisamos cuando te admitan.' : r.status === 'waitlist' ? 'El aula está completa: quedaste en lista de espera.' : 'Pedido registrado');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo enviar el pedido');
    } finally {
      setBusy(false);
    }
  };

  const member = !!c?.myRole;
  const live = c?.sessions.find((s) => s.status === 'live');
  const teacher = c?.staff.find((s) => s.role === 'teacher') ?? c?.staff[0];

  return (
    <div className="min-h-screen-safe bg-gradient-to-br from-[#0b1b3a] via-[#122a55] to-[#060d1d] px-4 py-8 text-white">
      <div className="mx-auto max-w-3xl space-y-5">
        <Link to="/" className="flex items-center gap-2">
          <img src="/icons/icon-192x192.png" alt="OSCORP" className="h-9 w-9 rounded-xl" />
          <span><span className="block text-lg font-black leading-none">Academia OSCORP</span><span className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Ingenio Millonario</span></span>
        </Link>

        {error ? (
          <div className="space-y-4 rounded-3xl bg-white/5 p-8 text-center ring-1 ring-white/10">
            <KeyRound className="mx-auto h-10 w-10 text-amber-400" />
            <p className="text-xl font-black">No encontramos esa aula</p>
            <p className="text-sm text-slate-300">{error}</p>
            <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) navigate(`/aula/${typed.trim().toUpperCase()}`); }} className="mx-auto flex max-w-xs gap-2">
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Código, ej. FIN-7K3Q" className="h-11 rounded-xl border-white/20 bg-white/10 font-mono uppercase text-white placeholder:text-slate-400" />
              <Button type="submit" className="h-11 rounded-xl bg-amber-400 font-black text-amber-950 hover:bg-amber-300">Ir</Button>
            </form>
          </div>
        ) : !c ? (
          <div className="flex justify-center p-16"><Loader2 className="h-8 w-8 animate-spin text-amber-400" /></div>
        ) : (
          <>
            <section className="overflow-hidden rounded-3xl bg-white/5 ring-1 ring-white/10">
              <div className="relative h-44 sm:h-56"><ClassroomCover src={c.coverImage} name={c.name} />
                {live && <span className="absolute left-4 top-4 flex items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-black"><Radio className="h-3.5 w-3.5 animate-pulse" />Clase en vivo ahora</span>}
              </div>
              <div className="space-y-3 p-6">
                <p className="text-xs font-black uppercase tracking-widest text-amber-300">Te invitaron a un aula · {c.category} · {MODALITY_LABEL[c.modality]}</p>
                <h1 className="text-[clamp(1.6rem,6vw,2.4rem)] font-black leading-tight">{c.name}</h1>
                {c.description && <p className="text-sm text-slate-300">{c.description}</p>}
                <div className="flex flex-wrap gap-2 text-xs">
                  {teacher && <span className="rounded-full bg-white/10 px-3 py-1">{CLASSROOM_ROLE_LABEL[teacher.role] ?? 'Docente'}: {fullName(teacher.user)}</span>}
                  {c.scheduleNote && <span className="rounded-full bg-white/10 px-3 py-1"><Clock className="mr-1 inline h-3.5 w-3.5" />{c.scheduleNote}</span>}
                  {c.startsAt && <span className="rounded-full bg-white/10 px-3 py-1">Desde {formatDate(c.startsAt)}{c.endsAt ? ` hasta ${formatDate(c.endsAt)}` : ''}</span>}
                  <span className="rounded-full bg-white/10 px-3 py-1"><Users className="mr-1 inline h-3.5 w-3.5" />{c.seats}/{c.maxEnrolled} inscriptos</span>
                  <span className="rounded-full bg-white/10 px-3 py-1"><Radio className="mr-1 inline h-3.5 w-3.5" />Hasta {c.maxLive} en vivo</span>
                </div>

                <div className="pt-3">
                  {member ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1.5 text-sm font-bold text-emerald-300"><CheckCircle2 className="h-5 w-5" />Ya estás en esta aula</span>
                      {live && <Button asChild className="h-12 rounded-xl bg-red-600 px-6 font-black hover:bg-red-500"><Link to={`/vivo/${live.id}`}><Radio className="mr-2 h-4 w-4" />Entrar a la clase en vivo</Link></Button>}
                      <Button asChild className="h-12 rounded-xl bg-amber-400 px-6 font-black text-amber-950 hover:bg-amber-300"><Link to={`/ingenio/aula/${c.id}`}>Ir al aula <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
                    </div>
                  ) : c.myStatus === 'requested' ? (
                    <div className="flex items-start gap-3 rounded-2xl bg-amber-400/15 p-4 text-amber-100">
                      <Hourglass className="mt-0.5 h-5 w-5 shrink-0 animate-pulse" />
                      <div className="space-y-1 text-sm">
                        <p><b>Pedido enviado. Esperando que te admitan…</b></p>
                        <p>{live
                          ? 'Hay una clase en vivo: el docente ya ve tu pedido en la pantalla de la clase. Quedate en esta página y apenas te admita entrás directo.'
                          : 'El docente o el administrador ya ve tu pedido. Quedate en esta página (se actualiza sola) o volvé después: te llega un aviso cuando te aprueben.'}</p>
                      </div>
                      <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin opacity-70" />
                    </div>
                  ) : c.myStatus === 'waitlist' ? (
                    <p className="rounded-2xl bg-white/10 p-4 text-sm">Estás en la <b>lista de espera</b>. Te avisamos cuando se libere un lugar.</p>
                  ) : c.paused ? (
                    <p className="rounded-2xl bg-white/10 p-4 text-sm">El aula está pausada por ahora.</p>
                  ) : (
                    <div className="space-y-2">
                      <Button onClick={request} disabled={busy} className="h-12 rounded-xl bg-amber-400 px-8 text-base font-black text-amber-950 hover:bg-amber-300">
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {c.requireApproval ? 'Pedir acceso al aula' : 'Entrar al aula'}
                      </Button>
                      <p className="text-xs text-slate-400">
                        {c.requireApproval ? 'Como en una reunión: el docente o el administrador te admite.' : 'Quedás inscripto al instante.'}
                        {user ? ` Entrás como ${user.firstName}.` : ''}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
              <h2 className="mb-3 flex items-center gap-2 font-black"><CalendarClock className="h-5 w-5 text-amber-400" />Próximas clases</h2>
              {c.sessions.length === 0 ? <p className="text-sm text-slate-400">Todavía no hay clases programadas. Te avisamos cuando el docente las agende.</p> : (
                <ul className="space-y-2">
                  {c.sessions.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
                      <div className="w-16 shrink-0 rounded-xl bg-white/10 py-1.5 text-center"><p className="text-[10px] font-black uppercase text-amber-300">{formatDay(s.startsAt).split(' ')[0]}</p><p className="text-sm font-black tnum">{formatTime(s.startsAt)}</p></div>
                      <div className="min-w-0 flex-1"><p className="truncate font-bold">{s.title}</p><p className="text-xs text-slate-400">{formatDay(s.startsAt)} · {formatTime(s.startsAt)}–{formatTime(s.endsAt)} (hora de Paraguay)</p></div>
                      {s.status === 'live' && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black">EN VIVO</span>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-slate-400">Una vez adentro te llegan avisos 30 minutos antes de cada clase y cuando el docente la abre.</p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
