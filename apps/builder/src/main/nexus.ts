// Nexus Mods: buscar (API v2 GraphQL), ver archivos y descargar (API v1). Sin Electron: se puede probar con fetch falso.
// Reglas de Nexus: cabeceras Application-Name/Version, 20 000 peticiones al día (luego 500 por hora) → caché en memoria.
// Descarga: con cuenta Premium, download_link directo. Sin Premium, Nexus exige un clic en su web («Download with Manager»)
// que abre nxm://<juego>/mods/<id>/files/<fileId>?key=..&expires=..; con esa key y expires se pide el enlace.
import { cleanText } from '../shared/games';
import type { NexusReq } from '../shared/deps';
export type Fetch = typeof fetch;
const V1 = 'https://api.nexusmods.com/v1'; const V2 = 'https://api.nexusmods.com/v2/graphql';
export type NexusUser = { name: string; premium: boolean };
export type NexusHit = { source: 'nexus'; projectId: string; title: string; author: string; description: string; iconUrl: string | null;
  downloads: number; pageUrl: string };
export type NexusFile = { fileId: number; name: string; version: string; category: string; fileName: string; sizeKb: number; uploaded: number; primary: boolean };
export type NexusCollection = { slug: string; name: string; summary: string; description: string; endorsements: number; downloads: number;
  rating: number | null; ratingCount: number; images: string[]; author: string; updated: string | null; revision: number; sizeKb: number; pageUrl: string;
  files: { modId: number; fileId: number; modName: string; name: string; version: string; sizeKb: number; optional: boolean }[] };
export type NxmLink ={ game: string; modId: number; fileId: number; key: string; expires: number; userId?: number };
export type SortBy = 'relevance' | 'downloads' | 'newest' | 'updated' | 'follows';

const DOMAIN = /^[a-z0-9]{1,60}$/;
/** Lee un enlace nxm://. Solo acepta la forma de descarga de un archivo; todo lo demás da null. */
export function parseNxm(url: string): NxmLink | null {
  let u: URL; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'nxm:') return null;
  const game = u.hostname.toLowerCase();
  const m = /^\/mods\/(\d+)\/files\/(\d+)\/?$/.exec(u.pathname);
  const key = u.searchParams.get('key') ?? ''; const expires = Number(u.searchParams.get('expires'));
  if (!DOMAIN.test(game) || !m || !/^[A-Za-z0-9_-]{1,200}$/.test(key) || !Number.isInteger(expires) || expires <= 0) return null;
  const uid = Number(u.searchParams.get('user_id'));
  return { game, modId: Number(m[1]), fileId: Number(m[2]), key, expires, ...(Number.isInteger(uid) && uid > 0 ? { userId: uid } : {}) };
}
/** ¿Ya caducó el enlace nxm? (expires viene en segundos). */
export const nxmExpired = (l: NxmLink, now = Date.now()) => l.expires * 1000 <= now;
/** Página del mod que abre la descarga con «Download with Manager» (nmm=1). */
export const nexusManagerUrl = (game: string, modId: number, fileId?: number) =>
  `https://www.nexusmods.com/${game}/mods/${modId}?tab=files${fileId ? `&file_id=${fileId}&nmm=1` : ''}`;

const SORT_V2: Record<SortBy, string> = { relevance: 'relevance', downloads: 'downloads', follows: 'endorsements', newest: 'createdAt', updated: 'updatedAt' };

export class Nexus {
  /** Lo que queda del día según Nexus (cabecera x-rl-daily-remaining); null = todavía no se sabe. */
  remaining: number | null = null;
  private cache = new Map<string, { at: number; v: unknown }>();
  constructor(private key: string, private version = '0.0.0', private f: Fetch = fetch, private ttlMs = 10 * 60_000) {}
  private headers(json = false): Record<string, string> {
    return { ...(this.key ? { apikey: this.key } : {}), 'Application-Name': 'LauncherBuilder', 'Application-Version': this.version,
      Accept: 'application/json', ...(json ? { 'Content-Type': 'application/json' } : {}) };
  }
  private async cached<T>(k: string, ttl: number, fn: () => Promise<T>): Promise<T> {
    const c = this.cache.get(k); if (c && Date.now() - c.at < ttl) return c.v as T;
    const v = await fn(); this.cache.set(k, { at: Date.now(), v }); return v;
  }
  private note(r: Response) { const n = Number(r.headers.get('x-rl-daily-remaining')); if (Number.isFinite(n) && r.headers.has('x-rl-daily-remaining')) this.remaining = n; }
  private async v1<T>(p: string): Promise<T> {
    if (!this.key) throw new Error('nexus.needKey');
    if (this.remaining === 0) throw new Error('nexus.limit');
    const r = await this.f(V1 + p, { headers: this.headers() }); this.note(r);
    if (r.status === 401) throw new Error('nexus.badKey');
    if (r.status === 403) throw new Error('nexus.forbidden');
    if (r.status === 429) { this.remaining = 0; throw new Error('nexus.limit'); }
    if (!r.ok) throw new Error(`Nexus Mods respondió ${r.status}`);
    return r.json() as Promise<T>;
  }

