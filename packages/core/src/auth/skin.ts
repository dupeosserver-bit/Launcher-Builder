import type { Session } from '../launch/launchGame';

// Cambiar la skin de una cuenta premium: por archivo PNG o por enlace. Errores = claves de traducción del launcher.
const API = 'https://api.minecraftservices.com/minecraft/profile/skins';
const MAX = 1024 * 1024;
type Variant = 'classic' | 'slim';
type Fetcher = typeof fetch;

/** Ancho/alto de un PNG (cabecera IHDR) o null si no es PNG. */
export function pngSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47 || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Minecraft solo acepta skins PNG de 64x64 (o el formato antiguo 64x32). */
export function validateSkin(buf: Buffer): void {
  const s = buf.length <= MAX ? pngSize(buf) : null;
  if (!s || s.width !== 64 || (s.height !== 64 && s.height !== 32)) throw new Error('errors.skinInvalid');
}

export async function fetchSkin(url: string, fetcher: Fetcher = fetch): Promise<Buffer> {
  let u: URL; try { u = new URL(url); } catch { throw new Error('errors.skinUrl'); }
  if (u.protocol !== 'https:') throw new Error('errors.skinUrl');
  let r: Response; try { r = await fetcher(u.href); } catch { throw new Error('errors.skinDownload'); }
  if (!r.ok) throw new Error('errors.skinDownload');
  if (Number(r.headers.get('content-length') ?? 0) > MAX) throw new Error('errors.skinInvalid');
  // content-length puede faltar (chunked): se corta al pasar de MAX en vez de leer todo a memoria.
  const chunks: Uint8Array[] = []; let size = 0;
  if (r.body) for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length; if (size > MAX) throw new Error('errors.skinInvalid'); chunks.push(c);
  }
  const buf = Buffer.concat(chunks); validateSkin(buf); return buf;
}

export async function uploadSkin(session: Session, png: Buffer, variant: Variant, fetcher: Fetcher = fetch): Promise<void> {
  validateSkin(png);
  const form = new FormData();
  form.append('variant', variant);
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'skin.png');
  const r = await fetcher(API, { method: 'POST', headers: { Authorization: `Bearer ${session.accessToken}` }, body: form });
  if (!r.ok) throw new Error(`No se pudo cambiar la skin (HTTP ${r.status})`);
}

/** Primero se valida el PNG del enlace; luego Mojang lo toma por URL y, si la rechaza, se sube el archivo descargado. */
export async function uploadSkinUrl(session: Session, url: string, variant: Variant, fetcher: Fetcher = fetch): Promise<void> {
  const png = await fetchSkin(url, fetcher);
  const r = await fetcher(API, { method: 'POST', body: JSON.stringify({ variant, url }),
    headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' } }).catch(() => null);
  if (!r?.ok) await uploadSkin(session, png, variant, fetcher);
}
