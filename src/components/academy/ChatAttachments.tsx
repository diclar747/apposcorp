import { useEffect, useRef, useState } from 'react';
import { Download, FileText, FileSpreadsheet, FileArchive, Presentation, File as FileIcon, Pause, Play, X, Mic, Music } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatBytes, formatDuration, previewKind, type ChatAttachment } from '@/lib/chatUpload';

// Vista de adjuntos del chat del aula: fotos (con visor), videos, audios, notas de voz y archivos.

const fileIconFor = (name: string, mime?: string | null) => {
  const n = name.toLowerCase();
  if (/\.(xlsx?|csv|ods)$/.test(n) || mime?.includes('sheet')) return { Icon: FileSpreadsheet, tint: 'bg-emerald-500' };
  if (/\.(pptx?|odp)$/.test(n) || mime?.includes('presentation')) return { Icon: Presentation, tint: 'bg-orange-500' };
  if (/\.(zip|rar|7z)$/.test(n) || mime?.includes('zip') || mime?.includes('rar')) return { Icon: FileArchive, tint: 'bg-violet-500' };
  if (/\.pdf$/.test(n) || mime === 'application/pdf') return { Icon: FileText, tint: 'bg-rose-500' };
  if (/\.(docx?|odt|rtf|txt)$/.test(n) || mime?.includes('word')) return { Icon: FileText, tint: 'bg-sky-600' };
  return { Icon: FileIcon, tint: 'bg-slate-500' };
};

export function AttachmentView({ att, mine }: { att: ChatAttachment; mine?: boolean }) {
  const [zoom, setZoom] = useState(false);
  if (!att.url) return <p className="text-xs italic opacity-70">Adjunto no disponible</p>;

  if (att.kind === 'image') {
    return (
      <>
        <button type="button" onClick={() => setZoom(true)} className="mt-1 block overflow-hidden rounded-xl">
          <img src={att.url} alt={att.name} loading="lazy" className="max-h-64 w-auto max-w-full object-cover transition hover:opacity-90" />
        </button>
        {zoom && <ImageLightbox src={att.url} name={att.name} downloadUrl={att.downloadUrl} onClose={() => setZoom(false)} />}
      </>
    );
  }
  if (att.kind === 'video') {
    return <video src={att.url} controls playsInline preload="metadata" className="mt-1 max-h-72 w-full max-w-sm rounded-xl bg-black" />;
  }
  if (att.kind === 'voice' || att.kind === 'audio') {
    return <AudioPlayer src={att.url} duration={att.duration} voice={att.kind === 'voice'} name={att.name} mine={mine} />;
  }
  const { Icon, tint } = fileIconFor(att.name, att.mime);
  return (
    <a href={att.downloadUrl ?? att.url} className={cn('mt-1 flex min-w-[14rem] max-w-xs items-center gap-3 rounded-xl p-2.5 transition', mine ? 'bg-amber-300/60 hover:bg-amber-300' : 'bg-white/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-900')}>
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white', tint)}><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{att.name}</span>
        <span className="block text-[11px] opacity-70">{formatBytes(att.size)} · Tocá para descargar</span>
      </span>
      <Download className="h-4 w-4 shrink-0 opacity-70" />
    </a>
  );
}

