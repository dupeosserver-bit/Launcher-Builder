// Datos públicos que necesita el editor del celular: versiones de Minecraft y de los loaders, y mods/packs de Modrinth.
// CapacitorHttp hace las peticiones desde Android (sin bloqueo CORS de los servidores de Forge/NeoForge); en el navegador usa fetch.
import { CapacitorHttp } from '@capacitor/core';
import { fabricVersions, forgeVersions, loaderTooOld, neoforgeVersions, neoforgeVersionsUrl, type LoaderVersion } from '../../../packages/core/src/versions/recommend';
import type { PackFile } from '../../../packages/core/src/pack/schema';

/** Los errores salen como clave de traducción (m.err.*) para mostrarlos en el idioma del celular. */
export class KeyError extends Error { constructor(key: string, public vars: Record<string, unknown> = {}) { super(key); } }
async function json<T>(url: string, post?: unknown): Promise<T> {
  const headers = { Accept: 'application/json', ...(post !== undefined ? { 'Content-Type': 'application/json' } : {}) };
  const r = post !== undefined ? await CapacitorHttp.post({ url, headers, data: post }) : await CapacitorHttp.get({ url, headers });
  if (r.status < 200 || r.status >= 300) throw new KeyError('m.err.noAnswer', { status: r.status });
  return (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as T;
}

export async function mcReleases(): Promise<string[]> {
  const m = await json<{ versions: { id: string; type: string }[] }>('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
  return m.versions.filter(v => v.type === 'release').map(v => v.id);
}
export async function loaderVersions(type: 'fabric' | 'forge' | 'neoforge', mc: string): Promise<LoaderVersion[]> {
  if (loaderTooOld(type, mc)) return [];
  if (type === 'forge') {
    const [p, all] = await Promise.all([json<{ promos: Record<string, string> }>('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json'),
      json<Record<string, string[]>>('https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json')]);
    return forgeVersions(p.promos, all[mc] ?? [], mc);
  }
  if (type === 'neoforge') return neoforgeVersions((await json<{ versions: string[] }>(neoforgeVersionsUrl(mc))).versions, mc);
  return fabricVersions(await json(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}`));
}

// ───────── Modrinth ─────────
export type Kind = 'mods' | 'resourcepacks' | 'shaderpacks';
/** En Explorar también hay modpacks (solo para ver: se importan en la PC). */
export type SearchKind = Kind | 'modpacks';
const TYPE: Record<SearchKind, string> = { mods: 'mod', resourcepacks: 'resourcepack', shaderpacks: 'shader', modpacks: 'modpack' };
export type Hit = { id: string; slug: string; title: string; description: string; icon: string | null; downloads: number; author: string; categories: string[];
  source?: 'modrinth' | 'curseforge' | 'nexus' | 'thunderstore'; url?: string };
export type Filters = { mc?: string; loader?: string; sort?: 'downloads' | 'relevance' | 'newest' | 'updated'; category?: string };

export async function searchModrinth(kind: SearchKind, q: string, f: Filters = {}, offset = 0): Promise<{ hits: Hit[]; total: number }> {
  const facets: string[][] = [[`project_type:${TYPE[kind]}`]];
  if (f.mc) facets.push([`versions:${f.mc}`]);
  if (kind === 'mods' && f.loader && f.loader !== 'vanilla') facets.push([`categories:${f.loader}`]);
  if (f.category) facets.push([`categories:${f.category}`]);
  const qs = new URLSearchParams({ query: q, limit: '20', offset: String(offset), index: f.sort ?? (q ? 'relevance' : 'downloads'), facets: JSON.stringify(facets) });
  const j = await json<{ hits: any[]; total_hits: number }>(`https://api.modrinth.com/v2/search?${qs}`);
  return { total: j.total_hits, hits: j.hits.map(h => ({ id: h.project_id, slug: h.slug, title: h.title, description: h.description, icon: h.icon_url || null,
    downloads: h.downloads, author: h.author, categories: h.display_categories ?? h.categories ?? [], source: 'modrinth' as const,
    url: `https://modrinth.com/${TYPE[kind]}/${h.slug}` })) };
}

// ───────── CurseForge (por la función del servidor: la llave nunca está en el celular) ─────────
const MC = 432; const CF_CLASS: Record<SearchKind, number> = { mods: 6, resourcepacks: 12, shaderpacks: 6552, modpacks: 4471 };
const CF_LOADER: Record<string, number> = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 };
const CF_SORT = { downloads: 6, relevance: 1, newest: 11, updated: 3 } as const;
async function cf<T>(path: string): Promise<T> {
  const { sb } = await import('./cloud');
  const r = await sb.functions.invoke('curseforge-search', { body: { path } });
  if (r.error) {
    const res = (r.error as any).context as Response | undefined; let code = '';
    try { code = (await res?.json())?.error ?? ''; } catch { /* sin cuerpo */ }
    throw new KeyError(res?.status === 401 ? 'm.err.cfLogin' : code === 'CF_NOT_CONFIGURED' ? 'm.err.cfOff' : 'm.err.cfNoAnswer');
  }
  return r.data as T;
}
export type CfGame = { id: number; name: string; icon: string | null };
/** Juegos con mods en CurseForge (además de Minecraft). */
export async function cfGames(): Promise<CfGame[]> {
  const r = await cf<{ data: any[] }>('/games?pageSize=50');
  return r.data.filter(g => g.id !== MC).map(g => ({ id: g.id, name: g.name, icon: g.assets?.iconUrl ?? null }));
}
export async function searchCurseForge(kind: SearchKind, q: string, f: Filters & { gameId?: number; classId?: number } = {}, offset = 0): Promise<{ hits: Hit[]; total: number }> {
  const game = f.gameId ?? MC;
  const qs = new URLSearchParams({ gameId: String(game), searchFilter: q, pageSize: '20', index: String(offset), sortField: String(CF_SORT[f.sort ?? (q ? 'relevance' : 'downloads')]), sortOrder: 'desc' });
  if (game !== MC && f.classId) qs.set('classId', String(f.classId));
  if (game === MC) { qs.set('classId', String(CF_CLASS[kind])); if (f.mc) qs.set('gameVersion', f.mc); if (kind === 'mods' && f.loader && CF_LOADER[f.loader]) qs.set('modLoaderType', String(CF_LOADER[f.loader])); }
  const r = await cf<{ data: any[]; pagination: { totalCount: number } }>(`/mods/search?${qs}`);
  return { total: r.pagination?.totalCount ?? r.data.length, hits: r.data.map(m => ({ id: String(m.id), slug: m.slug, title: m.name, description: m.summary, icon: m.logo?.thumbnailUrl ?? null,
    downloads: m.downloadCount, author: m.authors?.[0]?.name ?? '', categories: (m.categories ?? []).map((c: any) => c.name), source: 'curseforge' as const, url: m.links?.websiteUrl })) };
}
export async function curseforgeEntry(kind: Kind, projectId: string, mc: string, loader: string, gameId = MC): Promise<PackFile> {
  const qs = new URLSearchParams({ pageSize: '20' });
  if (gameId === MC && mc) qs.set('gameVersion', mc);
  if (gameId === MC && kind === 'mods' && CF_LOADER[loader]) qs.set('modLoaderType', String(CF_LOADER[loader]));
  const r = await cf<{ data: any[] }>(`/mods/${Number(projectId)}/files?${qs}`);
  const f = r.data.find(x => x.hashes?.some((h: any) => h.algo === 1)); if (!f) throw new KeyError('m.err.noFile');
  return { source: 'curseforge', projectId: Number(projectId), fileId: f.id, file: `${kind}/${f.fileName}`, url: f.downloadUrl ?? null, sha1: f.hashes.find((h: any) => h.algo === 1).value };
}

/** Entrada del pack (referencia, sin descargar): la última versión compatible con la versión de Minecraft y el loader. */
export async function modrinthEntry(kind: Kind, projectId: string, mc: string, loader: string): Promise<PackFile> {
  const qs = new URLSearchParams();
  if (mc) qs.set('game_versions', JSON.stringify([mc]));
  if (kind === 'mods' && loader && loader !== 'vanilla') qs.set('loaders', JSON.stringify([loader]));
  const list = await json<any[]>(`https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version?${qs}`);
  const v = list[0]; if (!v) throw new KeyError(kind === 'mods' && loader !== 'vanilla' ? 'm.err.noVersionLoader' : 'm.err.noVersion', { mc: mc || '?', loader });
  const file = v.files.find((x: any) => x.primary) ?? v.files[0];
  return { source: 'modrinth', projectId, versionId: v.id, file: `${kind}/${file.filename}`, url: file.url, sha1: file.hashes.sha1 };
}

/** Proyectos de Modrinth de archivos por su sha1 (para reconocer el mismo mod bajado de CurseForge). */
export async function modrinthBySha1(sha1s: string[]): Promise<Record<string, { projectId: string }>> {
  if (!sha1s.length) return {};
  const r = await json<Record<string, { project_id: string }>>('https://api.modrinth.com/v2/version_files', { hashes: sha1s.slice(0, 200), algorithm: 'sha1' });
  return Object.fromEntries(Object.entries(r).map(([h, v]) => [h, { projectId: v.project_id }]));
}

// ───────── Otros juegos: Nexus Mods (búsqueda pública, sin llave) y Thunderstore (sin llave) ─────────
const NEXUS_Q = 'query($f: ModsFilter, $s: [ModsSort!], $o: Int, $c: Int){ mods(filter: $f, sort: $s, offset: $o, count: $c){ totalCount nodes { modId name summary author downloads thumbnailUrl } } }';
export async function searchNexus(domain: string, q: string, offset = 0): Promise<{ hits: Hit[]; total: number }> {
  if (!/^[a-z0-9-]{1,60}$/.test(domain)) throw new KeyError('m.err.noAnswer', { status: 400 });
  const f: Record<string, unknown> = { gameDomainName: [{ value: domain, op: 'EQUALS' }], adultContent: [{ value: false, op: 'EQUALS' }] };
  if (q.trim()) f.name = [{ value: q.trim(), op: 'WILDCARD' }];
  const variables = { f, s: [{ [q.trim() ? 'relevance' : 'downloads']: { direction: 'DESC' } }], o: offset, c: 20 };
  const j = await json<{ data?: { mods?: { totalCount?: number; nodes?: any[] } } }>('https://api.nexusmods.com/v2/graphql', { query: NEXUS_Q, variables });
  const nodes = j.data?.mods?.nodes ?? [];
  return { total: j.data?.mods?.totalCount ?? offset + nodes.length + (nodes.length === 20 ? 1 : 0),
    hits: nodes.map(m => ({ id: String(m.modId), slug: String(m.modId), title: String(m.name ?? ''), description: String(m.summary ?? ''), icon: m.thumbnailUrl ?? null,
      downloads: Number(m.downloads) || 0, author: String(m.author ?? ''), categories: [], source: 'nexus' as const, url: `https://www.nexusmods.com/${domain}/mods/${m.modId}` })) };
}

const tsCache = new Map<string, Promise<any[]>>();
/** Thunderstore da la lista completa de la comunidad: se pide una vez y se busca aquí (TCG tiene pocas decenas). */
export async function searchThunderstore(community: string, q: string, offset = 0): Promise<{ hits: Hit[]; total: number }> {
  if (!/^[a-z0-9-]{1,60}$/.test(community)) throw new KeyError('m.err.noAnswer', { status: 400 });
  if (!tsCache.has(community)) tsCache.set(community, json<any[]>(`https://thunderstore.io/c/${community}/api/v1/package/`).catch(e => { tsCache.delete(community); throw e; }));
  const all = await tsCache.get(community)!; const n = q.trim().toLowerCase();
  const total = (p: any) => (p.versions ?? []).reduce((s: number, v: any) => s + (v.downloads || 0), 0);
  const ok = all.filter(p => !p.is_deprecated && !p.has_nsfw_content && p.versions?.length &&
    (!n || String(p.full_name).toLowerCase().includes(n) || String(p.versions[0].description ?? '').toLowerCase().includes(n)))
    .sort((a, b) => (n ? Number(b.name.toLowerCase().includes(n)) - Number(a.name.toLowerCase().includes(n)) : 0) || total(b) - total(a));
  return { total: ok.length, hits: ok.slice(offset, offset + 20).map(p => ({ id: `${p.owner}/${p.name}`, slug: p.name, title: String(p.name).replace(/_/g, ' '),
    description: p.versions[0].description ?? '', icon: p.versions[0].icon || null, downloads: total(p), author: p.owner, categories: p.categories ?? [],
    source: 'thunderstore' as const, url: p.package_url })) };
}
