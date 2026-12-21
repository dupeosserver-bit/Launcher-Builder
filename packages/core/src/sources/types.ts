import type { LoaderType, PackFile } from '../pack/schema';

export type ContentKind = 'mods' | 'resourcepacks' | 'shaderpacks';
/** Lo que se puede buscar: contenido del pack o modpacks completos (para importarlos en la instancia). */
export type SearchKind = ContentKind | 'modpacks';
export type SortBy = 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated';
export type ProjectVersion = { id: string; name: string; type: 'release' | 'beta' | 'alpha'; date: string; gameVersions: string[] };
export type ProjectDetails = { body: string; format: 'markdown' | 'html'; links: { label: string; url: string }[] };
export type Source = 'modrinth' | 'curseforge';
export type Target = { minecraft: string; loader: LoaderType; kind: ContentKind };
export type SearchTarget = { minecraft: string; loader: LoaderType; kind: SearchKind };
export type SearchHit = { source: Source; projectId: string; title: string; author: string; description: string; iconUrl: string | null; downloads: number; pageUrl: string;
  /** CurseForge: el autor no deja bajarlo fuera de su página. */
  blocked?: boolean };
export type Dep = { projectId?: string; versionId?: string; type: 'required' | 'incompatible' };
export type Candidate = { source: Source; projectId: string; title: string; entry: PackFile; deps: Dep[] };
export type Fetch = typeof fetch;

/** Loaders aceptados para mods (NeoForge 1.20.1 carga mods de Forge) y modpacks (con versión ya elegida). Packs y shaders no filtran por loader. */
export function loadersFor(t: Target | SearchTarget): string[] {
  if (t.loader === 'vanilla' || (t.kind !== 'mods' && !(t.kind === 'modpacks' && t.minecraft))) return [];
  if (t.kind === 'modpacks') return [t.loader];
  return t.loader === 'neoforge' && t.minecraft === '1.20.1' ? ['neoforge', 'forge'] : [t.loader];
}
