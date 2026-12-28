import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Store } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores';
import { homeFor } from '@/lib/access';
import { Button } from '@/components/ui/button';

/** Lo que ve en /vendedor una cuenta que todavía no tiene tienda (p. ej. un cliente que toca "Vender"). */
export default function OpenStorePage() {
  const { user, addRole, fetchCurrentUser } = useAuthStore();
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const open = async () => {
    setBusy(true);
    const ok = await addRole('seller');
    if (ok) {
      await fetchCurrentUser();
      toast.success('¡Tu tienda está creada! Completá sus datos para empezar a vender.');
      navigate('/vendedor', { replace: true });
    } else {
      toast.error(useAuthStore.getState().error || 'No se pudo crear la tienda');
    }
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-4 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-lg dark:border-slate-800 dark:bg-slate-900">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10"><Store className="h-7 w-7" /></span>
        <h1 className="mt-4 text-xl font-black text-slate-900 dark:text-white">Tu cuenta todavía no tiene tienda</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Abrí tu tienda en OSCORP con esta misma cuenta ({user?.email}). Tu billetera, tus compras y tus cursos siguen igual.
        </p>
        <Button onClick={open} disabled={busy} className="mt-6 h-11 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-700">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Store className="mr-2 h-4 w-4" />}Abrir mi tienda
        </Button>
        <Button asChild variant="ghost" className="mt-2 w-full rounded-xl">
          <Link to={homeFor(user?.roles)}><ArrowLeft className="mr-2 h-4 w-4" />Volver a mi cuenta</Link>
        </Button>
      </div>
    </div>
  );
}
