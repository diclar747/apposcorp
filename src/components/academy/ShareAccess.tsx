import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Check, RefreshCw, Share2, UserCheck, UserX, Link2, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatDateTime, fullName, type UserCard } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/academy/AcademyUI';

// Compartir el aula como en Meet: código + enlace corto (oscorp.com.py/aula/CODIGO), QR y WhatsApp.
// Quien entra con el enlace pide acceso; el admin o el docente lo admite.

const shareLinkFor = (code: string) => `${window.location.origin}/aula/${code}`;

export function ShareAccessCard({ code, classroomName, requireApproval, onRegenerate }: {
  code?: string | null; classroomName: string; requireApproval: boolean; onRegenerate: () => Promise<void>;
}) {
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!code) return null;
  const link = shareLinkFor(code);
  const message = `Te invito al aula "${classroomName}" de la Academia OSCORP · Ingenio Millonario.\nEntrá con este enlace: ${link}\nCódigo del aula: ${code}`;

  const copy = async (what: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(what === 'link' ? link : code);
      setCopied(what);
      toast.success(what === 'link' ? 'Enlace copiado' : 'Código copiado');
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error('No se pudo copiar. Seleccionalo y copialo a mano.');
    }
  };
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: classroomName, text: message, url: link }); return; } catch { /* cancelado */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  };
  const regenerate = async () => {
    if (!confirm('¿Generar un código nuevo? El enlace anterior deja de funcionar.')) return;
    setBusy(true);
    try { await onRegenerate(); toast.success('Código nuevo generado'); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); } finally { setBusy(false); }
  };

  return (
    <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1b3a] via-[#122a55] to-[#0a1120] p-5 text-white shadow-xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300"><Link2 className="h-4 w-4" />Compartir el aula</p>
          <p className="font-mono text-3xl font-black tracking-[0.15em]">{code}</p>
          <p className="max-w-full truncate rounded-xl bg-white/10 px-3 py-2 font-mono text-xs text-slate-200 sm:text-sm">{link}</p>
          <p className="text-xs text-slate-300">
            {requireApproval ? 'Quien entra con el enlace pide acceso y vos lo admitís (como en Meet).' : 'Quien entra con el enlace queda inscripto al instante (sin aprobación).'}
          </p>
        </div>
        {showQr && <div className="rounded-2xl bg-white p-3"><QRCodeSVG value={link} size={132} level="M" /></div>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => copy('link')} className="rounded-xl bg-amber-400 font-black text-amber-950 hover:bg-amber-300">
          {copied === 'link' ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copiar enlace
        </Button>
        <Button onClick={share} variant="secondary" className="rounded-xl font-bold"><Share2 className="mr-1 h-4 w-4" />Compartir / WhatsApp</Button>
        <Button onClick={() => copy('code')} variant="ghost" className="rounded-xl font-bold text-white hover:bg-white/10">
          {copied === 'code' ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copiar código
        </Button>
        <Button onClick={() => setShowQr((v) => !v)} variant="ghost" className="rounded-xl font-bold text-white hover:bg-white/10"><QrCode className="mr-1 h-4 w-4" />{showQr ? 'Ocultar QR' : 'Ver QR'}</Button>
        <Button onClick={regenerate} disabled={busy} variant="ghost" className="rounded-xl font-bold text-slate-300 hover:bg-white/10"><RefreshCw className={cn('mr-1 h-4 w-4', busy && 'animate-spin')} />Nuevo código</Button>
      </div>
    </section>
  );
}

interface RequestRow { id: string; joinedAt: string; user: UserCard }

/** Pedidos para entrar al aula con el código: admitir o rechazar. */
export function AccessRequests({ requests, full, onAction }: {
  requests: RequestRow[]; full: boolean; onAction: (id: string, action: 'admit' | 'reject', ignoreCapacity?: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!requests.length) return null;
  const act = async (id: string, action: 'admit' | 'reject', ignoreCapacity = false) => {
    setBusy(id);
    try { await onAction(id, action, ignoreCapacity); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); } finally { setBusy(null); }
  };
  return (
    <Panel title={`Pidieron entrar (${requests.length})`} icon={UserCheck} className="border-amber-300 dark:border-amber-500/40">
      <ul className="space-y-2">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 p-3 dark:bg-amber-500/10">
            <span className="min-w-0">
              <span className="block truncate font-bold">{fullName(r.user)}</span>
              <span className="block truncate text-xs text-slate-500">{r.user.email} · {formatDateTime(r.joinedAt)}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy === r.id} className="rounded-xl bg-emerald-600 font-bold hover:bg-emerald-700" onClick={() => act(r.id, 'admit')}><UserCheck className="mr-1 h-4 w-4" />Admitir</Button>
              {full && <Button size="sm" variant="outline" disabled={busy === r.id} className="rounded-xl" onClick={() => act(r.id, 'admit', true)}>Admitir excediendo cupo</Button>}
              <Button size="sm" variant="outline" disabled={busy === r.id} className="rounded-xl text-rose-600" onClick={() => act(r.id, 'reject')}><UserX className="h-4 w-4" /></Button>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
