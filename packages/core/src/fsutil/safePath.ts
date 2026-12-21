import path from 'node:path';

export function safeJoin(root: string, rel: string): string {
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith('/') || rel.startsWith('\\'))
    throw new Error(`Ruta insegura: ${rel}`);
  const base = path.resolve(root);
  const full = path.resolve(base, rel);
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error(`Ruta insegura: ${rel}`);
  return full;
}

/** Id de proyecto / instancia: minúsculas, números y «-» (nunca vacío, «.» ni «..»). */
export const SAFE_ID_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;
/** Carpeta de un id dentro de root; nunca la propia root (un id vacío o «.» borraría todo). */
export function safeChild(root: string, id: string): string {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) throw new Error(`Id no válido: ${String(id).slice(0, 80)}`);
  return safeJoin(root, id);
}