/** Reproductor compacto tipo WhatsApp para notas de voz y audios. */
function AudioPlayer({ src, duration, voice, name, mine }: { src: string; duration?: number | null; voice: boolean; name: string; mine?: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [total, setTotal] = useState(duration ?? 0);
  const [speed, setSpeed] = useState(1);

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  };
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = ref.current;
    if (!a || !total) return;
    const rect = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * total;
  };
  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (ref.current) ref.current.playbackRate = next;
  };
  const pct = total ? Math.min(100, (current / total) * 100) : 0;

  return (
    <div className="mt-1 flex w-64 max-w-full items-center gap-2.5">
      <audio
        ref={ref} src={src} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrent(0); }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setTotal(d); }}
      />
      <button type="button" onClick={toggle} aria-label={playing ? 'Pausar' : 'Reproducir'}
        className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', mine ? 'bg-amber-950 text-amber-300' : 'bg-[#0b1b3a] text-amber-300')}>
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
      </button>
      <div className="min-w-0 flex-1">
        {!voice && <p className="mb-1 flex items-center gap-1 truncate text-xs font-bold"><Music className="h-3 w-3 shrink-0" />{name}</p>}
        <div onClick={seek} className={cn('relative h-2 cursor-pointer rounded-full', mine ? 'bg-amber-950/20' : 'bg-slate-400/30')} role="slider" aria-label="Posición" aria-valuenow={Math.round(pct)}>
          <div className={cn('absolute inset-y-0 left-0 rounded-full', mine ? 'bg-amber-950/70' : 'bg-[#0b1b3a]/70 dark:bg-amber-300/80')} style={{ width: `${pct}%` }} />
          <div className={cn('absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full', mine ? 'bg-amber-950' : 'bg-[#0b1b3a] dark:bg-amber-300')} style={{ left: `calc(${pct}% - 6px)` }} />
        </div>
        <p className="mt-1 flex items-center justify-between text-[11px] tabular-nums opacity-75">
          <span className="flex items-center gap-1">{voice && <Mic className="h-3 w-3" />}{formatDuration(playing || current ? current : total)}</span>
          <button type="button" onClick={cycleSpeed} className={cn('rounded-full px-1.5 font-bold', mine ? 'bg-amber-950/15' : 'bg-slate-500/15')}>{speed}x</button>
        </p>
      </div>
    </div>
  );
}

function ImageLightbox({ src, name, downloadUrl, onClose }: { src: string; name: string; downloadUrl: string | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/90 p-3" onClick={onClose} role="dialog" aria-label={name}>
      <div className="flex shrink-0 items-center justify-between gap-2 text-white">
        <p className="truncate text-sm font-bold">{name}</p>
        <span className="flex gap-2">
          {downloadUrl && <a href={downloadUrl} onClick={(e) => e.stopPropagation()} className="rounded-full bg-white/10 p-2 hover:bg-white/20" title="Descargar"><Download className="h-5 w-5" /></a>}
          <button type="button" className="rounded-full bg-white/10 p-2 hover:bg-white/20" title="Cerrar"><X className="h-5 w-5" /></button>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-2">
        <img src={src} alt={name} onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-lg object-contain" />
      </div>
    </div>
  );
}

/** Vista previa del archivo elegido, antes de enviarlo (con el progreso de subida). */
export function PendingAttachment({ file, voiceSeconds, progress, onRemove }: { file: File; voiceSeconds?: number | null; progress: number | null; onRemove: () => void }) {
  const kind = voiceSeconds ? 'voice' : previewKind(file);
  const [url] = useState(() => (kind === 'image' || kind === 'video' ? URL.createObjectURL(file) : null));
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const { Icon, tint } = fileIconFor(file.name, file.type);
  return (
    <div className="relative flex items-center gap-3 rounded-2xl bg-slate-50 p-2 pr-9 dark:bg-slate-800">
      {kind === 'image' && url ? <img src={url} alt="" className="h-14 w-14 rounded-xl object-cover" />
        : kind === 'video' && url ? <video src={url} muted className="h-14 w-20 rounded-xl bg-black object-cover" />
          : <span className={cn('flex h-12 w-12 items-center justify-center rounded-xl text-white', kind === 'voice' || kind === 'audio' ? 'bg-amber-500' : tint)}>{kind === 'voice' ? <Mic className="h-5 w-5" /> : kind === 'audio' ? <Music className="h-5 w-5" /> : <Icon className="h-5 w-5" />}</span>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{kind === 'voice' ? 'Nota de voz' : file.name}</p>
        <p className="text-[11px] text-slate-500">{kind === 'voice' ? formatDuration(voiceSeconds) : formatBytes(file.size)}{progress !== null && ` · subiendo ${progress}%`}</p>
        {progress !== null && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${progress}%` }} /></div>}
      </div>
      <button type="button" onClick={onRemove} title="Quitar" className="absolute right-2 top-2 rounded-full bg-slate-200 p-1 text-slate-600 hover:bg-rose-100 hover:text-rose-600 dark:bg-slate-700 dark:text-slate-300"><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}
