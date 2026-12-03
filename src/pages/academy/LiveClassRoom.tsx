import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Room, RoomEvent, Track, ConnectionState, type Participant, type RemoteParticipant, type TrackPublication,
} from 'livekit-client';
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorOff, Hand, MessageSquare, Users, PhoneOff, Radio, Loader2, Send, X, VolumeX, UserMinus, Power, UserCheck, UserX, DoorOpen, Smile,
} from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { useAccessRequests, type AccessRequestRow } from '@/hooks/useAccessRequests';
import { EmojiPicker } from '@/components/academy/EmojiPicker';

// Sala de clase en vivo de OSCORP: video por el servidor propio (LiveKit autoalojado), interfaz 100 % nuestra.
// El chat de la videollamada viaja por el canal de datos de la sala y no se guarda (el chat del aula es otro).

interface JoinInfo {
  token: string; url: string; isHost: boolean; maxLive: number; canAdmit?: boolean;
  session: { id: string; title: string; startsAt: string; endsAt: string; classroomId: string; classroomName: string };
}
interface ChatMsg { id: string; from: string; name: string; text: string; at: number }

const enc = new TextEncoder();
const dec = new TextDecoder();
const roleOf = (p: Participant): string => {
  try { return JSON.parse(p.metadata || '{}').role ?? 'student'; } catch { return 'student'; }
};
const initials = (name: string) => name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';

