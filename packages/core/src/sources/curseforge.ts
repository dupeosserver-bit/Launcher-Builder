import type { PackFile } from '../pack/schema';
import { loadersFor, type Candidate, type ContentKind, type Dep, type Fetch, type ProjectDetails, type ProjectVersion, type SearchHit, type SearchTarget, type SortBy, type Target } from './types';

const API = 'https://api.curseforge.com/v1'; const MINECRAFT = 432;
const CLASS: Record<SearchTarget['kind'], number> = { mods: 6, resourcepacks: 12, shaderpacks: 6552, modpacks: 4471 };
const SORT: Record<SortBy, string> = { relevance: '2', downloads: '6', follows: '2', newest: '11', updated: '3' };
const RELEASE: ProjectVersion['type'][] = ['release', 'release', 'beta', 'alpha'];
export const KIND_BY_CLASS: Record<number, ContentKind> = { 6: 'mods', 12: 'resourcepacks', 6552: 'shaderpacks' };
const LOADER: Record<string, number> = { forge: 1, fabric: 4, neoforge: 6 };

export type CfFile = { id: number; modId: number; fileName: string; gameVersions?: string[]; downloadUrl: string | null; fileDate: string; releaseType: number;
  isAvailable?: boolean; fileLength?: number; hashes: { value: string; algo: number }[]; dependencies?: { modId: number; relationType: number }[] };
export type CfMod = { id: number; name: string; summary: string; classId: number; downloadCount: number; allowModDistribution?: boolean | null; authors?: { name: string }[];
  logo?: { thumbnailUrl: string } | null; links?: { websiteUrl?: string; wikiUrl?: string; issuesUrl?: string; sourceUrl?: string } };

export function pickFile(files: CfFile[]): CfFile | null {
  return files.filter(f => f.isAvailable !== false)
    .sort((a, b) => a.releaseType - b.releaseType || b.fileDate.localeCompare(a.fileDate))[0] ?? null;
}

/** url null = el autor prohíbe descarga de terceros: el launcher usa el flujo manual. */
export function cfEntry(f: CfFile, kind: ContentKind): PackFile {
  const sha1 = f.hashes.find(h => h.algo === 1)?.value;
  if (!sha1) throw new Error(`${f.fileName}: CurseForge no da sha1 de este archivo`);
  return { source: 'curseforge', projectId: f.modId, fileId: f.id, file: `${kind}/${f.fileName}`, url: f.downloadUrl ?? null, sha1 };
}

/**
 * Llave «por el servidor»: la llave real de CurseForge vive solo en Supabase (función curseforge-search) y se usa
 * con la sesión del creador. Formato: edge:<url de la función>|<llave pública de Supabase>|<token de la sesión>.
 */
export const edgeCurseforgeKey = (fnUrl: string, anonKey: string, accessToken: string) => `edge:${fnUrl}|${anonKey}|${accessToken}`;
/** Una llave, o una función que la da al momento (p. ej. la de la sesión, que caduca). */
export type CfKey = string | (() => Promise<string>);

