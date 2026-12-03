import { AcademyAdminNav } from '@/components/academy/AcademyAdminNav';
import { LibraryPanel } from '@/components/academy/LibraryPanel';

/** Biblioteca general de la Academia: la ven todos los miembros con membresía activa. */
export default function AcademyLibrary() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Biblioteca general</h1>
        <p className="text-sm text-slate-500">Materiales para todos los miembros. Los de cada aula se cargan desde el aula.</p>
      </div>
      <AcademyAdminNav />
      <LibraryPanel classroomId={null} />
    </div>
  );
}
