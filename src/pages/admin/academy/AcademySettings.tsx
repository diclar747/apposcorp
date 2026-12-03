import { useEffect, useState } from 'react';
import { Settings2, History, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { academyApi } from '@/lib/api';
import { formatDateTime, fullName, type UserCard } from '@/lib/academy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { Panel } from '@/components/academy/AcademyUI';

interface Settings { maxLive: number; graceDays: number; waitlistEnabled: boolean; storageQuotaMb: number }
interface AuditRow { id: string; action: string; entity: string; entityId?: string | null; details?: Record<string, unknown> | null; createdAt: string; actor?: UserCard | null }

const ACTION_LABEL: Record<string, string> = {
  'staff.assign': 'Habilitó un capacitador', 'staff.update': 'Editó un capacitador', 'staff.remove': 'Quitó un capacitador',
  'classroom.create': 'Creó un aula', 'classroom.update': 'Cambió un aula', 'classroom.delete': 'Eliminó un aula',
  'classroom.staff.assign': 'Asignó capacitador a un aula', 'classroom.staff.remove': 'Quitó capacitador de un aula',
  'enrollment.add': 'Inscribió a un alumno', 'enrollment.approve': 'Aprobó un pago de aula', 'enrollment.reject': 'Rechazó un pago de aula',
  'enrollment.remove': 'Quitó a un alumno', 'enrollment.activate': 'Dio lugar a un alumno', 'enrollment.join': 'Alumno se inscribió',
  'enrollment.purchase': 'Alumno compró un aula', 'enrollment.request': 'Alumno envió comprobante', 'enrollment.leave': 'Alumno dejó un aula',
  'session.create': 'Programó una clase', 'session.update': 'Reprogramó una clase', 'session.cancel': 'Canceló una clase',
  'plan.create': 'Creó un plan', 'plan.update': 'Editó un plan', 'plan.delete': 'Eliminó un plan',
  'membership.approve': 'Aprobó una membresía', 'membership.reject': 'Rechazó una membresía', 'membership.grant': 'Otorgó una membresía',
  'membership.extend': 'Extendió una membresía', 'membership.suspend': 'Suspendió una membresía', 'membership.reactivate': 'Reactivó una membresía',
  'membership.purchase': 'Alumno compró membresía', 'membership.request': 'Alumno envió comprobante', 'membership.expired': 'Venció una membresía',
  'graduate.mark': 'Marcó egresado', 'graduate.unmark': 'Desmarcó egresado', 'settings.update': 'Cambió la configuración',
};

export default function AcademySettings() {
  const [s, setS] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [audit, setAudit] = useState<AuditRow[]>([]);

  const loadAudit = () => academyApi.admin.audit(150).then(setAudit).catch(() => {});
  useEffect(() => { academyApi.admin.settings().then(setS).catch(() => {}); loadAudit(); }, []);

  const save = async () => {
    if (!s) return;
    setSaving(true);
    try { setS(await academyApi.admin.updateSettings({ ...s })); toast.success('Configuración guardada'); loadAudit(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Error'); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Configuración de la Academia</h1>
        <p className="text-sm text-slate-500">Límites generales y registro de cambios.</p>
      </div>
      <AcademyAdminNav />

      <Panel title="Límites" icon={Settings2}>
        {!s ? <p className="text-sm text-slate-500">Cargando...</p> : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="as-live" className="font-bold">Máximo de personas en una clase en vivo</Label>
              <Input id="as-live" type="number" min={2} max={500} className="h-11 w-32 rounded-xl" value={s.maxLive} onChange={(e) => setS({ ...s, maxLive: parseInt(e.target.value, 10) || 2 })} />
              <p className="text-xs text-slate-500">Tope para todas las aulas, contando al docente. Hoy: 10. Ninguna aula puede superarlo.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-grace" className="font-bold">Días de gracia al vencer una membresía</Label>
              <Input id="as-grace" type="number" min={0} max={60} className="h-11 w-32 rounded-xl" value={s.graceDays} onChange={(e) => setS({ ...s, graceDays: parseInt(e.target.value, 10) || 0 })} />
              <p className="text-xs text-slate-500">Durante estos días el alumno sigue entrando; después se suspende solo lo pago.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-quota" className="font-bold">Almacenamiento por aula (MB)</Label>
              <Input id="as-quota" type="number" min={10} className="h-11 w-32 rounded-xl" value={s.storageQuotaMb} onChange={(e) => setS({ ...s, storageQuotaMb: parseInt(e.target.value, 10) || 10 })} />
              <p className="text-xs text-slate-500">Se aplica a la biblioteca de cada aula.</p>
            </div>
            <label className="flex items-start justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <span><span className="block font-bold">Lista de espera</span><span className="text-xs text-slate-500">Cuando un aula se llena, los nuevos quedan en espera y entran solos al liberarse un lugar.</span></span>
              <Switch checked={s.waitlistEnabled} onCheckedChange={(v) => setS({ ...s, waitlistEnabled: v })} />
            </label>
          </div>
        )}
        <Button onClick={save} disabled={!s || saving} className="mt-5 rounded-xl bg-amber-500 font-black text-amber-950 hover:bg-amber-400">
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar
        </Button>
      </Panel>

      <Panel title="Auditoría" icon={History}>
        {audit.length === 0 ? <p className="text-sm text-slate-500">Sin movimientos todavía.</p> : (
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {audit.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="min-w-0"><b>{a.actor ? fullName(a.actor) : 'Sistema'}</b> · {ACTION_LABEL[a.action] ?? a.action}</span>
                <span className="shrink-0 text-xs text-slate-500">{formatDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