export class CurseForge {
  constructor(private key: CfKey, private f: Fetch = fetch) {
    if (!key) throw new Error('Falta la key de CurseForge: añádela en Ajustes.');
  }
  private async req<T>(p: string, body?: unknown): Promise<T> {
    const key = typeof this.key === 'function' ? await this.key() : this.key;
    if (!key) throw new Error('Falta la key de CurseForge: añádela en Ajustes o inicia sesión.');
    if (key.startsWith('edge:')) {
      // Por el servidor: misma respuesta de CurseForge, pero la llave nunca sale de Supabase.
      const [fn, anon, token] = key.slice(5).split('|');
      const r = await this.f(fn, { method: 'POST', body: JSON.stringify(body !== undefined ? { path: p, body } : { path: p }),
        headers: { Authorization: `Bearer ${token}`, apikey: anon, 'Content-Type': 'application/json', Accept: 'application/json' } });
      if (r.status === 401) throw new Error('Inicia sesión en el Builder para buscar en CurseForge.');
      if (r.status === 503) throw new Error('CurseForge todavía no está activado en el servidor (falta la llave en Supabase).');
      if (r.status === 403) throw new Error('El servidor no permite esa consulta de CurseForge.');
      if (!r.ok) throw new Error(`CurseForge respondió ${r.status}`);
      return ((await r.json()) as { data: T }).data;
    }
    const r = await this.f(API + p, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { 'x-api-key': key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    if (r.status === 401 || r.status === 403) throw new Error('La key de CurseForge no es válida (revísala en Ajustes).');
    if (!r.ok) throw new Error(`CurseForge respondió ${r.status}`);
    return ((await r.json()) as { data: T }).data;
  }

  async test(): Promise<void> { await this.req(`/games/${MINECRAFT}`); }

  async search(q: string, t: SearchTarget, page = 0, sort: SortBy = 'relevance'): Promise<SearchHit[]> {
    const qs = new URLSearchParams({ gameId: String(MINECRAFT), classId: String(CLASS[t.kind]),
      searchFilter: q, sortField: SORT[sort], sortOrder: 'desc', pageSize: '20', index: String(page * 20) });
    if (t.minecraft) qs.set('gameVersion', t.minecraft);
    const l = loadersFor(t)[0]; if (l) qs.set('modLoaderType', String(LOADER[l]));
    const mods = await this.req<CfMod[]>(`/mods/search?${qs}`);
    return mods.map(m => ({ source: 'curseforge', projectId: String(m.id), title: m.name, author: m.authors?.[0]?.name ?? '',
      description: m.summary, iconUrl: m.logo?.thumbnailUrl ?? null, downloads: m.downloadCount,
      pageUrl: m.links?.websiteUrl ?? `https://www.curseforge.com/projects/${m.id}` }));
  }

  /** Id de un juego de CurseForge por su slug (p. ej. «ark-survival-ascended»); se pide a la API para no fijarlo a mano. */
  /** Busca por slug y, si no, por nombre (sin mayúsculas ni signos). null = esta llave no tiene ese juego. */
  async gameId(slug: string, name?: string): Promise<number | null> {
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (let index = 0; index < 2000; index += 50) {
      const games = await this.req<{ id: number; slug: string; name?: string }[]>(`/games?index=${index}&pageSize=50`);
      const g = games.find(x => x.slug === slug || (!!name && !!x.name && norm(x.name) === norm(name))); if (g) return g.id;
      if (games.length < 50) break;
    }
    return null;
  }

  /** Juegos que permite esta llave (CurseForge solo devuelve los de la llave). */
  async games(): Promise<{ id: number; name: string; slug: string; iconUrl: string | null }[]> {
    const out: { id: number; name: string; slug: string; iconUrl: string | null }[] = [];
    for (let index = 0; index < 2000; index += 50) {
      const games = await this.req<{ id: number; slug: string; name?: string; assets?: { iconUrl?: string | null } }[]>(`/games?index=${index}&pageSize=50`);
      out.push(...games.map(g => ({ id: g.id, name: g.name ?? g.slug, slug: g.slug, iconUrl: g.assets?.iconUrl ?? null })));
      if (games.length < 50) break;
    }
    return out;
  }

  /** Detalle completo de un mod de cualquier juego (Explorar de otros juegos): el mod, su descripción HTML y los
   *  nombres de los mods que pide su último archivo. */
  async modDetail(projectId: number): Promise<{ mod: any; html: string; deps: { id: number; name: string; url?: string }[] }> {
    const [mod, html] = await Promise.all([this.req<any>(`/mods/${projectId}`), this.req<string>(`/mods/${projectId}/description`).catch(() => '')]);
    const ids = [...new Set<number>((mod?.latestFiles ?? []).flatMap((f: any) => (f.dependencies ?? []).filter((d: any) => d.relationType === 3).map((d: any) => Number(d.modId))))].slice(0, 20);
    const deps = ids.length ? (await this.req<any[]>('/mods', { modIds: ids }).catch(() => [] as any[]))
      .map(m => ({ id: Number(m.id), name: String(m.name), url: m.links?.websiteUrl })) : [];
    return { mod, html: String(html ?? ''), deps };
  }

  /** Archivos de un proyecto de cualquier juego (sin filtro de versión), el más nuevo primero. */
  async modFiles(projectId: number): Promise<CfFile[]> {
    const files = await this.req<CfFile[]>(`/mods/${projectId}/files?pageSize=50`);
    return files.filter(f => f.isAvailable !== false).sort((a, b) => b.fileDate.localeCompare(a.fileDate));
  }

  /** Búsqueda en cualquier juego (Explorar): sin filtro de versión ni loader. */
  async searchGame(gameId: number, q: string, page = 0, sort: SortBy = 'relevance', classId?: number): Promise<SearchHit[]> {
    const qs = new URLSearchParams({ gameId: String(gameId), searchFilter: q, sortField: SORT[sort], sortOrder: 'desc', pageSize: '20', index: String(page * 20) });
    if (classId) qs.set('classId', String(classId));
    const mods = await this.req<CfMod[]>(`/mods/search?${qs}`);
    // blocked: el autor no deja bajarlo fuera de CurseForge (allowModDistribution false): se marca antes de intentar.
    return mods.map(m => ({ source: 'curseforge', projectId: String(m.id), title: m.name, author: m.authors?.[0]?.name ?? '',
      description: m.summary, iconUrl: m.logo?.thumbnailUrl ?? null, downloads: m.downloadCount,
      pageUrl: m.links?.websiteUrl ?? `https://www.curseforge.com/projects/${m.id}`, ...(m.allowModDistribution === false ? { blocked: true } : {}) }));
  }

  async best(projectId: string, t: Target): Promise<Candidate | null> {
    const id = Number(projectId); const loaders = loadersFor(t);
    let files: CfFile[] = [];
    for (const l of loaders.length ? loaders : [undefined]) {
      const qs = new URLSearchParams({ gameVersion: t.minecraft, pageSize: '50' }); if (l) qs.set('modLoaderType', String(LOADER[l]));
      files = await this.req<CfFile[]>(`/mods/${id}/files?${qs}`); if (files.length) break;
    }
    const f = pickFile(files); if (!f) return null;
    const mod = await this.req<CfMod>(`/mods/${id}`);
    const deps: Dep[] = (f.dependencies ?? []).filter(d => d.relationType === 3 || d.relationType === 5)
      .map(d => ({ projectId: String(d.modId), type: d.relationType === 3 ? 'required' : 'incompatible' }));
    return { source: 'curseforge', projectId: String(id), title: mod.name, entry: cfEntry(f, t.kind), deps };
  }

  async versions(projectId: string, t: SearchTarget): Promise<ProjectVersion[]> {
    const qs = new URLSearchParams({ pageSize: '50' });
    if (t.minecraft) qs.set('gameVersion', t.minecraft); const l = loadersFor(t)[0]; if (l) qs.set('modLoaderType', String(LOADER[l]));
    const files = await this.req<CfFile[]>(`/mods/${Number(projectId)}/files?${qs}`);
    return files.filter(f => f.isAvailable !== false).sort((a, b) => b.fileDate.localeCompare(a.fileDate))
      .map(f => ({ id: String(f.id), name: f.fileName, type: RELEASE[f.releaseType] ?? 'release', date: f.fileDate, gameVersions: f.gameVersions ?? [] }));
  }

  async details(projectId: string): Promise<ProjectDetails> {
    const id = Number(projectId);
    const [html, mod] = await Promise.all([this.req<string>(`/mods/${id}/description`), this.req<CfMod>(`/mods/${id}`)]);
    const l = mod.links ?? {};
    const links = ([['issues', l.issuesUrl], ['source', l.sourceUrl], ['wiki', l.wikiUrl]] as [string, string | undefined][])
      .filter(([, u]) => typeof u === 'string' && u.startsWith('https://')).map(([label, url]) => ({ label, url: url! }));
    return { body: String(html ?? ''), format: 'html', links };
  }

  /** Un archivo concreto elegido en el desplegable de versiones. */
  async fileCandidate(projectId: string, fileId: string, kind: ContentKind): Promise<Candidate | null> {
    const [f] = await this.filesByIds([Number(fileId)]); if (!f) return null;
    const mod = await this.req<CfMod>(`/mods/${Number(projectId)}`);
    const deps: Dep[] = (f.dependencies ?? []).filter(d => d.relationType === 3 || d.relationType === 5)
      .map(d => ({ projectId: String(d.modId), type: d.relationType === 3 ? 'required' : 'incompatible' }));
    return { source: 'curseforge', projectId: String(f.modId), title: mod.name, entry: cfEntry(f, kind), deps };
  }

  /** Proyecto de cada huella (murmur2) con coincidencia exacta en CurseForge (POST /v1/fingerprints/432). */
  async byFingerprints(fps: number[]): Promise<Map<number, { projectId: number; fileId: number }>> {
    const out = new Map<number, { projectId: number; fileId: number }>(); if (!fps.length) return out;
    const r = await this.req<{ exactMatches?: { id: number; file: { id: number; modId: number; fileFingerprint: number } }[] }>(`/fingerprints/${MINECRAFT}`, { fingerprints: fps });
    for (const m of r.exactMatches ?? []) out.set(m.file.fileFingerprint, { projectId: m.file.modId ?? m.id, fileId: m.file.id });
    return out;
  }

  filesByIds(ids: number[]): Promise<CfFile[]> { return ids.length ? this.req<CfFile[]>('/mods/files', { fileIds: ids }) : Promise.resolve([]); }
  modsByIds(ids: number[]): Promise<CfMod[]> { return ids.length ? this.req<CfMod[]>('/mods', { modIds: ids }) : Promise.resolve([]); }
}
