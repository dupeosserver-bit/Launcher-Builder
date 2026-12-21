// Respuesta HTTP para un archivo local con soporte de Range: los <video> la necesitan para reproducir en bucle y
// buscar sin cargar el archivo entero en memoria. La usan los protocol.handle('lp-asset') de las apps.
import fs from 'node:fs'; import path from 'node:path'; import { Readable } from 'node:stream';

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm' };
export const mediaType = (file: string): 'image' | 'video' | null => {
  const m = MIME[path.extname(file).toLowerCase()]; return m ? (m.startsWith('video/') ? 'video' : 'image') : null;
};

const body = (file: string, opts?: { start: number; end: number }) =>
  Readable.toWeb(fs.createReadStream(file, opts)) as unknown as ReadableStream;

export function fileResponse(file: string, range: string | null): Response {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });
  const size = fs.statSync(file).size;
  const headers: Record<string, string> = { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    end = Math.min(end, size - 1); start = Math.min(start, end);
    if (size === 0 || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(body(file, { start, end }), { status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(body(file), { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}
