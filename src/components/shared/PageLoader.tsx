/** Indicador liviano mientras se descarga una pantalla (carga diferida). */
export function PageLoader() {
  return (
    <div className="flex min-h-[40vh] w-full items-center justify-center" role="status" aria-label="Cargando">
      <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-slate-200 border-t-blue-600 dark:border-slate-700 dark:border-t-amber-400" />
    </div>
  );
}
