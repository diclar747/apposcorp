/** Id de la cuenta dueña del token que este navegador está usando (sin validar la firma: eso lo hace el servidor). */
export const currentTokenUserId = (): string | null => {
  const token = localStorage.getItem('oscorp-token') || sessionStorage.getItem('oscorp-token');
  try {
    const payload = token?.split('.')[1];
    return payload ? JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).userId ?? null : null;
  } catch {
    return null;
  }
};
