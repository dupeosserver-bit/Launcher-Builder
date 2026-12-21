// Cambiar de loader o de versión de Minecraft con mods dentro: qué mods dejan de servir y si hay versión para lo nuevo.
// Sin Electron: se prueba con un «best» falso.
import fs from 'node:fs'; import path from 'node:path';
import { readModMeta, checkModCompat } from '@lp/core/src/mods/modCompat';
import type { LoaderType, PackFile } from '@lp/core/src/pack/schema';
import type { Candidate, Source } from '@lp/core/src/sources/types';

/** update = hay otra versión del mod que sí sirve (se cambia); remove = no hay (se quita). */
export type SwitchIssue = { file: string; fix: 'update' | 'remove'; source?: Source; projectId?: string };
type Best = (source: Source, projectId: string, t: { minecraft: string; loader: LoaderType; kind: 'mods' }) => Promise<Candidate | null>;

/** Mods que no sirven con (minecraft, loader). Si no se puede saber (sin internet, jar sin datos), no se avisa de ese mod. */
export async function switchIssues(mods: PackFile[], packDir: string, minecraft: string, loader: LoaderType, best: Best): Promise<SwitchIssue[]> {
  if (loader === 'vanilla' || !minecraft) return [];   // Vanilla ya avisa en su paso: no lleva mods
  const out: SwitchIssue[] = [];
  for (const m of mods) {
    if (m.source === 'embedded') {
      const jar = path.join(packDir, m.file); if (!fs.existsSync(jar)) continue;
      if (checkModCompat(readModMeta(jar), minecraft, loader)) out.push({ file: m.file, fix: 'remove' });
      continue;
    }
    const projectId = String(m.projectId);
    const c = await best(m.source, projectId, { minecraft, loader, kind: 'mods' }).catch(() => undefined);
    if (c === undefined) continue;
    if (!c) { out.push({ file: m.file, fix: 'remove', source: m.source, projectId }); continue; }
    const same = c.entry.source === 'modrinth' && m.source === 'modrinth' ? c.entry.versionId === m.versionId
      : c.entry.source === 'curseforge' && m.source === 'curseforge' ? c.entry.fileId === m.fileId : false;
    // Otro archivo del mismo mod: solo si el actual no vale (la lista de versiones dice que lo nuevo es otro archivo).
    if (!same) out.push({ file: m.file, fix: 'update', source: m.source, projectId });
  }
  return out;
}
