// Thunderstore: mods con BepInEx, sin llave y con descarga directa. La API v1 da la lista completa de la comunidad;
// se guarda una hora y se busca aquí (las comunidades chicas, como TCG Card Shop Simulator, tienen pocas decenas).
import fs from 'node:fs'; import path from 'node:path';
import type { Fetch, SortBy } from './nexus';
export type TsVersion = { version_number: string; download_url: string; downloads: number; date_created: string; file_size: number;
  description: string; icon: string; dependencies?: string[] };
export type TsPackage = { name: string; full_name: string; owner: string; package_url: string; date_updated: string; date_created: string;
  rating_score: number; is_deprecated: boolean; has_nsfw_content: boolean; categories?: string[]; versions: TsVersion[] };
export type TsHit = { source: 'thunderstore'; projectId: string; title: string; author: string; description: string; iconUrl: string | null;
  downloads: number; pageUrl: string };

const COMMUNITY = /^[a-z0-9-]{1,60}$/;
/** Programas para manejar mods (no son mods): r2modman, Gale… se suben a Thunderstore pero no van en el juego. */
const MANAGERS = /^(r2modman(plus)?|galemodmanager|thunderstore_?mod_?manager)$/i;
const total = (p: TsPackage) => p.versions.reduce((n, v) => n + (v.downloads || 0), 0);
/** Busca en la lista: sin obsoletos ni NSFW, por nombre/dueño/descripción, ordenado y en páginas de 20. */
export function searchPackages(list: TsPackage[], q: string, page = 0, sort: SortBy = 'relevance'): TsHit[] {
  const n = q.trim().toLowerCase();
  const ok = list.filter(p => !p.is_deprecated && !p.has_nsfw_content && p.versions.length && !MANAGERS.test(p.name) &&
    (!n || p.full_name.toLowerCase().includes(n) || (p.versions[0].description ?? '').toLowerCase().includes(n)));
  const by: Record<SortBy, (a: TsPackage, b: TsPackage) => number> = {
    relevance: (a, b) => (n ? Number(b.name.toLowerCase().includes(n)) - Number(a.name.toLowerCase().includes(n)) : 0) || total(b) - total(a),
    downloads: (a, b) => total(b) - total(a), follows: (a, b) => b.rating_score - a.rating_score,
    newest: (a, b) => b.date_created.localeCompare(a.date_created), updated: (a, b) => b.date_updated.localeCompare(a.date_updated) };
  return ok.sort(by[sort]).slice(page * 20, page * 20 + 20).map(p => ({ source: 'thunderstore', projectId: `${p.owner}/${p.name}`,
    title: p.name.replace(/_/g, ' '), author: p.owner, description: p.versions[0].description ?? '', iconUrl: p.versions[0].icon || null,
    downloads: total(p), pageUrl: p.package_url }));
}

/** 0.2.36: solo lo que usa el Builder. La lista de R.E.P.O. pesa 35 MB (7.000 paquetes, 29.000 versiones); así queda en ~12 MB:
 *  descripción, ícono y dependencias solo en la última versión (las viejas usan las de la última). */
export function slimPackages(raw: TsPackage[]): TsPackage[] {
  return (Array.isArray(raw) ? raw : []).filter(p => p && Array.isArray(p.versions)).map(p => ({ name: p.name, full_name: p.full_name, owner: p.owner,
    package_url: p.package_url, date_updated: p.date_updated, date_created: p.date_created, rating_score: p.rating_score,
    is_deprecated: p.is_deprecated, has_nsfw_content: p.has_nsfw_content, categories: p.categories,
    versions: p.versions.map((v, i) => i === 0
      ? { version_number: v.version_number, download_url: v.download_url, downloads: v.downloads, date_created: v.date_created, file_size: v.file_size,
          description: v.description, icon: v.icon, dependencies: v.dependencies }
      : { version_number: v.version_number, download_url: v.download_url, downloads: v.downloads, date_created: v.date_created, file_size: v.file_size,
          description: '', icon: '' }) }));
}
/** Baja la lista de una comunidad y la recorta (en el proceso de tareas, para no trabar la ventana). */
export async function fetchSlimList(community: string, f: Fetch = fetch): Promise<TsPackage[]> {
  if (!COMMUNITY.test(community)) throw new Error('Comunidad de Thunderstore no válida.');
  const r = await f(`https://thunderstore.io/c/${community}/api/v1/package/`, { headers: { Accept: 'application/json', 'User-Agent': 'LauncherBuilder' } });
  if (!r.ok) throw new Error(`Thunderstore respondió ${r.status}`);
  return slimPackages(await r.json() as TsPackage[]);
}

