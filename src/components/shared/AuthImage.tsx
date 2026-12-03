import { useEffect, useState } from 'react';

// Imagen protegida: se pide con el token de la sesión (un <img src> no puede mandarlo) y se muestra como blob.
// Los documentos de créditos guardados como /api/uploads/documents/<archivo> se sirven por la ruta autenticada.

const getToken = () => localStorage.getItem('oscorp-token') || sessionStorage.getItem('oscorp-token');

const protectedFileUrl = (url: string) => {
  const match = url.match(/^\/api\/uploads\/documents\/([^/?#]+)$/);
  return match ? `/api/credits/documents/file/${match[1]}` : url;
};

export function AuthImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let revoked = false;
    let created: string | null = null;
    const token = getToken();
    fetch(protectedFileUrl(src), { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        if (revoked) return;
        created = URL.createObjectURL(blob);
        setBlobUrl(created);
      })
      .catch(() => !revoked && setFailed(true));
    return () => {
      revoked = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [src]);

  if (failed) {
    return <div className={className} title="Archivo no disponible"><span className="sr-only">{alt}</span></div>;
  }
  if (!blobUrl) return <div className={`${className ?? ''} animate-pulse bg-gray-100 dark:bg-slate-800`} />;
  return <img src={blobUrl} alt={alt} className={className} />;
}
