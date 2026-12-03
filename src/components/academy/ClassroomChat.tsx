import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Send, Pin, CheckCircle2, Reply, Pencil, Trash2, Flag, X, MessageCircle, HelpCircle, Megaphone, Loader2, Wifi,
  Smile, Paperclip, Mic, Image as ImageIcon, Camera, FileText, Music, SmilePlus, Plus, UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { getRealtime } from '@/lib/realtime';
import { cn } from '@/lib/utils';
import { formatDateTime, fullName } from '@/lib/academy';
import { QUICK_REACTIONS, pushRecentEmoji } from '@/lib/emojis';
import { attachmentLabel, checkFile, formatDuration, uploadChatFile, type ChatAttachment } from '@/lib/chatUpload';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { EmojiPicker } from '@/components/academy/EmojiPicker';
import { AttachmentView, PendingAttachment } from '@/components/academy/ChatAttachments';

// Chat permanente del aula: General, Preguntas al docente y Anuncios. En vivo por el servidor de tiempo real propio.
// Emojis, reacciones, fotos, videos, audios, notas de voz y archivos (almacenamiento propio de OSCORP).

interface Msg {
  id: string; classroomId: string; channel: string; body: string; imageUrl?: string | null; replyToId?: string | null;
  attachment?: ChatAttachment | null; reactions?: { emoji: string; userIds: string[] }[];
  isPinned: boolean; isAnswered: boolean; editedAt?: string | null; deleted: boolean; createdAt: string;
  user: { id: string; firstName: string; lastName: string; avatar?: string | null; isStaff: boolean };
}
interface Pending { id: string; file: File; voiceSeconds?: number }

const CHANNELS = [
  { key: 'general', label: 'General', icon: MessageCircle },
  { key: 'questions', label: 'Preguntas', icon: HelpCircle },
  { key: 'announcements', label: 'Anuncios', icon: Megaphone },
] as const;

const MAX_FILES = 10;
const DOC_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.csv,.rtf,.zip,.rar,.7z';
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const preview = (m: Msg) => (m.deleted ? 'mensaje eliminado' : m.body || attachmentLabel(m.attachment?.kind) || (m.imageUrl ? '📷 Foto' : ''));
// Mensaje de solo emojis (hasta 3): se muestra grande, como en WhatsApp
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s)+$/u;
const isBigEmoji = (t: string) => !!t && ONLY_EMOJI.test(t) && [...t.replace(/\u200d|\ufe0f|\p{Emoji_Modifier}|\s/gu, '')].length <= 3;
let pendingSeq = 0;

