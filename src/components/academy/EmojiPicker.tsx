import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EMOJI_CATEGORIES, getRecentEmojis, pushRecentEmoji } from '@/lib/emojis';

/** Selector de emojis propio (emojis nativos, sin servicios externos). Se cierra al tocar afuera o con Escape. */
export function EmojiPicker({ onPick, onClose, className, dark }: { onPick: (emoji: string) => void; onClose: () => void; className?: string; dark?: boolean }) {
  const [recent] = useState(getRecentEmojis);
  const [tab, setTab] = useState(() => (getRecentEmojis().length ? 'recent' : EMOJI_CATEGORIES[0].key));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    // Se registra en el próximo ciclo para no cerrarse con el mismo toque que lo abrió
    const t = setTimeout(() => { document.addEventListener('pointerdown', onDown); document.addEventListener('keydown', onKey); });
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const list = tab === 'recent' ? recent : EMOJI_CATEGORIES.find((c) => c.key === tab)?.emojis ?? [];
  const pick = (e: string) => { pushRecentEmoji(e); onPick(e); };

  return (
    <div ref={ref} role="dialog" aria-label="Elegir emoji"
      className={cn('z-40 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl shadow-2xl ring-1', dark ? 'bg-[#0b1b3a] ring-white/15 text-white' : 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-700', className)}>
      <div className={cn('flex gap-0.5 overflow-x-auto border-b p-1.5', dark ? 'border-white/10' : 'border-slate-100 dark:border-slate-800')}>
        {recent.length > 0 && (
          <button type="button" onClick={() => setTab('recent')} title="Recientes" className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tab === 'recent' ? 'bg-amber-400/25' : 'hover:bg-slate-500/10')}><Clock className="h-4 w-4 opacity-70" /></button>
        )}
        {EMOJI_CATEGORIES.map((c) => (
          <button key={c.key} type="button" onClick={() => setTab(c.key)} title={c.label} className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lg', tab === c.key ? 'bg-amber-400/25' : 'hover:bg-slate-500/10')}>{c.icon}</button>
        ))}
      </div>
      <p className="px-3 pt-2 text-[11px] font-bold uppercase tracking-wider opacity-60">{tab === 'recent' ? 'Recientes' : EMOJI_CATEGORIES.find((c) => c.key === tab)?.label}</p>
      <div className="grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto p-2">
        {list.map((e) => (
          <button key={e} type="button" onClick={() => pick(e)} className="flex h-9 w-full items-center justify-center rounded-lg text-[22px] leading-none transition hover:scale-110 hover:bg-slate-500/10">{e}</button>
        ))}
      </div>
    </div>
  );
}
