import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Video, Music, Image as ImageIcon, Package, Link2, Upload, Download, Eye, Trash2, Search, Loader2, X, Library, RefreshCw, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatDate, fullName } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SecureViewer } from '@/components/shared/SecureViewer';
import { EmptyState } from '@/components/academy/AcademyUI';

// Biblioteca del aula (o general): archivos en el almacenamiento propio de OSCORP, con permisos de ver y descargar.

interface Resource {
  id: string; title: string; description?: string | null; folder: string; kind: string; mimeType?: string | null; size: number; version: number;
  visibility: string; downloadable: boolean; views: number; downloads: number; createdAt: string; storageKey?: string | null; url?: string | null;
  author: { id: string; firstName: string; lastName: string };
}

const KIND = {
  document: { label: 'Documentos', icon: FileText, tint: 'text-rose-600 bg-rose-50 dark:bg-rose-500/10' },
  video: { label: 'Videos', icon: Video, tint: 'text-sky-600 bg-sky-50 dark:bg-sky-500/10' },
  audio: { label: 'Audios', icon: Music, tint: 'text-violet-600 bg-violet-50 dark:bg-violet-500/10' },
  image: { label: 'Imágenes', icon: ImageIcon, tint: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10' },
  package: { label: 'Paquetes', icon: Package, tint: 'text-amber-600 bg-amber-50 dark:bg-amber-500/10' },
  link: { label: 'Enlaces', icon: Link2, tint: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-500/10' },
  activity: { label: 'Actividades', icon: FileText, tint: 'text-teal-600 bg-teal-50 dark:bg-teal-500/10' },
} as const;
const kindOf = (k: string) => KIND[k as keyof typeof KIND] ?? KIND.document;

const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

/** Sube un archivo directo al almacenamiento con el enlace firmado y avisa el progreso. */
const putFile = (url: string, file: File, contentType: string, onProgress: (p: number) => void) => new Promise<void>((resolve, reject) => {
  const xhr = new XMLHttpRequest();
  xhr.open('PUT', url);
  xhr.setRequestHeader('Content-Type', contentType);
  xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
  xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`El almacenamiento respondió ${xhr.status}`)));
  xhr.onerror = () => reject(new Error('No se pudo subir el archivo'));
  xhr.send(file);
});