export function ClassroomChat({ classroomId, myId, isStaff, canModerate, className }: { classroomId: string; myId: string; isStaff: boolean; canModerate: boolean; className?: string }) {
  const [channel, setChannel] = useState<string>('general');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pinned, setPinned] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(0);
  const [connected, setConnected] = useState(false);
  const [uploadsEnabled, setUploadsEnabled] = useState(true);
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [fullReactFor, setFullReactFor] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const cancelUpload = useRef<(() => void) | null>(null);
  const channelRef = useRef(channel);
  useEffect(() => { channelRef.current = channel; }, [channel]);

  const scrollDown = () => requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight }));

  const load = useCallback(async (ch: string) => {
    try {
      const r = await academyApi.chat.messages(classroomId, ch);
      setMessages(r.messages);
      setPinned(r.pinned);
      setHasMore(r.messages.length >= 50);
      if (r.uploads === false) setUploadsEnabled(false);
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

  const canWrite = channel !== 'announcements' || isStaff;

  // ---- Adjuntos ----
  const addFiles = (files: FileList | File[] | null | undefined) => {
    if (!files?.length) return;
    if (!uploadsEnabled) { toast.error('El envío de archivos todavía no está habilitado'); return; }
    if (editing) { toast.error('Terminá de editar el mensaje antes de adjuntar'); return; }
    const next: Pending[] = [];
    for (const f of Array.from(files)) {
      const problem = checkFile(f);
      if (problem) { toast.error(problem); continue; }
      next.push({ id: `p${++pendingSeq}`, file: f });
    }
    setPending((list) => {
      const merged = [...list, ...next];
      if (merged.length > MAX_FILES) toast.error(`Podés enviar hasta ${MAX_FILES} archivos por vez`);
      return merged.slice(0, MAX_FILES);
    });
    setAttachOpen(false);
  };

  /** Envía texto y/o archivos. Con varios archivos, cada uno va en su mensaje (el texto acompaña al primero). */
  const sendAll = async (items: Pending[], body: string) => {
    if (!items.length && !body) return;
    setSending(true);
    const reply = replyTo?.id ?? null;
    let caption = body;
    let sentAny = false;
    try {
      if (!items.length) {
        const m: Msg = await academyApi.chat.send(classroomId, { channel, body: caption, replyToId: reply });
        setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
        sentAny = true;
      }
      for (const item of items) {
        setProgress((p) => ({ ...p, [item.id]: 0 }));
        const up = uploadChatFile(classroomId, channel, item.file, (pct) => setProgress((p) => ({ ...p, [item.id]: pct })));
        cancelUpload.current = up.cancel;
        const { key, mimeType } = await up.promise;
        const m: Msg = await academyApi.chat.send(classroomId, {
          channel, body: caption, replyToId: reply,
          attachment: { key, name: item.file.name, mimeType, duration: item.voiceSeconds, voice: !!item.voiceSeconds },
        });
        caption = '';
        sentAny = true;
        setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
        setPending((list) => list.filter((x) => x.id !== item.id));
        setProgress((p) => { const rest = { ...p }; delete rest[item.id]; return rest; });
        scrollDown();
      }
      setText('');
      setReplyTo(null);
    } catch (err) {
      if (errMsg(err) !== 'cancelado') toast.error(errMsg(err));
      setProgress({});
      if (sentAny && caption === '') setText('');
    } finally {
      cancelUpload.current = null;
      setSending(false);
      scrollDown();
    }
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setEmojiOpen(false);
    setAttachOpen(false);
    const body = text.trim();
    if (editing) {
      if (!body) return;
      setSending(true);
      try { await academyApi.chat.edit(editing.id, body); setEditing(null); setText(''); } catch (err) { toast.error(errMsg(err)); } finally { setSending(false); }
      return;
    }
    await sendAll(pending, body);
  };

  // Nota de voz: al soltar "enviar" se sube y se manda sola, como en WhatsApp
  const voice = useVoiceRecorder((file, seconds) => {
    const item = { id: `p${++pendingSeq}`, file, voiceSeconds: seconds };
    setPending((list) => [...list, item]);
    sendAll([item], '');
  });
  const startVoice = async () => {
    if (!uploadsEnabled) { toast.error('El envío de audios todavía no está habilitado'); return; }
    setEmojiOpen(false);
    setAttachOpen(false);
    try { await voice.start(); } catch (e) { toast.error(errMsg(e)); }
  };

  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next.slice(0, 2000));
    requestAnimationFrame(() => { el?.focus(); const pos = start + emoji.length; el?.setSelectionRange(pos, pos); });
  };

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error(errMsg(e)); }
  };
  const react = (m: Msg, emoji: string) => {
    pushRecentEmoji(emoji);
    setReactFor(null);
    setFullReactFor(null);
    // Respuesta optimista: se ve al instante y se corrige con lo que confirma el servidor
    setMessages((list) => list.map((x) => {
      if (x.id !== m.id) return x;
      const reactions = (x.reactions ?? []).map((r) => ({ ...r, userIds: [...r.userIds] }));
      const r = reactions.find((y) => y.emoji === emoji);
      if (!r) reactions.push({ emoji, userIds: [myId] });
      else if (r.userIds.includes(myId)) r.userIds = r.userIds.filter((u) => u !== myId);
      else r.userIds.push(myId);
      return { ...x, reactions: reactions.filter((y) => y.userIds.length) };
    }));
    academyApi.chat.react(m.id, emoji).then((updated: Msg | null) => {
      if (updated) setMessages((list) => list.map((x) => (x.id === updated.id ? updated : x)));
    }).catch((e) => { toast.error(errMsg(e)); load(channelRef.current); });
  };

  const byId = new Map(messages.map((m) => [m.id, m]));
  const showMic = !text.trim() && !pending.length && !editing && uploadsEnabled;

  return (
    <div
      className={cn('relative flex h-[560px] flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900', className)}
      onDragOver={(e) => { if (canWrite && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { if (!canWrite) return; e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-3xl border-4 border-dashed border-amber-400 bg-amber-50/90 text-amber-800 dark:bg-slate-900/90 dark:text-amber-300">
          <UploadCloud className="h-10 w-10" /><p className="font-black">Soltá los archivos para enviarlos</p>
        </div>
      )}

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
            <p key={p.id} className="flex items-start gap-1.5 truncate text-xs text-amber-900 dark:text-amber-200"><Pin className="mt-0.5 h-3 w-3 shrink-0" /><b>{p.user.firstName}:</b> <span className="truncate">{preview(p)}</span></p>
          ))}
        </div>
      )}

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3" onClick={() => setReactFor(null)}>
        {hasMore && <button onClick={loadMore} className="mx-auto block text-xs font-bold text-amber-600">Ver mensajes anteriores</button>}
        {loading ? <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-amber-500" /> : messages.length === 0 && (
          <p className="mt-10 text-center text-sm text-slate-500">
            {channel === 'questions' ? 'Hacé tu pregunta: el docente la responde y la marca como respondida.' : channel === 'announcements' ? 'Acá aparecen los anuncios oficiales del aula.' : 'Empezá la conversación del aula. Podés mandar emojis, fotos, videos, audios y archivos.'}
          </p>
        )}
        {messages.map((m) => {
          const mine = m.user.id === myId;
          const parent = m.replyToId ? byId.get(m.replyToId) : null;
          const big = !m.deleted && !m.attachment && !m.imageUrl && isBigEmoji(m.body);
          const media = !m.deleted && m.attachment && (m.attachment.kind === 'image' || m.attachment.kind === 'video') && !m.body && !parent;
          return (
            <div key={m.id} className={cn('group flex gap-2', mine && 'flex-row-reverse')}>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0b1b3a] text-xs font-black text-amber-300">
                {m.user.avatar ? <img src={m.user.avatar} alt="" className="h-full w-full object-cover" /> : m.user.firstName?.[0]}
              </div>
              <div className={cn('flex min-w-0 max-w-[80%] flex-col', mine ? 'items-end' : 'items-start')}>
                <p className="mb-0.5 text-[11px] text-slate-500">
                  <b className="text-slate-700 dark:text-slate-200">{mine ? 'Vos' : fullName(m.user)}</b>
                  {m.user.isStaff && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">DOCENTE</span>}
                  {' · '}{formatDateTime(m.createdAt)}{m.editedAt && ' · editado'}
                </p>
                <div className={cn('inline-block max-w-full text-left text-sm',
                  big ? 'px-1 text-4xl leading-tight' : media ? 'rounded-2xl p-1' : 'rounded-2xl px-3 py-2',
                  m.deleted ? 'italic text-slate-400 bg-slate-50 dark:bg-slate-800/50' : big ? '' : mine ? 'bg-amber-400 text-amber-950' : 'bg-slate-100 dark:bg-slate-800',
                  m.isAnswered && 'ring-2 ring-emerald-400')}>
                  {parent && !m.deleted && <p className="mb-1 border-l-2 border-current/40 pl-2 text-xs opacity-70">↪ {preview(parent).slice(0, 80)}</p>}
                  {m.deleted ? 'Mensaje eliminado' : m.body && <span className="whitespace-pre-wrap break-words">{m.body}</span>}
                  {m.attachment && !m.deleted && <AttachmentView att={m.attachment} mine={mine} />}
                  {m.imageUrl && !m.deleted && <a href={m.imageUrl} target="_blank" rel="noreferrer"><img src={m.imageUrl} alt="Imagen adjunta" className="mt-1.5 max-h-56 rounded-xl" /></a>}
                </div>
                {!!m.reactions?.length && !m.deleted && (
                  <div className={cn('mt-1 flex flex-wrap gap-1', mine && 'justify-end')}>
                    {m.reactions.map((r) => {
                      const meToo = r.userIds.includes(myId);
                      return (
                        <button key={r.emoji} onClick={() => react(m, r.emoji)} title={meToo ? 'Quitar mi reacción' : 'Reaccionar igual'}
                          className={cn('flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm transition', meToo ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/15' : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-700 dark:bg-slate-900')}>
                          <span>{r.emoji}</span><span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{r.userIds.length}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {m.isAnswered && <p className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-emerald-600"><CheckCircle2 className="h-3 w-3" />Respondida</p>}
                {!m.deleted && (
                  <div className={cn('relative mt-0.5 flex flex-wrap gap-2 text-[11px] text-slate-400 transition sm:opacity-0 sm:group-hover:opacity-100', (reactFor === m.id || fullReactFor === m.id) && 'sm:opacity-100', mine && 'justify-end')}>
                    <button onClick={(e) => { e.stopPropagation(); setReactFor(reactFor === m.id ? null : m.id); }} className="flex items-center gap-0.5 hover:text-amber-600"><SmilePlus className="h-3 w-3" />Reaccionar</button>
                    <button onClick={() => { setReplyTo(m); setEditing(null); inputRef.current?.focus(); }} className="flex items-center gap-0.5 hover:text-amber-600"><Reply className="h-3 w-3" />Responder</button>
                    {mine && m.body && Date.now() - new Date(m.createdAt).getTime() < 15 * 60 * 1000 && <button onClick={() => { setEditing(m); setReplyTo(null); setPending([]); setText(m.body); }} className="flex items-center gap-0.5 hover:text-amber-600"><Pencil className="h-3 w-3" />Editar</button>}
                    {isStaff && <button onClick={() => act(() => academyApi.chat.pin(m.id))} className="flex items-center gap-0.5 hover:text-amber-600"><Pin className="h-3 w-3" />{m.isPinned ? 'Desfijar' : 'Fijar'}</button>}
                    {isStaff && m.channel === 'questions' && <button onClick={() => act(() => academyApi.chat.answered(m.id))} className="flex items-center gap-0.5 hover:text-emerald-600"><CheckCircle2 className="h-3 w-3" />{m.isAnswered ? 'Reabrir' : 'Respondida'}</button>}
                    {(mine || canModerate) && <button onClick={() => confirm('¿Eliminar el mensaje?') && act(() => academyApi.chat.remove(m.id))} className="flex items-center gap-0.5 hover:text-rose-600"><Trash2 className="h-3 w-3" />Eliminar</button>}
                    {!mine && <button onClick={() => { const r = prompt('¿Por qué reportás este mensaje?'); if (r) act(() => academyApi.chat.report(m.id, r), 'Reporte enviado a los moderadores'); }} className="flex items-center gap-0.5 hover:text-rose-600"><Flag className="h-3 w-3" />Reportar</button>}
                    {reactFor === m.id && (
                      <div onClick={(e) => e.stopPropagation()} className={cn('absolute bottom-6 z-20 flex items-center gap-0.5 rounded-full bg-white p-1 shadow-xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700', mine ? 'right-0' : 'left-0')}>
                        {QUICK_REACTIONS.map((e) => <button key={e} onClick={() => react(m, e)} className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800">{e}</button>)}
                        <button onClick={() => { setReactFor(null); setFullReactFor(m.id); }} title="Más emojis" className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><Plus className="h-4 w-4" /></button>
                      </div>
                    )}
                    {fullReactFor === m.id && <EmojiPicker className={cn('absolute bottom-6', mine ? 'right-0' : 'left-0')} onPick={(e) => react(m, e)} onClose={() => setFullReactFor(null)} />}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {canWrite ? (
        <form onSubmit={submit} className="relative space-y-2 border-t border-slate-100 p-3 dark:border-slate-800">
          {(replyTo || editing) && (
            <p className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs text-slate-500 dark:bg-slate-800">
              <span className="truncate">{editing ? 'Editando tu mensaje' : `Respondiendo a ${replyTo!.user.firstName}: ${preview(replyTo!).slice(0, 60)}`}</span>
              <button type="button" onClick={() => { setReplyTo(null); setEditing(null); setText(''); }}><X className="h-3.5 w-3.5" /></button>
            </p>
          )}
          {pending.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {pending.map((p) => (
                <PendingAttachment key={p.id} file={p.file} voiceSeconds={p.voiceSeconds} progress={progress[p.id] ?? null}
                  onRemove={() => { if (progress[p.id] !== undefined) cancelUpload.current?.(); setPending((list) => list.filter((x) => x.id !== p.id)); }} />
              ))}
            </div>
          )}

          {emojiOpen && <EmojiPicker className="absolute bottom-full left-3 mb-2" onPick={insertEmoji} onClose={() => setEmojiOpen(false)} />}
          {attachOpen && (
            <div className="absolute bottom-full left-12 z-40 mb-2 w-52 overflow-hidden rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
              {[
                { label: 'Fotos y videos', icon: ImageIcon, tint: 'bg-sky-500', ref: galleryRef },
                { label: 'Cámara', icon: Camera, tint: 'bg-rose-500', ref: cameraRef },
                { label: 'Documento', icon: FileText, tint: 'bg-violet-500', ref: docRef },
                { label: 'Audio', icon: Music, tint: 'bg-amber-500', ref: audioRef },
              ].map((o) => (
                <button key={o.label} type="button" onClick={() => { o.ref.current?.click(); setAttachOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                  <span className={cn('flex h-8 w-8 items-center justify-center rounded-full text-white', o.tint)}><o.icon className="h-4 w-4" /></span>{o.label}
                </button>
              ))}
            </div>
          )}
          <input ref={galleryRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={cameraRef} type="file" accept="image/*,video/*" capture="environment" className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={docRef} type="file" accept={DOC_ACCEPT} multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={audioRef} type="file" accept="audio/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />

          {voice.recording ? (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => voice.stop(false)} title="Descartar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-rose-600 dark:bg-slate-800"><Trash2 className="h-5 w-5" /></button>
              <div className="flex h-11 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-xl bg-rose-50 px-3 text-sm font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
                <span className="tabular-nums">{formatDuration(voice.seconds)}</span>
                <span className="flex h-5 min-w-0 flex-1 items-center gap-0.5 overflow-hidden" aria-hidden>
                  {Array.from({ length: 28 }).map((_, i) => (
                    <span key={i} className="w-1 shrink-0 rounded-full bg-rose-400" style={{ height: `${Math.max(12, Math.min(100, voice.level * 100 * (0.5 + 0.5 * Math.abs(Math.sin(i * 1.7 + voice.seconds)))))}%` }} />
                  ))}
                </span>
                <span className="hidden text-xs font-medium sm:inline">Grabando…</span>
              </div>
              <button type="button" onClick={() => voice.stop(true)} title="Enviar nota de voz" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-amber-950"><Send className="h-4 w-4" /></button>
            </div>
          ) : (
            <div className="flex items-end gap-1.5">
              <button type="button" onClick={() => { setEmojiOpen((v) => !v); setAttachOpen(false); }} title="Emojis" className={cn('flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:text-amber-600', emojiOpen ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20' : 'bg-slate-100 dark:bg-slate-800')}><Smile className="h-5 w-5" /></button>
              {!editing && (
                <button type="button" onClick={() => { setAttachOpen((v) => !v); setEmojiOpen(false); }} title="Adjuntar foto, video, audio o archivo" className={cn('flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:text-amber-600', attachOpen ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20' : 'bg-slate-100 dark:bg-slate-800')}><Paperclip className="h-5 w-5" /></button>
              )}
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!sending) submit(); } }}
                onPaste={(e) => { const files = Array.from(e.clipboardData.files); if (files.length) { e.preventDefault(); addFiles(files); } }}
                rows={1}
                maxLength={2000}
                placeholder={pending.length ? 'Agregá un comentario (opcional)…' : channel === 'questions' ? 'Escribí tu pregunta…' : 'Escribí un mensaje…'}
                className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-xl bg-slate-100 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-400 dark:bg-slate-800"
              />
              {showMic ? (
                <button type="button" onClick={startVoice} title="Grabar nota de voz" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0b1b3a] text-amber-300 hover:bg-[#122a55]"><Mic className="h-5 w-5" /></button>
              ) : (
                <button type="submit" disabled={sending} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-amber-950 disabled:opacity-60" title="Enviar">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              )}
            </div>
          )}
        </form>
      ) : (
        <p className="border-t border-slate-100 p-3 text-center text-xs text-slate-500 dark:border-slate-800">Solo el equipo del aula publica anuncios.</p>
      )}
    </div>
  );
}
