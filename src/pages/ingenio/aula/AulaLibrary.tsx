import { AulaNav } from '@/components/academy/AulaNav';
import { LibraryPanel } from '@/components/academy/LibraryPanel';

/** Biblioteca general de la Academia (para miembros con membresía activa). */
export default function AulaLibrary() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Biblioteca de recursos</h1>
        <p className="text-sm text-slate-500">Guías, plantillas, presentaciones, videos y audios de la Academia.</p>
      </div>
      <AulaNav />
      <LibraryPanel classroomId={null} />
    </div>
  );
}