  /** Comprueba la llave: nombre y si la cuenta es Premium (descarga directa). Nexus manda «is_premium» y también
   *  «is_premium?» (forma vieja) y, en algunas cuentas, membership_roles con «premium»: vale cualquiera. */
  async validate(): Promise<NexusUser> {
    const j = await this.v1<{ name?: string; is_premium?: boolean; 'is_premium?'?: boolean; membership_roles?: string[] }>('/users/validate.json');
    const premium = j.is_premium === true || j['is_premium?'] === true || (Array.isArray(j.membership_roles) && j.membership_roles.includes('premium'));
    return { name: String(j.name ?? ''), premium };
  }
  /** Lista de juegos de Nexus (para «Agregar juego»). Se guarda un día. */
  games(): Promise<{ domain: string; name: string; mods: number }[]> {
    return this.cached('games', 24 * 3600_000, async () => (await this.v1<any[]>('/games.json'))
      .map(g => ({ domain: String(g.domain_name), name: String(g.name), mods: Number(g.mods) || 0 })));
  }
  /** Buscar mods de un juego (v2 GraphQL, sin contenido para adultos). 20 por página. */
  search(game: string, q: string, page = 0, sort: SortBy = 'relevance'): Promise<NexusHit[]> {
    if (!DOMAIN.test(game)) throw new Error('Juego de Nexus no válido.');
    const filter: Record<string, unknown> = { gameDomainName: [{ value: game, op: 'EQUALS' }], adultContent: [{ value: false, op: 'EQUALS' }] };
    if (q.trim()) filter.name = [{ value: q.trim(), op: 'WILDCARD' }];
    // «Relevancia» sin texto no ordena nada útil: se usan las descargas.
    const by = sort === 'relevance' && !q.trim() ? 'downloads' : SORT_V2[sort];
    const query = 'query($f: ModsFilter, $s: [ModsSort!], $o: Int, $c: Int){ mods(filter: $f, sort: $s, offset: $o, count: $c){ nodes { modId name summary author downloads thumbnailUrl } } }';
    const variables = { f: filter, s: [{ [by]: { direction: 'DESC' } }], o: page * 20, c: 20 };
    return this.cached(`s:${JSON.stringify(variables)}`, this.ttlMs, async () => {
      const r = await this.f(V2, { method: 'POST', headers: this.headers(true), body: JSON.stringify({ query, variables }) }); this.note(r);
      if (r.status === 429) { this.remaining = 0; throw new Error('nexus.limit'); }
      if (!r.ok) throw new Error(`Nexus Mods respondió ${r.status}`);
      const j = await r.json() as { data?: { mods?: { nodes?: any[] } }; errors?: { message: string }[] };
      if (j.errors?.length && !j.data?.mods) throw new Error(`Nexus Mods: ${j.errors[0].message}`);
      return (j.data?.mods?.nodes ?? []).map(m => ({ source: 'nexus' as const, projectId: String(m.modId), title: String(m.name ?? ''),
        author: String(m.author ?? ''), description: cleanText(String(m.summary ?? '')), iconUrl: m.thumbnailUrl ?? null, downloads: Number(m.downloads) || 0,
        pageUrl: `https://www.nexusmods.com/${game}/mods/${m.modId}` }));
    });
  }
  /** Datos completos de un mod (v1 mods/{id}.json): solo se pide al abrir su detalle y se guarda 30 minutos. */
  mod(game: string, modId: number): Promise<any> {
    if (!DOMAIN.test(game) || !Number.isInteger(modId)) throw new Error('Mod de Nexus no válido.');
    return this.cached(`m:${game}:${modId}`, 30 * 60_000, () => this.v1<any>(`/games/${game}/mods/${modId}.json`));
  }
  /** Archivos de un mod (sin los viejos ni los borrados), el principal primero. */
  files(game: string, modId: number): Promise<NexusFile[]> {
    if (!DOMAIN.test(game) || !Number.isInteger(modId)) throw new Error('Mod de Nexus no válido.');
    return this.cached(`f:${game}:${modId}`, this.ttlMs, async () => {
      const j = await this.v1<{ files?: any[] }>(`/games/${game}/mods/${modId}/files.json`);
      return (j.files ?? []).filter(f => !['OLD_VERSION', 'ARCHIVED', 'REMOVED', 'DELETED'].includes(String(f.category_name)))
        .map(f => ({ fileId: Number(f.file_id), name: String(f.name ?? ''), version: String(f.version ?? ''), category: String(f.category_name ?? ''),
          fileName: String(f.file_name ?? ''), sizeKb: Number(f.size_kb) || 0, uploaded: Number(f.uploaded_timestamp) || 0, primary: !!f.is_primary }))
        .sort((a, b) => Number(b.primary) - Number(a.primary) || (a.category === 'MAIN' ? -1 : 0) - (b.category === 'MAIN' ? -1 : 0) || b.uploaded - a.uploaded);
    });
  }
  /** Requisitos que puso el autor (v2 GraphQL, públicos: no gastan la llave). Se guardan 30 minutos. */
  requirements(game: string, modId: number): Promise<NexusReq[]> {
    if (!DOMAIN.test(game) || !Number.isInteger(modId)) throw new Error('Mod de Nexus no válido.');
    const query = 'query($ids: [CompositeDomainWithIdInput!]!){ legacyModsByDomain(ids: $ids){ nodes { modRequirements { nexusRequirements { nodes { modId modName url externalRequirement notes } } } } } }';
    return this.cached(`r:${game}:${modId}`, 30 * 60_000, async () => {
      const r = await this.f(V2, { method: 'POST', headers: this.headers(true), body: JSON.stringify({ query, variables: { ids: [{ gameDomain: game, modId }] } }) }); this.note(r);
      if (!r.ok) throw new Error(`Nexus Mods respondió ${r.status}`);
      const j = await r.json() as any;
      return ((j?.data?.legacyModsByDomain?.nodes?.[0]?.modRequirements?.nexusRequirements?.nodes ?? []) as any[]).slice(0, 50).map(n => ({
        modId: String(n.modId ?? ''), modName: String(n.modName ?? ''), url: String(n.url ?? ''), externalRequirement: !!n.externalRequirement, notes: String(n.notes ?? '') }));
    });
  }
  private async v2<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const r = await this.f(V2, { method: 'POST', headers: this.headers(true), body: JSON.stringify({ query, variables }) }); this.note(r);
    if (r.status === 429) { this.remaining = 0; throw new Error('nexus.limit'); }
    if (!r.ok) throw new Error(`Nexus Mods respondió ${r.status}`);
    const j = await r.json() as { data?: T; errors?: { message: string }[] };
    if (!j.data && j.errors?.length) throw new Error(`Nexus Mods: ${j.errors[0].message}`);
    return j.data as T;
  }
  /** 0.2.35 · Colecciones (los «modpacks» de Nexus): públicas, sin contenido para adultos. 20 por página. */
  collections(game: string, q: string, page = 0, sort: SortBy = 'relevance'): Promise<NexusHit[]> {
    if (!DOMAIN.test(game)) throw new Error('Juego de Nexus no válido.');
    const f: Record<string, unknown> = { gameDomain: [{ value: game, op: 'EQUALS' }], adultContent: [{ value: false, op: 'EQUALS' }] };
    if (q.trim()) f.name = [{ value: q.trim().slice(0, 80), op: 'WILDCARD' }];
    const by = sort === 'newest' ? 'createdAt' : sort === 'updated' ? 'updatedAt' : sort === 'downloads' ? 'downloads' : 'endorsements';
    const query = 'query($f: CollectionsSearchFilter, $s: [CollectionsSearchSort!], $o: Int, $c: Int){ collectionsV2(filter: $f, sort: $s, offset: $o, count: $c){ nodes { slug name summary endorsements totalDownloads tileImage { url } user { name } latestPublishedRevision { modCount } } } }';
    const variables = { f, s: [{ [by]: { direction: 'DESC' } }], o: page * 20, c: 20 };
    return this.cached(`cs:${JSON.stringify(variables)}`, this.ttlMs, async () => {
      const d = await this.v2<{ collectionsV2?: { nodes?: any[] } }>(query, variables);
      return (d.collectionsV2?.nodes ?? []).filter(n => /^[a-z0-9]{1,20}$/i.test(String(n.slug))).map(n => ({ source: 'nexus' as const, projectId: String(n.slug),
        title: String(n.name ?? ''), author: String(n.user?.name ?? ''), description: cleanText(String(n.summary ?? '')), iconUrl: n.tileImage?.url ?? null,
        downloads: Number(n.totalDownloads) || 0, pageUrl: `https://www.nexusmods.com/games/${game}/collections/${n.slug}`,
        mods: Number(n.latestPublishedRevision?.modCount) || 0 }));
    });
  }
  /** Una colección con su descripción y la lista exacta de archivos (mod + archivo) de su última revisión. */
  collection(game: string, slug: string): Promise<NexusCollection> {
    if (!DOMAIN.test(game) || !/^[a-z0-9]{1,20}$/i.test(slug)) throw new Error('Colección de Nexus no válida.');
    const query = 'query($s: String!, $g: String!){ collection(slug: $s, domainName: $g, viewAdultContent: false){ name summary description endorsements totalDownloads overallRating overallRatingCount tileImage { url } headerImage { url } user { name } updatedAt latestPublishedRevision { revisionNumber modCount totalSize } } collectionRevision(slug: $s, domainName: $g, viewAdultContent: false){ revisionNumber modFiles { fileId optional file { name version size mod { modId name } } } } }';
    return this.cached(`c:${game}:${slug}`, 30 * 60_000, async () => {
      const d = await this.v2<{ collection?: any; collectionRevision?: any }>(query, { s: slug, g: game });
      const c = d.collection; if (!c) throw new Error('Esa colección ya no está en Nexus Mods (o es solo para adultos).');
      const files = ((d.collectionRevision?.modFiles ?? []) as any[]).filter(m => m?.file?.mod?.modId && m.fileId).map(m => ({
        modId: Number(m.file.mod.modId), fileId: Number(m.fileId), modName: String(m.file.mod.name ?? ''), name: String(m.file.name ?? ''),
        version: String(m.file.version ?? ''), sizeKb: Number(m.file.size) || 0, optional: !!m.optional }));
      return { slug, name: String(c.name ?? ''), summary: cleanText(String(c.summary ?? '')), description: String(c.description ?? ''),
        endorsements: Number(c.endorsements) || 0, downloads: Number(c.totalDownloads) || 0,
        rating: c.overallRating != null ? Number(c.overallRating) : null, ratingCount: Number(c.overallRatingCount) || 0,
        images: [c.headerImage?.url, c.tileImage?.url].filter((u: unknown): u is string => typeof u === 'string' && /^https:\/\//.test(u)),
        author: String(c.user?.name ?? ''), updated: c.updatedAt ? String(c.updatedAt) : null,
        revision: Number(d.collectionRevision?.revisionNumber ?? c.latestPublishedRevision?.revisionNumber) || 0,
        sizeKb: Math.round((Number(c.latestPublishedRevision?.totalSize) || 0) / 1024), files,
        pageUrl: `https://www.nexusmods.com/games/${game}/collections/${slug}` };
    });
  }
  /** Enlace de descarga. Premium: sin key/expires. Gratis: con los del enlace nxm:// (si no, Nexus responde 403). */
  async downloadLink(game: string, modId: number, fileId: number, nxm?: Pick<NxmLink, 'key' | 'expires'>): Promise<string> {
    if (!DOMAIN.test(game)) throw new Error('Juego de Nexus no válido.');
    const qs = nxm ? `?key=${encodeURIComponent(nxm.key)}&expires=${nxm.expires}` : '';
    const list = await this.v1<{ URI: string; short_name?: string }[]>(`/games/${game}/mods/${modId}/files/${fileId}/download_link.json${qs}`);
    const uri = list.find(x => /^https:\/\//.test(x.URI))?.URI;
    if (!uri) throw new Error('Nexus Mods no dio un enlace de descarga.');
    return uri;
  }
}
