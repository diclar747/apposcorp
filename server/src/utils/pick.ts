/* eslint-disable @typescript-eslint/no-explicit-any */
/** Toma del cuerpo solo los campos editables (así nadie cambia dueños, ids u otros campos internos). */
export const pick = <K extends string>(body: Record<string, any> | undefined, keys: readonly K[]): Partial<Record<K, any>> =>
  Object.fromEntries(keys.filter((k) => body?.[k] !== undefined).map((k) => [k, body![k]])) as Partial<Record<K, any>>;
