// Novedades al momento: el Builder sube news.json junto al manifiesto (<base>/<packId>/news.json) y el launcher
// lo lee de la misma carpeta que su updateUrl al abrir y cada pocos minutos (sin esperar a una actualización).
import { z } from 'zod';
import { NewsListSchema, type NewsItem } from '../pack/schema';
import { normalizeServerBase, serverUrls, PACK_ID_RE, UploadError } from './uploadUpdate';

export const NewsFileSchema = z.object({ format: z.literal(1), news: NewsListSchema });
export type NewsFile = z.infer<typeof NewsFileSchema>;

/** news.json en la misma carpeta que el manifiesto (updateUrl). */
export const newsUrl = (updateUrl: string) => new URL('news.json', updateUrl).toString();

/** Las que ve el jugador: no ocultas y sin «Mostrar hasta» vencido; la más nueva primero. */
export function visibleNews(list: readonly NewsItem[], now = Date.now()): NewsItem[] {
  return list.filter(n => !n.hidden && (!n.until || n.until > now)).sort((a, b) => b.at - a.at);
}

/**
 * Lee news.json del servidor. null = el servidor no tiene (404: nunca se publicaron novedades ahí, se usan las del pack).
 * Lanza si no hay red o la respuesta no vale (el launcher usa entonces su copia guardada).
 */
export async function fetchNews(updateUrl: string, f: typeof fetch = fetch): Promise<NewsItem[] | null> {
  const u = new URL(newsUrl(updateUrl));
  if (u.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw new Error('https');
  const r = await f(`${u}?t=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
  if (u.protocol === 'https:' && r.url && !r.url.startsWith('https:')) throw new Error('https');
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return NewsFileSchema.parse(await r.json()).news;
}

/** Sube news.json a <base>/_api/<packId>/news (con el token, como el manifiesto). */
export async function uploadNews(o: { base: string; packId: string; token: string; news: NewsItem[]; fetch?: typeof fetch }): Promise<void> {
  const base = normalizeServerBase(o.base); if (!base) throw new UploadError('vps.err.url');
  if (!PACK_ID_RE.test(o.packId)) throw new UploadError('vps.err.packId');
  if (!o.token.trim()) throw new UploadError('vps.err.noToken');
  const body: NewsFile = { format: 1, news: NewsListSchema.parse(o.news) };
  let r: Response;
  try {
    r = await (o.fetch ?? fetch)(`${serverUrls(base, o.packId).api}/news`, { method: 'PUT',
      headers: { authorization: `Bearer ${o.token.trim()}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  } catch (e) { throw new UploadError('vps.err.network', String((e as Error)?.message ?? e)); }
  if (r.ok) return;
  if (r.status === 401 || r.status === 403) throw new UploadError('vps.err.token');
  if (r.status === 413) throw new UploadError('vps.err.tooBig');
  // Servidor de antes de la 0.2.20 (no conoce /news): hay que copiarle el server.mjs nuevo.
  if (r.status === 404) throw new UploadError('vps.err.oldServer');
  throw new UploadError('vps.err.server', `HTTP ${r.status}`);
}
