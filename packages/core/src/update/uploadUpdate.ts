// Publicar en el servidor propio (VPS) en vez de GitHub Releases: cada launcher en <base>/<packId>/ con
// manifest.json y los archivos nombrados por su sha1 (la misma carpeta update/ de buildUpdateFolder).
// Solo se suben las huellas que el servidor no tiene; el manifiesto va al final, cuando ya están todas.
import fs from 'node:fs'; import path from 'node:path';
import { ManifestSchema } from './manifest';

export const PACK_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;

/** Base del servidor sin «/» final; solo https (o http local para pruebas). null si no vale. */
export function normalizeServerBase(url: string): string | null {
  const s = url.trim().replace(/\/+$/, '');
  let u: URL; try { u = new URL(s); } catch { return null; }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
  if (u.search || u.hash || u.username || u.password) return null;
  return s;
}

/** Dirección pública del manifiesto (la que lee el launcher) y la de subida. */
export function serverUrls(base: string, packId: string) {
  const b = base.replace(/\/+$/, '');
  return { manifest: `${b}/${packId}/manifest.json`, api: `${b}/_api/${packId}` };
}

export type UploadProgress = (done: number, total: number, label: string) => void;
export type UploadOptions = {
  base: string; packId: string; token: string;
  /** Carpeta update/ (manifest.json + blobs por sha1). */
  dir: string;
  fetch?: typeof fetch; retries?: number; sleep?: (ms: number) => Promise<void>; onProgress?: UploadProgress;
};

/** Error con clave de traducción (vps.err.*) para que la ventana lo diga en el idioma del creador. */
export class UploadError extends Error { constructor(public code: string, detail?: string) { super(detail ? `${code}: ${detail}` : code); } }

const RETRY = (s: number) => s === 408 || s === 425 || s === 429 || s >= 500;

/** Sube a <base>/_api/<packId>/ lo que falte y luego el manifiesto. Devuelve cuántos archivos subió y cuántos ya estaban. */
export async function uploadUpdate(o: UploadOptions): Promise<{ uploaded: number; skipped: number; manifestUrl: string }> {
  const base = normalizeServerBase(o.base); if (!base) throw new UploadError('vps.err.url');
  if (!PACK_ID_RE.test(o.packId)) throw new UploadError('vps.err.packId');
  if (!o.token.trim()) throw new UploadError('vps.err.noToken');
  const f = o.fetch ?? fetch; const tries = (o.retries ?? 3) + 1;
  const sleep = o.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  const urls = serverUrls(base, o.packId); const auth = { authorization: `Bearer ${o.token.trim()}` };

  /** Una petición con reintentos (red caída, 5xx, 429). 401/403 no se reintentan: el token está mal. */
  const call = async (url: string, init: RequestInit): Promise<Response> => {
    let last = '';
    for (let n = 0; n < tries; n++) {
      if (n) await sleep(500 * 2 ** (n - 1));
      let r: Response;
      try { r = await f(url, { ...init, headers: { ...auth, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(10 * 60_000) }); }
      catch (e) { last = String((e as Error)?.message ?? e); continue; }
      if (r.ok) return r;
      if (r.status === 401 || r.status === 403) throw new UploadError('vps.err.token');
      if (r.status === 413) throw new UploadError('vps.err.tooBig');
      last = `HTTP ${r.status}`;
      if (!RETRY(r.status)) throw new UploadError('vps.err.server', last);
    }
    throw new UploadError('vps.err.network', last);
  };

  const raw = fs.readFileSync(path.join(o.dir, 'manifest.json'), 'utf8');
  const m = ManifestSchema.parse(JSON.parse(raw));
  // Huellas a publicar (los archivos vacíos no tienen blob: el launcher los crea).
  const want = [...new Set([m.packJson, ...m.files].filter(x => x.size > 0).map(x => x.sha1))];
  const res = await call(`${urls.api}/missing`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sha1: want }) });
  const body = await res.json().catch(() => null) as { missing?: unknown } | null;
  if (!Array.isArray(body?.missing)) throw new UploadError('vps.err.server', 'missing');
  const missing = want.filter(s => (body!.missing as unknown[]).includes(s));
  const total = missing.length + 1; let done = 0;
  const names = new Map<string, string>();
  for (const x of [...m.files].reverse()) names.set(x.sha1, x.path);
  names.set(m.packJson.sha1, 'pack.json');
  o.onProgress?.(0, total, '');
  for (const sha of missing) {
    const file = path.join(o.dir, sha);
    if (!fs.existsSync(file)) throw new UploadError('vps.err.localMissing', sha);
    const data = fs.readFileSync(file);
    await call(`${urls.api}/blob/${sha}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: data });
    o.onProgress?.(++done, total, names.get(sha) ?? sha);
  }
  await call(`${urls.api}/manifest`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: raw });
  o.onProgress?.(total, total, 'manifest.json');
  return { uploaded: missing.length, skipped: want.length - missing.length, manifestUrl: urls.manifest };
}

/** «Probar conexión» de Ajustes: el servidor responde y acepta el token. */
export async function checkServer(base: string, token: string, f: typeof fetch = fetch): Promise<'ok' | 'token' | 'noAnswer' | 'url'> {
  const b = normalizeServerBase(base); if (!b) return 'url';
  try {
    const r = await f(`${b}/_api/check`, { headers: { authorization: `Bearer ${token.trim()}` }, signal: AbortSignal.timeout(10_000) });
    return r.ok ? 'ok' : r.status === 401 || r.status === 403 ? 'token' : 'noAnswer';
  } catch { return 'noAnswer'; }
}
