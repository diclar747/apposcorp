import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Pin, CheckCircle2, Reply, Pencil, Trash2, Flag, ImagePlus, X, MessageCircle, HelpCircle, Megaphone, Loader2, Wifi } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { getRealtime } from '@/lib/realtime';
import { cn } from '@/lib/utils';
import { formatDateTime, fullName } from '@/lib/academy';

// Chat permanente del aula: General, Preguntas al docente y Anuncios. En vivo por el servidor de tiempo real propio.

interface Msg {
  id: string; classroomId: string; channel: string; body: string; imageUrl?: string | null; replyToId?: string | null;
  isPinned: boolean; isAnswered: boolean; editedAt?: string | null; deleted: boolean; createdAt: string;
  user: { id: string; firstName: string; lastName: string; avatar?: string | null; isStaff: boolean };
}

const CHANNELS = [
  { key: 'general', label: 'General', icon: MessageCircle },
  { key: 'questions', label: 'Preguntas', icon: HelpCircle },
  { key: 'announcements', label: 'Anuncios', icon: Megaphone },
] as const;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

export function ClassroomChat({ classroomId, myId, isStaff, canModerate, className }: { classroomId: string; myId: string; isStaff: boolean; canModerate: boolean; className?: string }) {
  const [channel, setChannel] = useState<string>('general');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pinned, setPinned] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(0);
  const [connected, setConnected] = useState(false);
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef(channel);
  useEffect(() => { channelRef.current = channel; }, [channel]);

  const scrollDown = () => requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight }));

  const load = useCallback(async (ch: string) => {
    try {
      const r = await academyApi.chat.messages(classroomId, ch);
      setMessages(r.messages);
      setPinned(r.pinned);
      setHasMore(r.messages.length >= 50);
      scrollDown();
    } catch { /* sin acceso */ } finally { setLoading(false); }
  }, [classroomId]);

  useEffect(() => { load(channel); }, [channel, load]);

  // Tiempo real: entrar a la sala del aula y escuchar mensajes; si no hay conexión, se refresca cada 15 s
  useEffect(() => {
    const socket = getRealtime();
    if (!socket) return;
    const join = () => socket.emit('classroom:join', classroomId, (r: { ok: boolean }) => setConnected(!!r?.ok));
    const onNew = (m: Msg) => {
      if (m.classroomId !== classroomId || m.channel !== channelRef.current) return;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      scrollDown();
    };
    const onUpdate = (m: Msg) => {
      if (m.classroomId !== classroomId) return;
      setMessages((list) => list.map((x) => (x.id === m.id ? m : x)));
      setPinned((list) => (m.isPinned && !m.deleted ? [m, ...list.filter((x) => x.id !== m.id)] : list.filter((x) => x.id !== m.id)));
    };
    const onPresence = (p: { classroomId: string; online: number }) => p.classroomId === classroomId && setOnline(p.online);
    const onDisconnect = () => setConnected(false);
    socket.on('connect', join);
    socket.on('disconnect', onDisconnect);
    socket.on('message:new', onNew);
    socket.on('message:update', onUpdate);
    socket.on('presence', onPresence);
    if (socket.connected) join();
    return () => {
      socket.emit('classroom:leave', classroomId);
      socket.off('connect', join);
      socket.off('disconnect', onDisconnect);
      socket.off('message:new', onNew);
      socket.off('message:update', onUpdate);
      socket.off('presence', onPresence);
    };
  }, [classroomId]);
  useEffect(() => {
    if (connected) return;
    const t = setInterval(() => load(channelRef.current), 15_000);
    return () => clearInterval(t);
  }, [connected, load]);

  const loadMore = async () => {
    const first = messages[0];
    if (!first) return;
    const r = await academyApi.chat.messages(classroomId, channel, first.createdAt);
    setMessages((list) => [...r.messages, ...list]);
    setHasMore(r.messages.length >= 50);
  };

  const pickImage = (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast.error('Solo imágenes'); return; }
    if (f.size > 4 * 1024 * 1024) { toast.error('La imagen supera los 4 MB'); return; }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body && !image) return;
    setSending(true);
    try {
      if (editing) {
        await academyApi.chat.edit(editing.id, body);
        setEditing(null);
      } else {
        const m: Msg = await academyApi.chat.send(classroomId, { channel, body, image, replyToId: replyTo?.id ?? null });
        setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
        scrollDown();
      }
      setText('');
      setImage(null);
      setReplyTo(null);
    } catch (err) { toast.error(errMsg(err)); } finally { setSending(false); }
  };

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error(errMsg(e)); }
  };

  const canWrite = channel !== 'announcements' || isStaff;
  const byId = new Map(messages.map((m) => [m.id, m]));

  return (
    <div className={cn('flex h-[560px] flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
        <div className="flex gap-1 overflow-x-auto">
          {CHANNELS.map((c) => (
            <button key={c.key} onClick={() => { setChannel(c.key); setReplyTo(null); setEditing(null); }} className={cn('flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition', channel === c.key ? 'bg-[#0b1b3a] text-amber-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800')}>
              <c.icon className="h-3.5 w-3.5" />{c.label}
            </button>
          ))}
        </div>
        <span className={cn('flex shrink-0 items-center gap-1 text-[11px] font-bold', connected ? 'text-emerald-600' : 'text-slate-400')} title={connected ? 'Conectado en tiempo real' : 'Sin conexión en tiempo real: se actualiza cada 15 s'}>
          <Wifi className="h-3.5 w-3.5" />{connected ? `${online} en línea` : 'reconectando'}
        </span>
      </div>

      {pinned.length > 0 && (
        <div className="space-y-1 border-b border-amber-100 bg-amber-50 px-3 py-2 dark:border-amber-500/20 dark:bg-amber-500/10">
          {pinned.slice(0, 2).map((p) => (
            <p key={p.id} className="flex items-start gap-1.5 truncate text-xs text-amber-900 dark:text-amber-200"><Pin className="mt-0.5 h-3 w-3 shrink-0" /><b>{p.user.firstName}:</b> <span className="truncate">{p.body}</span></p>
          ))}
        </div>
      )}

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3">
        {hasMore && <button onClick={loadMore} className="mx-auto block text-xs font-bold text-amber-600">Ver mensajes anteriores</button>}
        {loading ? <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-amber-500" /> : messages.length === 0 && (
          <p className="mt-10 text-center text-sm text-slate-500">
            {channel === 'questions' ? 'Hacé tu pregunta: el docente la responde y la marca como respondida.' : channel === 'announcements' ? 'Acá aparecen los anuncios oficiales del aula.' : 'Empezá la conversación del aula.'}
          </p>
        )}
        {messages.map((m) => {
          const mine = m.user.id === myId;
          const parent = m.replyToId ? byId.get(m.replyToId) : null;
          return (
            <div key={m.id} className={cn('group flex gap-2', mine && 'flex-row-reverse')}>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0b1b3a] text-xs font-black text-amber-300">
                {m.user.avatar ? <img src={m.user.avatar} alt="" className="h-full w-full object-cover" /> : m.user.firstName?.[0]}
              </div>
              <div className={cn('min-w-0 max-w-[80%]', mine && 'items-end text-right')}>
                <p className="mb-0.5 text-[11px] text-slate-500">
                  <b className="text-slate-700 dark:text-slate-200">{mine ? 'Vos' : fullName(m.user)}</b>
                  {m.user.isStaff && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">DOCENTE</span>}
                  {' · '}{formatDateTime(m.createdAt)}{m.editedAt && ' · editado'}
                </p>
                <div className={cn('inline-block rounded-2xl px-3 py-2 text-left text-sm', m.deleted ? 'italic text-slate-400 bg-slate-50 dark:bg-slate-800/50' : mine ? 'bg-amber-400 text-amber-950' : 'bg-slate-100 dark:bg-slate-800', m.isAnswered && 'ring-2 ring-emerald-400')}>
                  {parent && !m.deleted && <p className="mb-1 border-l-2 border-current/40 pl-2 text-xs opacity-70">↪ {parent.deleted ? 'mensaje eliminado' : parent.body.slice(0, 80)}</p>}
                  {m.deleted ? 'Mensaje eliminado' : <span className="whitespace-pre-wrap break-words">{m.body}</span>}
                  {m.imageUrl && !m.deleted && <a href={m.imageUrl} target="_blank" rel="noreferrer"><img src={m.imageUrl} alt="Imagen adjunta" className="mt-1.5 max-h-56 rounded-xl" /></a>}
                </div>
                {m.isAnswered && <p className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-emerald-600"><CheckCircle2 className="h-3 w-3" />Respondida</p>}
                {!m.deleted && (
                  <div className={cn('mt-0.5 flex gap-2 text-[11px] text-slate-400 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100', mine && 'justify-end')}>
                    <button onClick={() => { setReplyTo(m); setEditing(null); }} className="flex items-center gap-0.5 hover:text-amber-600"><Reply className="h-3 w-3" />Responder</button>
                    {mine && Date.now() - new Date(m.createdAt).getTime() < 15 * 60 * 1000 && <button onClick={() => { setEditing(m); setReplyTo(null); setText(m.body); }} className="flex items-center gap-0.5 hover:text-amber-600"><Pencil className="h-3 w-3" />Editar</button>}
                    {isStaff && <button onClick={() => act(() => academyApi.chat.pin(m.id))} className="flex items-center gap-0.5 hover:text-amber-600"><Pin className="h-3 w-3" />{m.isPinned ? 'Desfijar' : 'Fijar'}</button>}
                    {isStaff && m.channel === 'questions' && <button onClick={() => act(() => academyApi.chat.answered(m.id))} className="flex items-center gap-0.5 hover:text-emerald-600"><CheckCircle2 className="h-3 w-3" />{m.isAnswered ? 'Reabrir' : 'Respondida'}</button>}
                    {(mine || canModerate) && <button onClick={() => confirm('¿Eliminar el mensaje?') && act(() => academyApi.chat.remove(m.id))} className="flex items-center gap-0.5 hover:text-rose-600"><Trash2 className="h-3 w-3" />Eliminar</button>}
                    {!mine && <button onClick={() => { const r = prompt('¿Por qué reportás este mensaje?'); if (r) act(() => academyApi.chat.report(m.id, r), 'Reporte enviado a los moderadores'); }} className="flex items-center gap-0.5 hover:text-rose-600"><Flag className="h-3 w-3" />Reportar</button>}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {canWrite ? (
        <form onSubmit={submit} className="space-y-2 border-t border-slate-100 p-3 dark:border-slate-800">
          {(replyTo || editing) && (
            <p className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs text-slate-500 dark:bg-slate-800">
              <span className="truncate">{editing ? 'Editando tu mensaje' : `Respondiendo a ${replyTo!.user.firstName}: ${replyTo!.body.slice(0, 60)}`}</span>
              <button type="button" onClick={() => { setReplyTo(null); setEditing(null); setText(''); }}><X className="h-3.5 w-3.5" /></button>
            </p>
          )}
          {image && (
            <div className="relative inline-block"><img src={image} alt="" className="h-16 rounded-lg" /><button type="button" onClick={() => setImage(null)} className="absolute -right-2 -top-2 rounded-full bg-rose-600 p-0.5 text-white"><X className="h-3 w-3" /></button></div>
          )}
          <div className="flex items-end gap-2">
            {!editing && (
              <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:text-amber-600 dark:bg-slate-800" title="Adjuntar imagen">
                <ImagePlus className="h-5 w-5" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }}
              rows={1}
              maxLength={2000}
              placeholder={channel === 'questions' ? 'Escribí tu pregunta…' : 'Escribí un mensaje…'}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-xl bg-slate-100 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-400 dark:bg-slate-800"
            />
            <button type="submit" disabled={sending} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-amber-950 disabled:opacity-60" title="Enviar">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-slate-100 p-3 text-center text-xs text-slate-500 dark:border-slate-800">Solo el equipo del aula publica anuncios.</p>
      )}
    </div>
  );
}
