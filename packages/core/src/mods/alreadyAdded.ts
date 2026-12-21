// «Ya instalado» sin Node (lo usa la app del celular): ¿un resultado de búsqueda ya está en la lista del proyecto?
// Misma regla que el Builder (ids propios + `links` de la otra página) y, como último recurso, el nombre del archivo
// (para mods de CurseForge que la PC todavía no enlazó con Modrinth).
import type { PackFile } from '../pack/schema';
import { installedKeys } from './links';

export type HitRef = { source: string; id: string; slug?: string; title?: string };
/** De dónde vino el archivo que ya está: 'modrinth' | 'curseforge' | 'embedded' (archivo propio). */
export type AddedFrom = PackFile['source'];

/** Nombre sin versión ni signos: «fabric-api-0.92.2+1.20.1.jar» → «fabricapi», «Mod Menu» → «modmenu». */
export function nameKey(name: string): string {
  const base = name.split('/').pop() ?? name;
  const noExt = base.replace(/\.(jar|zip|mcpack|mcaddon)$/i, '');
  const cut = noExt.split(/[-_ +](?=v?\d)/)[0];
  return cut.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
}

/** Clave «fuente:proyecto» → de dónde vino (gana el archivo de esa misma fuente). */
export function addedMap(files: PackFile[]): Map<string, AddedFrom> {
  const m = new Map<string, AddedFrom>();
  for (const f of files) for (const k of installedKeys(f)) if (!m.has(k) || k.startsWith(`${f.source}:`)) m.set(k, f.source);
  return m;
}

/** Fuente del archivo que ya cubre este resultado, o null. Por id (propio o enlazado) y, si no, por nombre. */
export function alreadyAdded(files: PackFile[], hit: HitRef, map = addedMap(files)): AddedFrom | null {
  const byId = map.get(`${hit.source}:${hit.id}`); if (byId) return byId;
  const names = [hit.slug, hit.title].filter((x): x is string => !!x).map(nameKey).filter(n => n.length >= 4);
  if (!names.length) return null;
  const f = files.find(x => names.includes(nameKey(x.file)));
  return f ? f.source : null;
}

/** Archivos sin enlace a Modrinth cuyo sha1 se puede buscar allí (para reconocer el mismo mod bajado de CurseForge). */
export const needsModrinthLink = (files: PackFile[]) => files.filter(f => f.source !== 'modrinth' && !f.links?.modrinth && /^[a-f0-9]{40}$/i.test(f.sha1));

/** Pone `links.modrinth` a los archivos cuyo sha1 encontró Modrinth (sin tocar los demás). */
export function withModrinthLinks(files: PackFile[], bySha1: Record<string, { projectId: string }>): PackFile[] {
  return files.map(f => {
    const hit = bySha1[f.sha1]; if (!hit || f.links?.modrinth) return f;
    return { ...f, links: { ...(f.links ?? {}), modrinth: hit.projectId } };
  });
}
