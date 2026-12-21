// El mismo mod en Modrinth y CurseForge: se reconoce por las huellas del mismo archivo
// (sha1 → Modrinth, murmur2 → CurseForge) y, si los archivos son distintos, por el modId del jar.
import type { PackFile } from '../pack/schema';
import { readModIds } from './modIds';
import { installedKeys } from './links';
export { installedKeys, type ModLinks } from './links';

/**
 * Huella de CurseForge (fileFingerprint): MurmurHash2 de 32 bits con semilla 1 sobre el archivo
 * quitando los bytes 9 (tab), 10 (\n), 13 (\r) y 32 (espacio).
 */
export function cfFingerprint(data: Uint8Array): number {
  const ws = (b: number) => b === 9 || b === 10 || b === 13 || b === 32;
  let len = 0;
  for (let i = 0; i < data.length; i++) if (!ws(data[i])) len++;
  const m = 0x5bd1e995;
  let h = (1 ^ len) >>> 0; let k = 0; let shift = 0;
  for (let i = 0; i < data.length; i++) {
    const b = data[i]; if (ws(b)) continue;
    k |= b << shift; shift += 8;
    if (shift === 32) {
      k = Math.imul(k, m); k ^= k >>> 24; k = Math.imul(k, m);
      h = Math.imul(h, m) ^ k;
      k = 0; shift = 0;
    }
  }
  if (shift > 0) { h ^= k; h = Math.imul(h, m); }
  h ^= h >>> 13; h = Math.imul(h, m); h ^= h >>> 15;
  return h >>> 0;
}

export type LinkIo = {
  /** Bytes del archivo (del pack o descargado). null = no se pudo leer. */
  bytes: (f: PackFile) => Promise<Uint8Array | null>;
  /** Modrinth: sha1 → proyecto (POST /v2/version_files). */
  modrinthBySha1: (sha1s: string[]) => Promise<Record<string, { projectId: string }>>;
  /** CurseForge: huella → proyecto (POST /v1/fingerprints). null = sin llave de CurseForge. */
  curseforgeByFingerprint: ((fps: number[]) => Promise<Map<number, { projectId: number }>>) | null;
};

/**
 * Llena `links` (ids en ambas páginas) y `modIds` de los archivos que no los tienen.
 * Solo baja el archivo cuando hace falta: mods (para el modId) y los que necesitan la huella de CurseForge.
 * Devuelve la lista nueva y cuáles cambiaron (por ruta). Errores de red: el archivo queda sin revisar.
 */
export async function linkFiles(files: PackFile[], io: LinkIo, concurrency = 4): Promise<{ files: PackFile[]; changed: string[] }> {
  const todo = files.filter(f => !f.links || (isMod(f) && !f.modIds));
  if (!todo.length) return { files, changed: [] };
  const fp = new Map<string, number>(); const ids = new Map<string, string[]>();
  let next = 0;
  const work = async () => {
    while (next < todo.length) {
      const f = todo[next++];
      const needCf = wantsFp(f, io);
      if (!needCf && !(isMod(f) && !f.modIds)) continue;
      const data = await io.bytes(f).catch(() => null);
      if (!data) continue;
      if (needCf) fp.set(f.file, cfFingerprint(data));
      if (isMod(f)) ids.set(f.file, readModIds(Buffer.from(data.buffer, data.byteOffset, data.byteLength)));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, work));

  const unlinked = todo.filter(f => !f.links);
  let mr: Record<string, { projectId: string }> | null = {}; let cf: Map<number, { projectId: number }> | null = new Map();
  const sha1s = unlinked.filter(f => f.source !== 'modrinth').map(f => f.sha1);
  if (sha1s.length) mr = await io.modrinthBySha1(sha1s).catch(() => null);
  const fps = [...new Set(unlinked.map(f => fp.get(f.file)).filter((n): n is number => n !== undefined))];
  if (fps.length && io.curseforgeByFingerprint) cf = await io.curseforgeByFingerprint(fps).catch(() => null);

  const changed: string[] = [];
  const out = files.map(f => {
    if (!todo.includes(f)) return f;
    let n: PackFile = f;
    if (!f.links) {
      const own = f.source === 'modrinth' ? f.projectId : mr?.[f.sha1]?.projectId;
      const cfId = f.source === 'curseforge' ? f.projectId : cf?.get(fp.get(f.file) ?? -1)?.projectId;
      // Se marca como revisado solo si las consultas que tocaban salieron bien (si no, se reintenta otra vez).
      const mrDone = f.source === 'modrinth' || mr !== null;
      const cfDone = !wantsFp(f, io) || (fp.has(f.file) && cf !== null);
      if (mrDone && cfDone) n = { ...n, links: { ...(own ? { modrinth: own } : {}), ...(cfId ? { curseforge: cfId } : {}) } };
    }
    if (isMod(f) && !f.modIds && ids.has(f.file)) n = { ...n, modIds: ids.get(f.file)! };
    if (n !== f) changed.push(f.file);
    return n;
  });
  return { files: out, changed };
}

const isMod = (f: PackFile) => f.file.startsWith('mods/');
/** Se calcula la huella de CurseForge de mods y archivos propios (resource packs y shaders de Modrinth pueden pesar mucho). */
const wantsFp = (f: PackFile, io: LinkIo) => !f.links && f.source !== 'curseforge' && !!io.curseforgeByFingerprint && (isMod(f) || f.source === 'embedded');
const base = (f: string) => f.split('/').pop() ?? f;
/** ids que declaran casi todos los jars y no sirven para comparar. */
const COMMON = new Set(['minecraft', 'java', 'forge', 'neoforge', 'fabric', 'fabricloader', 'quilt_loader']);

/**
 * «Parece el mismo mod»: otro archivo del pack declara el mismo modId pero no es el mismo archivo ni el mismo proyecto.
 * Solo es aviso (puede ser un addon que reutiliza el id).
 */
export function lookalikes(files: PackFile[], file: string): { file: string; modId: string }[] {
  const me = files.find(f => f.file === file); if (!me?.modIds?.length) return [];
  const myIds = me.modIds; const mine = new Set(installedKeys(me)); const out: { file: string; modId: string }[] = [];
  for (const o of files) {
    if (o.file === file || !o.modIds?.length || o.sha1 === me.sha1) continue;
    if (installedKeys(o).some(k => mine.has(k))) continue;
    const id = o.modIds.find(x => !COMMON.has(x) && myIds.includes(x));
    if (id) out.push({ file: base(o.file), modId: id });
  }
  return out;
}