export function LibraryPanel({ classroomId }: { classroomId?: string | null }) {
  const [rows, setRows] = useState<Resource[] | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [usage, setUsage] = useState<{ used?: number; quota?: number | null }>({});
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [replacing, setReplacing] = useState<Resource | null>(null);
  const [viewing, setViewing] = useState<{ url: string; type: 'pdf' | 'video' | 'audio' | 'doc'; title: string } | null>(null);
  const [imageView, setImageView] = useState<string | null>(null);

  const load = useCallback(() => {
    academyApi.library.list(classroomId).then((r) => { setRows(r.resources); setCanUpload(r.canUpload); setUsage({ used: r.usedBytes, quota: r.quotaBytes }); }).catch((e) => { setError(errMsg(e)); setRows([]); });
  }, [classroomId]);
  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => (rows ?? []).filter((r) => (filter === 'all' || r.kind === filter) && (!q || `${r.title} ${r.folder} ${r.description ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [rows, filter, q]);
  const folders = useMemo(() => [...new Set(visible.map((r) => r.folder))], [visible]);
  const counts = useMemo(() => (rows ?? []).reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.kind]: (acc[r.kind] ?? 0) + 1 }), {}), [rows]);

  const open = async (r: Resource) => {
    try {
      const { url } = await academyApi.library.open(r.id);
      if (r.kind === 'link' || !r.storageKey) { window.open(url, '_blank', 'noopener'); return; }
      if (r.kind === 'image') { setImageView(url); return; }
      if (r.kind === 'video') setViewing({ url, type: 'video', title: r.title });
      else if (r.kind === 'audio') setViewing({ url, type: 'audio', title: r.title });
      else if (r.mimeType === 'application/pdf') setViewing({ url, type: 'pdf', title: r.title });
      else window.open(url, '_blank', 'noopener');
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const download = async (r: Resource) => {
    try { const { url } = await academyApi.library.open(r.id, true); window.location.href = url; } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (r: Resource) => {
    if (!confirm(`¿Borrar "${r.title}"? No se puede deshacer.`)) return;
    try { await academyApi.library.remove(r.id); toast.success('Material borrado'); load(); } catch (e) { toast.error(errMsg(e)); }
  };

  if (error && rows?.length === 0) return <EmptyState icon={Lock} title="Biblioteca no disponible" text={error} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setFilter('all')} className={cn('rounded-full px-3 py-1.5 text-xs font-bold', filter === 'all' ? 'bg-[#0b1b3a] text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>Todos ({rows?.length ?? 0})</button>
          {Object.entries(KIND).filter(([k]) => counts[k]).map(([k, v]) => (
            <button key={k} onClick={() => setFilter(k)} className={cn('rounded-full px-3 py-1.5 text-xs font-bold', filter === k ? 'bg-[#0b1b3a] text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>{v.label} ({counts[k]})</button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="h-10 w-48 rounded-xl pl-9" placeholder="Buscar archivos" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {canUpload && <Button onClick={() => setUploadOpen(true)} className="h-10 rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400"><Upload className="mr-1 h-4 w-4" />Subir</Button>}
        </div>
      </div>
      {canUpload && usage.quota ? (
        <div className="max-w-sm">
          <div className="mb-1 flex justify-between text-[11px] text-slate-500"><span>Espacio usado</span><span>{bytes(usage.used ?? 0)} de {bytes(usage.quota)}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-amber-500" style={{ width: `${Math.min(100, ((usage.used ?? 0) / usage.quota) * 100)}%` }} /></div>
        </div>
      ) : null}

      {rows === null ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-amber-500" /> : visible.length === 0 ? (
        <EmptyState icon={Library} title={rows.length ? 'No hay archivos con ese filtro' : 'Todavía no hay materiales'} text={canUpload ? 'Subí guías, presentaciones, planillas, videos o audios para tus alumnos.' : 'Cuando el docente suba materiales, aparecen acá.'} />
      ) : (
        folders.map((folder) => (
          <section key={folder} className="space-y-2">
            <h3 className="px-1 text-xs font-black uppercase tracking-widest text-slate-400">{folder}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visible.filter((r) => r.folder === folder).map((r) => {
                const k = kindOf(r.kind);
                return (
                  <article key={r.id} className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-start gap-3">
                      <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', k.tint)}><k.icon className="h-5 w-5" /></div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 font-black leading-tight">{r.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {r.storageKey ? bytes(r.size) : 'Enlace'}{r.version > 1 ? ` · v${r.version}` : ''} · {formatDate(r.createdAt)}
                          {r.visibility === 'staff' && ' · solo equipo'}
                        </p>
                      </div>
                    </div>
                    {r.description && <p className="line-clamp-2 text-xs text-slate-500">{r.description}</p>}
                    <p className="text-[11px] text-slate-400">{fullName(r.author)} · {r.views} vistas{r.storageKey ? ` · ${r.downloads} descargas` : ''}</p>
                    <div className="mt-auto flex flex-wrap gap-2">
                      <Button size="sm" className="rounded-xl bg-[#0b1b3a] font-bold text-white hover:bg-[#122a55]" onClick={() => open(r)}><Eye className="mr-1 h-4 w-4" />{r.kind === 'link' ? 'Abrir' : r.kind === 'video' || r.kind === 'audio' ? 'Reproducir' : 'Ver'}</Button>
                      {r.storageKey && (r.downloadable || canUpload) && <Button size="sm" variant="outline" className="rounded-xl" onClick={() => download(r)}><Download className="mr-1 h-4 w-4" />Descargar</Button>}
                      {canUpload && r.storageKey && <Button size="sm" variant="ghost" className="rounded-xl" title="Subir nueva versión" onClick={() => setReplacing(r)}><RefreshCw className="h-4 w-4" /></Button>}
                      {canUpload && <Button size="sm" variant="ghost" className="rounded-xl text-rose-600" title="Borrar" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></Button>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      <UploadDialog key={uploadOpen ? 'up-open' : 'up-closed'} open={uploadOpen} onOpenChange={setUploadOpen} classroomId={classroomId ?? null} folders={[...new Set((rows ?? []).map((r) => r.folder))]} onDone={load} />
      <UploadDialog key={replacing ? `rep-${replacing.id}` : 'rep-none'} open={!!replacing} onOpenChange={(o) => !o && setReplacing(null)} classroomId={classroomId ?? null} folders={[]} replace={replacing} onDone={load} />
      {viewing && (
        <div className="fixed inset-0 z-50 bg-black/90 p-2 sm:p-6">
          <SecureViewer url={viewing.url} type={viewing.type} title={viewing.title} onClose={() => setViewing(null)} allowExternalViewer={false} />
        </div>
      )}
      <Dialog open={!!imageView} onOpenChange={(o) => !o && setImageView(null)}>
        <DialogContent className="max-w-3xl p-2">{imageView && <img src={imageView} alt="" className="w-full rounded-xl" />}</DialogContent>
      </Dialog>
    </div>
  );
}

function UploadDialog({ open, onOpenChange, classroomId, folders, replace, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; classroomId: string | null; folders: string[]; replace?: Resource | null; onDone: () => void;
}) {
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [folder, setFolder] = useState('General');
  const [downloadable, setDownloadable] = useState(true);
  const [staffOnly, setStaffOnly] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  const pick = (f?: File) => {
    if (!f) return;
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (mode === 'link' && !replace) {
        await academyApi.library.create({ classroomId, url, title, description, folder, visibility: staffOnly ? 'staff' : 'members', downloadable });
      } else {
        if (!file) { toast.error('Elegí un archivo'); return; }
        const mimeType = file.type || 'application/octet-stream';
        const up = await academyApi.library.requestUpload({ classroomId, filename: file.name, mimeType, size: file.size });
        setProgress(0);
        await putFile(up.uploadUrl, file, mimeType, setProgress);
        if (replace) await academyApi.library.replaceFile(replace.id, up.key);
        else await academyApi.library.create({ classroomId, key: up.key, mimeType, title, description, folder, visibility: staffOnly ? 'staff' : 'members', downloadable });
      }
      toast.success(replace ? 'Nueva versión subida' : 'Material agregado');
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setProgress(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => progress === null && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">{replace ? `Nueva versión: ${replace.title}` : 'Subir material'}</DialogTitle>
          <DialogDescription>PDF, Word, Excel, PowerPoint, videos, audios, imágenes o ZIP (hasta 2 GB). Se guarda en el almacenamiento propio de OSCORP.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {!replace && (
            <div className="grid grid-cols-2 gap-2">
              {(['file', 'link'] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={cn('rounded-xl border p-2.5 text-sm font-bold', mode === m ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300' : 'border-slate-200 dark:border-slate-700')}>
                  {m === 'file' ? 'Archivo' : 'Enlace'}
                </button>
              ))}
            </div>
          )}
          {mode === 'file' || replace ? (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center hover:border-amber-400 dark:border-slate-700">
              <Upload className="h-8 w-8 text-amber-500" />
              <span className="text-sm font-bold">{file ? file.name : 'Elegí un archivo'}</span>
              {file && <span className="text-xs text-slate-500">{bytes(file.size)}</span>}
              <input type="file" className="hidden" onChange={(e) => pick(e.target.files?.[0])} accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.mp4,.webm,.mov,.mp3,.m4a,.wav,.ogg,.jpg,.jpeg,.png,.webp,.gif,.zip" />
            </label>
          ) : (
            <div className="space-y-1.5"><Label htmlFor="lib-url" className="font-bold">Enlace</Label><Input id="lib-url" className="h-11 rounded-xl" placeholder="https://..." value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          )}
          {!replace && (
            <>
              <div className="space-y-1.5"><Label htmlFor="lib-title" className="font-bold">Título</Label><Input id="lib-title" className="h-11 rounded-xl" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required /></div>
              <div className="space-y-1.5">
                <Label htmlFor="lib-folder" className="font-bold">Carpeta / tema</Label>
                <Input id="lib-folder" list="lib-folders" className="h-11 rounded-xl" value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={60} />
                <datalist id="lib-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
              </div>
              <div className="space-y-1.5"><Label htmlFor="lib-desc" className="font-bold">Descripción (opcional)</Label><Input id="lib-desc" className="h-11 rounded-xl" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} /></div>
              <label className="flex items-center justify-between text-sm"><span>Los alumnos pueden descargarlo</span><Switch checked={downloadable} onCheckedChange={setDownloadable} /></label>
              <label className="flex items-center justify-between text-sm"><span>Solo para el equipo del aula</span><Switch checked={staffOnly} onCheckedChange={setStaffOnly} /></label>
            </>
          )}
          {progress !== null && (
            <div><div className="mb-1 flex justify-between text-xs"><span>Subiendo…</span><span>{progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full bg-amber-500 transition-all" style={{ width: `${progress}%` }} /></div></div>
          )}
          <Button type="submit" disabled={progress !== null} className="h-12 w-full rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
            {progress !== null ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{replace ? 'Subir versión' : 'Guardar'}
          </Button>
          {progress === null && <button type="button" onClick={() => onOpenChange(false)} className="mx-auto flex items-center gap-1 text-xs text-slate-500"><X className="h-3 w-3" />Cancelar</button>}
        </form>
      </DialogContent>
    </Dialog>
  );
}