export default function LiveClassRoom() {
  const { sessionId = '' } = useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [, setTick] = useState(0);
  const [panel, setPanel] = useState<'chat' | 'people' | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [unread, setUnread] = useState(0);
  const [hands, setHands] = useState<Record<string, boolean>>({});
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [wantMic, setWantMic] = useState(true);
  const [wantCam, setWantCam] = useState(true);
  const panelRef = useRef(panel);
  panelRef.current = panel;

  const rerender = useCallback(() => setTick((t) => t + 1), []);

  // Sala de espera (como Meet): quien puede admitir ve al instante a quien pidió entrar con el enlace
  const lobby = useAccessRequests(info?.canAdmit ? info.session.classroomId : null, (name) => {
    toast(`${name || 'Alguien'} quiere entrar a la clase`, { icon: '🚪' });
  });
  const waiting = lobby.data?.requests ?? [];
  const [admitting, setAdmitting] = useState<string | null>(null);
  const actOnRequest = async (r: AccessRequestRow, action: 'admit' | 'reject', ignoreCapacity = false) => {
    setAdmitting(r.id);
    try {
      await lobby.resolve(r.id, action, ignoreCapacity);
      toast.success(action === 'admit' ? `${r.user.firstName} admitido: ya puede entrar` : `Pedido de ${r.user.firstName} rechazado`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo resolver el pedido');
    } finally {
      setAdmitting(null);
    }
  };

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // Salir prolijo: desconectar y registrar la salida
  useEffect(() => () => { room?.disconnect(); }, [room]);
  useEffect(() => {
    const onUnload = () => {
      const token = localStorage.getItem('oscorp-token') || sessionStorage.getItem('oscorp-token');
      if (token) fetch(`/api/academy/live/sessions/${sessionId}/leave`, { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${token}` } });
    };
    window.addEventListener('pagehide', onUnload);
    return () => window.removeEventListener('pagehide', onUnload);
  }, [sessionId]);

  const join = async () => {
    setJoining(true);
    setError('');
    try {
      const data: JoinInfo = await academyApi.live.join(sessionId);
      const r = new Room({ adaptiveStream: true, dynacast: true });
      const events = [
        RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
        RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
        RoomEvent.ActiveSpeakersChanged, RoomEvent.ConnectionStateChanged, RoomEvent.ParticipantMetadataChanged,
      ];
      events.forEach((ev) => r.on(ev, rerender));
      r.on(RoomEvent.DataReceived, (payload, participant) => {
        try {
          const msg = JSON.parse(dec.decode(payload));
          const from = participant?.identity ?? '';
          const name = participant?.name || 'Participante';
          if (msg.type === 'chat' && typeof msg.text === 'string') {
            setMessages((m) => [...m.slice(-199), { id: `${from}-${msg.at}`, from, name, text: msg.text.slice(0, 1000), at: msg.at ?? Date.now() }]);
            if (panelRef.current !== 'chat') setUnread((u) => u + 1);
          } else if (msg.type === 'hand') {
            const who = typeof msg.identity === 'string' && roleOf(participant!) === 'host' ? msg.identity : from;
            setHands((h) => ({ ...h, [who]: !!msg.raised }));
            if (msg.raised && data.isHost) toast(`${name} levantó la mano`);
          }
        } catch { /* mensaje inválido */ }
      });
      r.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => setHands((h) => ({ ...h, [p.identity]: false })));
      r.on(RoomEvent.Disconnected, () => {
        academyApi.live.leave(sessionId).catch(() => {});
        toast('Saliste de la clase');
        navigate(data.isHost ? `/capacitador/aulas/${data.session.classroomId}` : `/ingenio/aula/${data.session.classroomId}`);
      });
      await r.connect(data.url, data.token);
      await r.localParticipant.setMicrophoneEnabled(wantMic).catch(() => toast.error('No se pudo usar el micrófono'));
      await r.localParticipant.setCameraEnabled(wantCam).catch(() => toast.error('No se pudo usar la cámara'));
      setInfo(data);
      setRoom(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo entrar a la clase');
    } finally {
      setJoining(false);
    }
  };

  const send = (obj: unknown) => room?.localParticipant.publishData(enc.encode(JSON.stringify(obj)), { reliable: true });

  const me = room?.localParticipant;
  // Se recalcula en cada render (los eventos de la sala fuerzan el render)
  const participants: Participant[] = room ? [room.localParticipant, ...Array.from(room.remoteParticipants.values())] : [];

  // Escenario: pantalla compartida > docente con cámara > quien habla
  const screen = participants.map((p) => ({ p, pub: p.getTrackPublication(Track.Source.ScreenShare) })).find((x) => x.pub?.track && !x.pub.isMuted);
  const host = participants.find((p) => roleOf(p) === 'host');
  const speaker = room?.activeSpeakers?.[0];
  const stageParticipant = screen ? screen.p : host ?? speaker ?? participants[0];
  const stageSource = screen ? Track.Source.ScreenShare : Track.Source.Camera;

  if (!room || !info) {
    return (
      <div className="flex min-h-screen-safe items-center justify-center bg-gradient-to-br from-[#0b1b3a] via-[#122a55] to-[#0a1120] p-4 text-white">
        <div className="w-full max-w-md space-y-6 rounded-3xl bg-white/5 p-8 text-center ring-1 ring-white/10 backdrop-blur">
          <Radio className="mx-auto h-12 w-12 text-amber-400" />
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Clase en vivo · OSCORP</p>
            <h1 className="mt-2 text-2xl font-black">Entrar a la clase</h1>
            <p className="mt-1 text-sm text-slate-300">Elegí cómo querés entrar. Podés cambiarlo adentro.</p>
          </div>
          <div className="flex justify-center gap-3">
            <button onClick={() => setWantMic((v) => !v)} className={cn('flex h-14 w-14 items-center justify-center rounded-2xl transition', wantMic ? 'bg-white/10' : 'bg-rose-600')} title="Micrófono">{wantMic ? <Mic /> : <MicOff />}</button>
            <button onClick={() => setWantCam((v) => !v)} className={cn('flex h-14 w-14 items-center justify-center rounded-2xl transition', wantCam ? 'bg-white/10' : 'bg-rose-600')} title="Cámara">{wantCam ? <Video /> : <VideoOff />}</button>
          </div>
          {error && <p className="rounded-xl bg-rose-500/15 p-3 text-sm font-semibold text-rose-200">{error}</p>}
          <div className="flex flex-col gap-2">
            <Button onClick={join} disabled={joining} className="h-12 rounded-xl bg-amber-400 text-base font-black text-amber-950 hover:bg-amber-300">
              {joining && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Entrar ahora
            </Button>
            <Button variant="ghost" className="text-slate-300 hover:bg-white/5 hover:text-white" onClick={() => navigate(-1)}>Volver</Button>
          </div>
        </div>
      </div>
    );
  }

  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');
  const myHand = !!hands[me!.identity];
  const handsUp = participants.filter((p) => hands[p.identity]);

  const toggleMic = () => me!.setMicrophoneEnabled(!me!.isMicrophoneEnabled).then(rerender).catch(() => toast.error('No se pudo usar el micrófono'));
  const toggleCam = () => me!.setCameraEnabled(!me!.isCameraEnabled).then(rerender).catch(() => toast.error('No se pudo usar la cámara'));
  const toggleShare = () => me!.setScreenShareEnabled(!me!.isScreenShareEnabled).then(rerender).catch(() => toast.error('No se pudo compartir la pantalla'));
  const toggleHand = () => { const v = !myHand; setHands((h) => ({ ...h, [me!.identity]: v })); send({ type: 'hand', raised: v }); };
  const leave = () => room.disconnect();
  const endClass = async () => {
    if (!confirm('¿Finalizar la clase para todos?')) return;
    try { await academyApi.live.end(sessionId); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); }
    room.disconnect();
  };
  const moderateP = async (p: Participant, action: 'mute' | 'remove') => {
    try { await academyApi.live.moderate(sessionId, p.identity, action); toast.success(action === 'mute' ? `${p.name} silenciado` : `${p.name} quitado de la clase`); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); }
  };
  const lowerHand = (p: Participant) => { setHands((h) => ({ ...h, [p.identity]: false })); send({ type: 'hand', raised: false, identity: p.identity }); };

  return (
    <div className="flex h-[100dvh] flex-col bg-[#060d1d] text-white">
      {/* Encabezado */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5 sm:px-5">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest">
            <span className="flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5"><Radio className="h-3 w-3 animate-pulse" />En vivo</span>
            <span className="truncate text-amber-300">{info.session.classroomName}</span>
          </p>
          <h1 className="truncate text-sm font-black sm:text-base">{info.session.title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs font-bold text-slate-300">
          <span className="hidden sm:inline">Hasta {formatTime(info.session.endsAt)}</span>
          <span className="tnum">{mm}:{ss}</span>
          <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1"><Users className="h-3.5 w-3.5" />{participants.length}/{info.maxLive}</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Escenario + participantes */}
        <main className="flex min-w-0 flex-1 flex-col gap-2 p-2 sm:p-3">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-black/40">
            {stageParticipant && <Tile participant={stageParticipant} source={stageSource} large hand={!!hands[stageParticipant.identity]} speaking={!!room.activeSpeakers.find((s) => s.identity === stageParticipant.identity)} />}
            {screen && <span className="absolute left-3 top-3 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-black text-amber-950">{screen.p.name} comparte pantalla</span>}
            {waiting.length > 0 && panel !== 'people' && (
              <div className="absolute right-3 top-3 z-20 w-[min(22rem,calc(100%-1.5rem))] rounded-2xl bg-[#0b1b3a]/95 p-3 shadow-2xl ring-2 ring-amber-400 backdrop-blur">
                <p className="mb-2 flex items-center gap-2 text-sm font-black"><DoorOpen className="h-4 w-4 text-amber-400" />{waiting.length === 1 ? 'Alguien quiere entrar' : `${waiting.length} personas quieren entrar`}</p>
                <WaitingList rows={waiting.slice(0, 3)} full={!!lobby.data?.full} busy={admitting} onAct={actOnRequest} />
                {waiting.length > 3 && <button onClick={() => setPanel('people')} className="mt-2 w-full text-center text-xs font-bold text-amber-300">Ver los {waiting.length}</button>}
              </div>
            )}
          </div>
          <div className="flex shrink-0 gap-2 overflow-x-auto pb-1">
            {participants.filter((p) => screen || p !== stageParticipant).map((p) => (
              <div key={p.identity} className="h-24 w-36 shrink-0 overflow-hidden rounded-xl bg-white/5 sm:h-28 sm:w-44">
                <Tile participant={p} source={Track.Source.Camera} hand={!!hands[p.identity]} speaking={!!room.activeSpeakers.find((s) => s.identity === p.identity)} />
              </div>
            ))}
          </div>
        </main>

        {/* Panel lateral */}
        {panel && (
          <aside className="fixed inset-x-0 bottom-0 top-auto z-30 flex h-[60dvh] flex-col rounded-t-3xl bg-[#0b1b3a] ring-1 ring-white/10 md:static md:h-auto md:w-80 md:rounded-none md:border-l md:border-white/10">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex gap-1">
                <button onClick={() => { setPanel('chat'); setUnread(0); }} className={cn('rounded-lg px-3 py-1.5 text-sm font-bold', panel === 'chat' ? 'bg-amber-400 text-amber-950' : 'text-slate-300')}>Chat</button>
                <button onClick={() => setPanel('people')} className={cn('rounded-lg px-3 py-1.5 text-sm font-bold', panel === 'people' ? 'bg-amber-400 text-amber-950' : 'text-slate-300')}>Participantes ({participants.length})</button>
              </div>
              <button onClick={() => setPanel(null)} className="p-1 text-slate-400"><X className="h-5 w-5" /></button>
            </div>
            {panel === 'chat' ? <ChatPanel messages={messages} myId={me!.identity} onSend={(text) => {
              const at = Date.now();
              send({ type: 'chat', text, at });
              setMessages((m) => [...m.slice(-199), { id: `me-${at}`, from: me!.identity, name: 'Vos', text, at }]);
            }} /> : (
              <ul className="flex-1 space-y-1 overflow-y-auto p-3">
                {waiting.length > 0 && (
                  <li className="mb-2 rounded-2xl bg-amber-400/10 p-2 ring-1 ring-amber-400/40">
                    <p className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-black uppercase tracking-wider text-amber-300"><DoorOpen className="h-3.5 w-3.5" />Esperando para entrar ({waiting.length})</p>
                    <WaitingList rows={waiting} full={!!lobby.data?.full} busy={admitting} onAct={actOnRequest} />
                  </li>
                )}
                {[...handsUp, ...participants.filter((p) => !hands[p.identity])].map((p) => (
                  <li key={p.identity} className="flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-white/5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-black">{initials(p.name || '')}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{p.name}{p === me ? ' (vos)' : ''}</span>
                      <span className="text-[11px] text-slate-400">{roleOf(p) === 'host' ? 'Docente' : roleOf(p) === 'staff' ? 'Equipo' : 'Alumno'}</span>
                    </span>
                    {hands[p.identity] && <Hand className="h-4 w-4 text-amber-400" />}
                    {!p.isMicrophoneEnabled && <MicOff className="h-4 w-4 text-slate-500" />}
                    {info.isHost && p !== me && (
                      <span className="flex gap-1">
                        {hands[p.identity] && <button title="Bajar la mano" onClick={() => lowerHand(p)} className="rounded-lg p-1.5 text-amber-300 hover:bg-white/10"><Hand className="h-4 w-4" /></button>}
                        <button title="Silenciar" onClick={() => moderateP(p, 'mute')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"><VolumeX className="h-4 w-4" /></button>
                        <button title="Quitar de la clase" onClick={() => confirm(`¿Quitar a ${p.name} de la clase?`) && moderateP(p, 'remove')} className="rounded-lg p-1.5 text-rose-300 hover:bg-white/10"><UserMinus className="h-4 w-4" /></button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>

      {/* Controles */}
      <footer className="flex shrink-0 items-center justify-center gap-2 border-t border-white/10 px-2 py-3 pb-safe sm:gap-3">
        <Ctrl on={me!.isMicrophoneEnabled} onClick={toggleMic} label="Micrófono" icon={me!.isMicrophoneEnabled ? Mic : MicOff} />
        <Ctrl on={me!.isCameraEnabled} onClick={toggleCam} label="Cámara" icon={me!.isCameraEnabled ? Video : VideoOff} />
        {info.isHost && <Ctrl on={!me!.isScreenShareEnabled} onClick={toggleShare} label="Compartir pantalla" icon={me!.isScreenShareEnabled ? MonitorOff : MonitorUp} accent={me!.isScreenShareEnabled} />}
        {!info.isHost && <Ctrl on onClick={toggleHand} label={myHand ? 'Bajar la mano' : 'Levantar la mano'} icon={Hand} accent={myHand} />}
        <Ctrl on onClick={() => { setPanel(panel === 'chat' ? null : 'chat'); setUnread(0); }} label="Chat" icon={MessageSquare} badge={unread} accent={panel === 'chat'} />
        <Ctrl on onClick={() => setPanel(panel === 'people' ? null : 'people')} label="Participantes" icon={Users} badge={(info.isHost ? handsUp.length : 0) + waiting.length} accent={panel === 'people'} />
        <button onClick={leave} title="Salir" className="flex h-12 items-center gap-2 rounded-2xl bg-rose-600 px-4 font-black hover:bg-rose-500"><PhoneOff className="h-5 w-5" /><span className="hidden sm:inline">Salir</span></button>
        {info.isHost && <button onClick={endClass} title="Finalizar clase" className="flex h-12 items-center gap-2 rounded-2xl bg-white/10 px-4 text-sm font-black text-rose-200 hover:bg-white/20"><Power className="h-5 w-5" /><span className="hidden sm:inline">Finalizar</span></button>}
      </footer>
      {room.state === ConnectionState.Reconnecting && <div className="fixed inset-x-0 top-14 z-40 mx-auto w-fit rounded-full bg-amber-400 px-4 py-1.5 text-xs font-black text-amber-950">Reconectando…</div>}
    </div>
  );
}

function WaitingList({ rows, full, busy, onAct }: {
  rows: AccessRequestRow[]; full: boolean; busy: string | null;
  onAct: (r: AccessRequestRow, action: 'admit' | 'reject', ignoreCapacity?: boolean) => void;
}) {
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-2 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-xs font-black text-amber-950">{initials(`${r.user.firstName} ${r.user.lastName}`)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">{r.user.firstName} {r.user.lastName}</span>
            <span className="block truncate text-[11px] text-slate-400">{r.user.email}</span>
          </span>
          <button disabled={busy === r.id} onClick={() => onAct(r, 'admit', full)} title={full ? 'El aula está completa: admitir excediendo el cupo' : 'Admitir'}
            className="flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-black hover:bg-emerald-500 disabled:opacity-50">
            {busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />}{full ? 'Admitir igual' : 'Admitir'}
          </button>
          <button disabled={busy === r.id} onClick={() => onAct(r, 'reject')} title="Rechazar" className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-rose-300 hover:bg-white/20 disabled:opacity-50"><UserX className="h-4 w-4" /></button>
        </li>
      ))}
    </ul>
  );
}

function Ctrl({ on, onClick, label, icon: Icon, accent, badge }: { on: boolean; onClick: () => void; label: string; icon: typeof Mic; accent?: boolean; badge?: number }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className={cn('relative flex h-12 w-12 items-center justify-center rounded-2xl transition', accent ? 'bg-amber-400 text-amber-950' : on ? 'bg-white/10 hover:bg-white/20' : 'bg-rose-600 hover:bg-rose-500')}>
      <Icon className="h-5 w-5" />
      {!!badge && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">{badge}</span>}
    </button>
  );
}

function Tile({ participant, source, large, hand, speaking }: { participant: Participant; source: Track.Source; large?: boolean; hand?: boolean; speaking?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const pub: TrackPublication | undefined = participant.getTrackPublication(source);
  const audioPub = participant.getTrackPublication(Track.Source.Microphone);
  const track = pub?.track && !pub.isMuted ? pub.track : null;
  const audio = !participant.isLocal && source === Track.Source.Camera ? audioPub?.track ?? null : null;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !track) return;
    track.attach(el);
    return () => { track.detach(el); };
  }, [track]);
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !audio) return;
    audio.attach(el);
    return () => { audio.detach(el); };
  }, [audio]);

  const name = participant.name || 'Participante';
  return (
    <div className={cn('relative flex h-full w-full items-center justify-center overflow-hidden rounded-[inherit] bg-gradient-to-br from-[#122a55] to-[#0a1120] ring-2 transition', speaking ? 'ring-amber-400' : 'ring-transparent')}>
      {track ? (
        <video ref={videoRef} autoPlay playsInline muted={participant.isLocal} className={cn('h-full w-full', source === Track.Source.ScreenShare ? 'object-contain' : 'object-cover', participant.isLocal && source === Track.Source.Camera && 'scale-x-[-1]')} />
      ) : (
        <span className={cn('flex items-center justify-center rounded-full bg-amber-400 font-black text-amber-950', large ? 'h-24 w-24 text-3xl' : 'h-10 w-10 text-sm')}>{initials(name)}</span>
      )}
      {audio && <audio ref={audioRef} autoPlay />}
      <span className="absolute bottom-1.5 left-1.5 flex max-w-[85%] items-center gap-1 truncate rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-bold">
        {!participant.isMicrophoneEnabled && <MicOff className="h-3 w-3 shrink-0 text-rose-300" />}
        <span className="truncate">{participant.isLocal ? `${name} (vos)` : name}</span>
      </span>
      {hand && <span className="absolute right-1.5 top-1.5 rounded-full bg-amber-400 p-1 text-amber-950"><Hand className="h-3.5 w-3.5" /></span>}
    </div>
  );
}

function ChatPanel({ messages, myId, onSend }: { messages: ChatMsg[]; myId: string; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t.slice(0, 1000));
    setText('');
  };
  return (
    <>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {messages.length === 0 && <p className="p-4 text-center text-xs text-slate-400">Los mensajes de esta clase se ven solo mientras dura la videollamada.</p>}
        {messages.map((m) => (
          <div key={m.id} className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm', m.from === myId ? 'ml-auto bg-amber-400 text-amber-950' : 'bg-white/10')}>
            {m.from !== myId && <p className="text-[11px] font-black text-amber-300">{m.name}</p>}
            <p className="whitespace-pre-wrap break-words">{m.text}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} className="relative flex gap-2 border-t border-white/10 p-3">
        {emojiOpen && <EmojiPicker dark className="absolute bottom-full left-3 mb-2" onPick={(e) => setText((t) => (t + e).slice(0, 1000))} onClose={() => setEmojiOpen(false)} />}
        <button type="button" onClick={() => setEmojiOpen((v) => !v)} title="Emojis" className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', emojiOpen ? 'bg-amber-400 text-amber-950' : 'bg-white/10 text-slate-200')}><Smile className="h-5 w-5" /></button>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Escribí un mensaje…" className="h-11 min-w-0 flex-1 rounded-xl bg-white/10 px-3 text-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-amber-400" />
        <button type="submit" className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400 text-amber-950"><Send className="h-4 w-4" /></button>
      </form>
    </>
  );
}
