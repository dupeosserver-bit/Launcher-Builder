// Videos de YouTube (fondo del launcher y música): reconocer el enlace y armar la URL del reproductor.
// Se usa siempre youtube-nocookie.com (sin cookies de seguimiento hasta que se reproduce). Puro.

export const YT_ID_RE = /^[\w-]{11}$/;
export const YT_EMBED_ORIGIN = 'https://www.youtube-nocookie.com';
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be',
  'youtube-nocookie.com', 'www.youtube-nocookie.com']);

/** youtube.com/watch?v=…, youtu.be/…, youtube.com/shorts/… (vertical), /embed/…, /live/…. null si no es de YouTube. */
export function parseYoutubeUrl(input: string): { id: string; vertical: boolean } | null {
  const s = input.trim(); if (!s || /\s/.test(s)) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase(); if (!HOSTS.has(host)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  let id: string | null | undefined; let vertical = false;
  if (host.endsWith('youtu.be')) id = parts[0];
  else if (parts[0] === 'watch') id = u.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) { id = parts[1]; vertical = parts[0] === 'shorts'; }
  return id && YT_ID_RE.test(id) ? { id, vertical } : null;
}

/** Reproductor sin controles: arranca solo y en silencio (el launcher le sube el volumen si toca). loop = repetir. */
export function youtubeEmbedUrl(id: string, o: { loop?: boolean } = {}): string {
  if (!YT_ID_RE.test(id)) throw new Error('Video de YouTube no válido');
  const q = new URLSearchParams({ autoplay: '1', mute: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3',
    modestbranding: '1', playsinline: '1', rel: '0', enablejsapi: '1', ...(o.loop ? { loop: '1', playlist: id } : {}) });
  return `${YT_EMBED_ORIGIN}/embed/${id}?${q}`;
}

/** Miniatura (16:9, siempre existe). */
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

/** Las ventanas de la app cargan desde file:// y el reproductor se pide sin Referer: YouTube lo rechaza (error 153).
 *  El main le pone uno a esas peticiones (solo a youtube-nocookie.com). */
export const YT_FRAME_URLS = [`${YT_EMBED_ORIGIN}/*`];
export function withYoutubeReferer(h: Record<string, string>): Record<string, string> {
  return h.Referer || h.referer ? h : { ...h, Referer: `${YT_EMBED_ORIGIN}/` };
}
