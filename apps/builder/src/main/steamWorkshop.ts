// Steam Workshop (opcional, con la llave de Steam Web API del creador): solo LISTAR mods, p. ej. los de tModLoader para
// Terraria. Bajar del Workshop lo hace Steam (al suscribirse), así que aquí no se descarga nada: se abre su página.
import { cleanText } from '../shared/games';
import type { Fetch, SortBy } from './nexus';

export type WorkshopHit = { source: 'workshop'; projectId: string; title: string; author: string; description: string; iconUrl: string | null;
  downloads: number; pageUrl: string };
const API = 'https://api.steampowered.com';
/** query_type de IPublishedFileService/QueryFiles: 12 = por texto, 9 = más suscritos, 1 = más nuevos, 21 = actualizados. */
const QUERY: Record<SortBy, number> = { relevance: 12, downloads: 9, follows: 9, newest: 1, updated: 21 };
/** Página pública de un mod del Workshop. */
export const workshopPage = (id: string) => `https://steamcommunity.com/sharedfiles/filedetails/?id=${encodeURIComponent(id)}`;
/** BBCode de Steam ([b], [url=…]) fuera; queda texto plano. */
const plain = (s: string) => cleanText(String(s ?? '').replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, ' '));

export class SteamWorkshop {
  constructor(private key: string, private f: Fetch = fetch) {}
  /** ¿La llave sirve? Steam responde 403 si no. */
  async test(): Promise<void> {
    if (!this.key) throw new Error('juegos.steam.needKey');
    const r = await this.f(`${API}/ISteamWebAPIUtil/GetSupportedAPIList/v1/?key=${encodeURIComponent(this.key)}`);
    if (r.status === 401 || r.status === 403) throw new Error('juegos.steam.badKey');
    if (!r.ok) throw new Error(`Steam respondió ${r.status}`);
  }
  /** Mods del Workshop de un juego (AppID), 20 por página. */
  async search(appid: number, q: string, page = 0, sort: SortBy = 'relevance'): Promise<WorkshopHit[]> {
    if (!this.key) throw new Error('juegos.steam.needKey');
    if (!Number.isInteger(appid) || appid <= 0) throw new Error('AppID no válido.');
    const text = q.trim();
    const qs = new URLSearchParams({ key: this.key, appid: String(appid), numperpage: '20', page: String(page + 1), return_short_description: 'true',
      return_previews: 'true', query_type: String(text ? (sort === 'relevance' ? 12 : QUERY[sort]) : sort === 'relevance' ? 9 : QUERY[sort]) });
    if (text) qs.set('search_text', text.slice(0, 100));
    const r = await this.f(`${API}/IPublishedFileService/QueryFiles/v1/?${qs}`);
    if (r.status === 401 || r.status === 403) throw new Error('juegos.steam.badKey');
    if (!r.ok) throw new Error(`Steam respondió ${r.status}`);
    const j = await r.json() as { response?: { publishedfiledetails?: any[] } };
    return (j.response?.publishedfiledetails ?? []).filter(d => d && d.publishedfileid && !d.banned).map(d => ({ source: 'workshop' as const,
      projectId: String(d.publishedfileid), title: String(d.title ?? ''), author: '', description: plain(d.short_description ?? d.file_description ?? ''),
      iconUrl: /^https:\/\//.test(String(d.preview_url ?? '')) ? String(d.preview_url) : null,
      downloads: Number(d.lifetime_subscriptions ?? d.subscriptions) || 0, pageUrl: workshopPage(String(d.publishedfileid)) }));
  }
}