export type TsLoader = (community: string) => Promise<TsPackage[]>;
export class Thunderstore {
  private cache = new Map<string, { at: number; v: TsPackage[] }>();
  private loading = new Map<string, Promise<TsPackage[]>>();
  /** cacheDir: copia en disco (sirve al volver a abrir la app dentro de la hora). load: quién la baja (el proceso de tareas). */
  constructor(private f: Fetch = fetch, private ttlMs = 3600_000, private cacheDir?: string, private load?: TsLoader) {}
  private file(c: string) { return this.cacheDir ? path.join(this.cacheDir, `thunderstore-${c}.json`) : ''; }
  async list(community: string): Promise<TsPackage[]> {
    if (!COMMUNITY.test(community)) throw new Error('Comunidad de Thunderstore no válida.');
    const c = this.cache.get(community); if (c && Date.now() - c.at < this.ttlMs) return c.v;
    // Dos búsquedas seguidas (lista + modpacks) no bajan la lista dos veces.
    const busy = this.loading.get(community); if (busy) return busy;
    const p = this.fresh(community).finally(() => this.loading.delete(community));
    this.loading.set(community, p); return p;
  }
  private async fresh(community: string): Promise<TsPackage[]> {
    const file = this.file(community);
    if (file) try {
      const st = await fs.promises.stat(file);
      if (Date.now() - st.mtimeMs < this.ttlMs) {
        const v = JSON.parse(await fs.promises.readFile(file, 'utf8')) as TsPackage[];
        if (Array.isArray(v) && v.length) { this.cache.set(community, { at: st.mtimeMs, v }); return v; }
      }
    } catch { /* sin copia en disco */ }
    const v = this.load ? await this.load(community).catch(() => fetchSlimList(community, this.f)) : await fetchSlimList(community, this.f);
    this.cache.set(community, { at: Date.now(), v });
    if (file) void fs.promises.mkdir(path.dirname(file), { recursive: true }).then(() => fs.promises.writeFile(file, JSON.stringify(v))).catch(() => {});
    return v;
  }
  async search(community: string, q: string, page = 0, sort: SortBy = 'relevance') { return searchPackages(await this.list(community), q, page, sort); }
  /** El paquete («dueño/nombre») y el README de su última versión (Markdown; vacío si no se pudo). Se guarda en memoria. */
  private readmes = new Map<string, string>();
  async detail(community: string, id: string): Promise<{ pkg: TsPackage; readme: string }> {
    const pkg = (await this.list(community)).find(x => `${x.owner}/${x.name}` === id);
    if (!pkg) throw new Error('Ese paquete ya no está en Thunderstore.');
    const v = pkg.versions[0]?.version_number ?? ''; const k = `${id}@${v}`;
    let readme = this.readmes.get(k);
    if (readme === undefined) {
      try {
        const r = await this.f(`https://thunderstore.io/api/experimental/package/${encodeURIComponent(pkg.owner)}/${encodeURIComponent(pkg.name)}/${encodeURIComponent(v)}/readme/`,
          { headers: { Accept: 'application/json', 'User-Agent': 'LauncherBuilder' } });
        readme = r.ok ? String(((await r.json()) as { markdown?: string }).markdown ?? '') : '';
      } catch { readme = ''; }
      this.readmes.set(k, readme);
    }
    return { pkg, readme };
  }
  /** Versiones de un paquete («dueño/nombre»), la más nueva primero. */
  async files(community: string, id: string): Promise<TsVersion[]> {
    const p = (await this.list(community)).find(x => `${x.owner}/${x.name}` === id);
    if (!p) throw new Error('Ese paquete ya no está en Thunderstore.');
    return p.versions.filter(v => /^https:\/\/(gcdn\.)?thunderstore\.io\//.test(v.download_url));
  }
}
