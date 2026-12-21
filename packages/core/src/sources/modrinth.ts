import { loadersFor, type Candidate, type ContentKind, type Dep, type Fetch, type ProjectDetails, type ProjectVersion, type SearchHit, type SearchTarget, type SortBy, type Target } from './types';

const API = 'https://api.modrinth.com/v2';
const UA = { 'User-Agent': 'LauncherBuilder/0.1' };
const TYPE: Record<SearchTarget['kind'], string> = { mods: 'mod', resourcepacks: 'resourcepack', shaderpacks: 'shader', modpacks: 'modpack' };
const RANK: Record<string, number> = { release: 0, beta: 1, alpha: 2 };

type MrFile = { primary: boolean; filename: string; url: string; hashes: { sha1: string } };
type MrVersion = { id: string; project_id: string; version_number?: string; game_versions?: string[]; version_type: string; date_published: string; files: MrFile[];
  dependencies: { project_id: string | null; version_id?: string | null; dependency_type: string }[] };

export function pickVersion<T extends { version_type: string; date_published: string }>(vs: T[]): T | null {
  return [...vs].sort((a, b) => (RANK[a.version_type] ?? 3) - (RANK[b.version_type] ?? 3)
    || b.date_published.localeCompare(a.date_published))[0] ?? null;
}
const primary = (v: MrVersion) => v.files.find(f => f.primary) ?? v.files[0];

function toCandidate(v: MrVersion, title: string, kind: ContentKind): Candidate | null {
  const file = primary(v); if (!file) return null;
  const deps: Dep[] = v.dependencies.filter(d => d.dependency_type === 'required' || d.dependency_type === 'incompatible')
    .map(d => ({ ...(d.project_id ? { projectId: d.project_id } : { versionId: d.version_id ?? undefined }), type: d.dependency_type as Dep['type'] }));
  return { source: 'modrinth', projectId: v.project_id, title, deps,
    entry: { source: 'modrinth', projectId: v.project_id, versionId: v.id, file: `${kind}/${file.filename}`, url: file.url, sha1: file.hashes.sha1 } };
}

export class Modrinth {
  constructor(private f: Fetch = fetch) {}
  private async get<T>(url: string, init: RequestInit = {}): Promise<T> {
    const r = await this.f(url, { ...init, headers: { ...UA, ...((init.headers as Record<string, string>) ?? {}) } });
    if (!r.ok) throw new Error(`Modrinth respondió ${r.status}`);
    return r.json() as Promise<T>;
  }

  async search(q: string, t: SearchTarget, page = 0, sort: SortBy = 'relevance'): Promise<SearchHit[]> {
    // Solo lo compatible con la versión elegida (también modpacks; sin versión elegida, los modpacks salen todos).
    const facets = [[`project_type:${TYPE[t.kind]}`], ...(!t.minecraft ? [] : [[`versions:${t.minecraft}`]])];
    const loaders = loadersFor(t); if (loaders.length) facets.push(loaders.map(l => `categories:${l}`));
    const qs = new URLSearchParams({ query: q, limit: '20', offset: String(page * 20), index: sort, facets: JSON.stringify(facets) });
    const r = await this.get<{ hits: any[] }>(`${API}/search?${qs}`);
    return r.hits.map(h => ({ source: 'modrinth', projectId: h.project_id, title: h.title, author: h.author, description: h.description,
      iconUrl: h.icon_url || null, downloads: h.downloads, pageUrl: `https://modrinth.com/${h.project_type}/${h.slug}` }));
  }

  async best(projectId: string, t: Target): Promise<Candidate | null> {
    const qs = new URLSearchParams({ game_versions: JSON.stringify([t.minecraft]) });
    const loaders = loadersFor(t); if (loaders.length) qs.set('loaders', JSON.stringify(loaders));
    const id = encodeURIComponent(projectId);
    const [versions, project] = await Promise.all([this.get<MrVersion[]>(`${API}/project/${id}/version?${qs}`), this.get<{ title: string }>(`${API}/project/${id}`)]);
    const v = pickVersion(versions); return v ? toCandidate(v, project.title, t.kind) : null;
  }

  /** Versiones compatibles con la instancia (todas, en modpacks), de la más reciente a la más antigua. */
  async versions(projectId: string, t: SearchTarget): Promise<ProjectVersion[]> {
    const qs = new URLSearchParams();
    if (t.minecraft) qs.set('game_versions', JSON.stringify([t.minecraft])); const l = loadersFor(t); if (l.length) qs.set('loaders', JSON.stringify(l));
    const vs = await this.get<MrVersion[]>(`${API}/project/${encodeURIComponent(projectId)}/version?${qs}`);
    return vs.sort((a, b) => b.date_published.localeCompare(a.date_published)).map(v => ({ id: v.id, name: primary(v)?.filename ?? v.version_number ?? v.id,
      type: (['release', 'beta', 'alpha'].includes(v.version_type) ? v.version_type : 'release') as ProjectVersion['type'], date: v.date_published, gameVersions: v.game_versions ?? [] }));
  }

  /** Descripción (Markdown) y enlaces del proyecto para el panel de detalles. */
  async details(projectId: string): Promise<ProjectDetails> {
    const p = await this.get<Record<string, any>>(`${API}/project/${encodeURIComponent(projectId)}`);
    const links = [['issues', p.issues_url], ['source', p.source_url], ['wiki', p.wiki_url], ['discord', p.discord_url]]
      .filter(([, u]) => typeof u === 'string' && u.startsWith('https://')).map(([label, url]) => ({ label, url }));
    return { body: String(p.body ?? ''), format: 'markdown', links };
  }

  /** Archivo principal de una versión (el .mrpack de un modpack). */
  async versionFile(versionId: string): Promise<{ url: string; sha1: string; filename: string }> {
    const v = await this.get<MrVersion>(`${API}/version/${encodeURIComponent(versionId)}`); const f = primary(v);
    if (!f) throw new Error('Esa versión no tiene archivos.');
    return { url: f.url, sha1: f.hashes.sha1, filename: f.filename };
  }

  /** Dependencias que Modrinth da solo por versión (sin project_id). */
  async versionCandidate(versionId: string, kind: ContentKind): Promise<Candidate | null> {
    const v = await this.get<MrVersion>(`${API}/version/${encodeURIComponent(versionId)}`);
    const p = await this.get<{ title: string }>(`${API}/project/${encodeURIComponent(v.project_id)}`);
    return toCandidate(v, p.title, kind);
  }

  async byHashes(sha1s: string[]): Promise<Record<string, { projectId: string; versionId: string; url: string }>> {
    if (!sha1s.length) return {};
    const r = await this.get<Record<string, MrVersion>>(`${API}/version_files`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hashes: sha1s, algorithm: 'sha1' }) });
    const out: Record<string, { projectId: string; versionId: string; url: string }> = {};
    for (const [hash, v] of Object.entries(r)) {
      const file = v.files.find(x => x.hashes.sha1 === hash) ?? primary(v);
      if (file) out[hash] = { projectId: v.project_id, versionId: v.id, url: file.url };
    }
    return out;
  }
}
