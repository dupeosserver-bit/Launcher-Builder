import type { PackFile } from '../pack/schema';
import type { Candidate, Dep, Source } from './types';
import { installedKeys } from '../mods/links';

/** keys: «fuente:proyecto» en las dos páginas (el mismo mod bajado de CurseForge cuenta como instalado en Modrinth). */
export type Existing = { source: PackFile['source']; projectId?: string; file: string; sha1: string; keys?: string[] };
export type Getter = (source: Source, dep: Dep) => Promise<Candidate | null>;
type Match = { e: Existing; by: 'project' | 'sha1' | 'file' | 'name' };

const base = (f: string) => f.split('/').pop() ?? f;
export const toExisting = (f: PackFile): Existing => ({ source: f.source, projectId: f.source === 'embedded' ? undefined : String(f.projectId), file: f.file, sha1: f.sha1, keys: installedKeys(f) });
/** Nombre sin versión ni extensión: "sodium-fabric-0.5.jar" → "sodiumfabric". */
export const stem = (f: string) => base(f).toLowerCase().replace(/\.(jar|zip)$/, '').split(/[-_ +]v?\d/)[0].replace(/[^a-z]/g, '');

export function findDuplicate(existing: Existing[], c: Candidate): Match | null {
  for (const e of existing) {
    if ((e.source === c.source && e.projectId === c.projectId) || e.keys?.includes(`${c.source}:${c.projectId}`)) return { e, by: 'project' };
    if (e.sha1 === c.entry.sha1) return { e, by: 'sha1' };
    if (base(e.file).toLowerCase() === base(c.entry.file).toLowerCase()) return { e, by: 'file' };
  }
  const name = stem(c.entry.file);
  const n = existing.find(e => name.length >= 3 && stem(e.file) === name);
  return n ? { e: n, by: 'name' } : null;
}

/** El elegido + sus dependencias requeridas (recursivo, sin repetir), con avisos para el creador.
 *  reused: archivos que ya estaban en el pack y cubren al elegido (picked) o a una de sus dependencias. */
export async function resolveAdd(existing: Existing[], picked: Candidate, get: Getter, max = 50): Promise<{ add: Candidate[]; warnings: string[]; reused: { file: string; picked: boolean }[] }> {
  const add: Candidate[] = []; const warnings: string[] = []; const seen = new Set<string>();
  const reused: { file: string; picked: boolean }[] = [];
  const all = () => [...existing, ...add.map(a => toExisting(a.entry))];
  const queue: Candidate[] = [picked];
  while (queue.length && add.length < max) {
    const c = queue.shift()!; const key = `${c.source}:${c.projectId}`;
    if (seen.has(key)) continue; seen.add(key);
    const dup = findDuplicate(all(), c);
    if (dup) {
      if (existing.includes(dup.e)) reused.push({ file: dup.e.file, picked: c === picked });
      if (c === picked) warnings.push(`"${c.title}" ya está en el pack (${base(dup.e.file)}). Quita el anterior si quieres cambiarlo.`);
      else if (dup.by === 'name') warnings.push(`Se asume que ${base(dup.e.file)} cubre la dependencia "${c.title}".`);
      continue;
    }
    add.push(c);
    if (c.entry.source === 'curseforge' && !c.entry.url)
      warnings.push(`"${c.title}" no permite descarga automática: los jugadores lo bajarán a mano desde CurseForge.`);
    for (const d of c.deps) {
      if (d.type === 'incompatible') {
        const hit = all().find(e => e.source === c.source && e.projectId === d.projectId);
        if (hit) warnings.push(`"${c.title}" es incompatible con ${base(hit.file)}.`);
        continue;
      }
      // Dependencias externas (sin id) o proyectos borrados no deben impedir añadir el mod elegido.
      if (!d.projectId && !d.versionId) { warnings.push(`No se pudo resolver una dependencia de "${c.title}" (externa, sin id).`); continue; }
      let dc: Candidate | null = null;
      try { dc = await get(c.source, d); }
      catch (e) { warnings.push(`No se pudo resolver una dependencia de "${c.title}" (${d.projectId ?? d.versionId}): ${(e as Error).message}`); continue; }
      if (dc) queue.push(dc);
      else warnings.push(`No hay versión compatible de una dependencia de "${c.title}" (${d.projectId ?? d.versionId}).`);
    }
  }
  return { add, warnings, reused };
}
