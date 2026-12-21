import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';

export class ChecksumError extends Error {
  constructor(public file: string) { super(`El archivo ${path.basename(file)} está dañado (sha1 no coincide)`); }
}

export async function sha1File(p: string): Promise<string> {
  const h = crypto.createHash('sha1');
  for await (const chunk of fs.createReadStream(p)) h.update(chunk);
  return h.digest('hex');
}

export async function downloadFile(url: string, dest: string, sha1: string,
  opts: { retries?: number; timeoutMs?: number; onProgress?: (bytes: number) => void } = {}): Promise<void> {
  if (fs.existsSync(dest) && await sha1File(dest) === sha1) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = dest + '.part'; const retries = opts.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let out: fs.WriteStream | null = null;
    try {
      // Sin límite, una conexión colgada dejaría la instalación esperando para siempre.
      const r = await fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 5 * 60_000) });
      // Una redirección no puede bajar de https a http (GitHub Releases redirige https → https).
      if (url.startsWith('https:') && !r.url.startsWith('https:')) throw new Error(`Redirección insegura en ${url}`);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} en ${url}`);
      const h = crypto.createHash('sha1'); out = fs.createWriteStream(part);
      for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
        h.update(chunk); out.write(chunk); opts.onProgress?.(chunk.length);
      }
      await new Promise<void>((res, rej) => out!.end((e?: Error | null) => e ? rej(e) : res()));
      if (h.digest('hex') !== sha1) throw new ChecksumError(dest);
      fs.renameSync(part, dest); return;
    } catch (e) {
      lastErr = e;
      // Cerrar el handle antes de borrar: en Windows un .part abierto da EBUSY/EPERM.
      if (out) await new Promise<void>(res => { out!.once('close', () => res()); out!.destroy(); });
      fs.rmSync(part, { force: true });
    }
  }
  throw lastErr;
}
