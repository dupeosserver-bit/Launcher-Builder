// 0.2.36 · Caché en disco para listas que casi no cambian (juegos de CurseForge y de Nexus): al volver a abrir la app
// no se piden otra vez a internet. `tag` separa por llave (se guarda un hash, nunca la llave).
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';

export const tagOf = (secret: string) => secret ? crypto.createHash('sha256').update(secret).digest('hex').slice(0, 16) : '';

export async function diskCached<T>(file: string | undefined, ttlMs: number, tag: string, fn: () => Promise<T>, now = Date.now): Promise<T> {
  if (file) try {
    const c = JSON.parse(await fs.promises.readFile(file, 'utf8')) as { at?: number; tag?: string; v?: T };
    if (c && typeof c.at === 'number' && c.tag === tag && now() - c.at < ttlMs && c.v != null) return c.v;
  } catch { /* sin copia o dañada: se pide de nuevo */ }
  const v = await fn();
  if (file) await fs.promises.mkdir(path.dirname(file), { recursive: true })
    .then(() => fs.promises.writeFile(file, JSON.stringify({ at: now(), tag, v }))).catch(() => {});
  return v;
}
