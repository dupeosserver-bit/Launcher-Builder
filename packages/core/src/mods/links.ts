// Sin Node: lo usa también la ventana del Builder (Browser.tsx) para marcar «Ya instalado».
import type { PackFile } from '../pack/schema';

export type ModLinks = { modrinth?: string; curseforge?: number };

/** Claves «fuente:proyecto» con las que este archivo cuenta como instalado (la suya y las de la otra página). */
export function installedKeys(f: PackFile): string[] {
  const keys: string[] = [];
  if (f.source !== 'embedded') keys.push(`${f.source}:${f.projectId}`);
  if (f.links?.modrinth) keys.push(`modrinth:${f.links.modrinth}`);
  if (f.links?.curseforge) keys.push(`curseforge:${f.links.curseforge}`);
  return [...new Set(keys)];
}
