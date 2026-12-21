import fs from 'node:fs'; import path from 'node:path';
import { parsePack, type Pack } from '../pack/schema';
import { downloadFile, sha1File } from '../download/download';
import { safeJoin } from '../fsutil/safePath';
import { walkFiles } from '../fsutil/walk';
import { renameRetry } from '../install/cleanInstall';
import { ManifestSchema, blobUrl, compareVersions, diffFiles } from './manifest';
import { UpdateSignatureError, verifyManifest } from './sign';

const EMPTY_SHA1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';

/**
 * Si updateUrl anuncia una packVersion mayor, arma la nueva versión en <payloadDir>.new (reutiliza lo que no cambió,
 * baja el resto con verificación sha1) y solo al final la cambia por payloadDir. Cualquier fallo deja la versión actual.
 */
/** Motivo legible de un fallo al actualizar: el fetch de Node solo dice «fetch failed»; el código real (ENOTFOUND = el
 *  nombre del servidor no se resolvió/DNS, ECONNREFUSED, ETIMEDOUT…) viene en cause. */
export function updateErrorReason(e: unknown): string {
  const x = e as { name?: string; message?: string; cause?: { code?: string } } | null;
  if (x instanceof UpdateSignatureError) return x.code;
  if (x?.name === 'TimeoutError') return 'TIMEOUT';
  if (x?.cause?.code) return x.cause.code;
  if (x?.name === 'ZodError') return 'BAD_MANIFEST';
  return x?.message || String(e);
}

/** Búsqueda automática con el launcher abierto: no mientras se juega y no más seguido que gapMs. */
export const autoCheckDue = (lastAt: number, now: number, playing: boolean, gapMs = 60_000) => !playing && now - lastAt >= gapMs;

/** onFound: hay una versión más nueva (antes de bajar nada), para decir «Actualizando a la vN».
 *  opts.publicKey: la llave del .exe (manda sobre la del pack instalado). Con llave, solo vale un manifiesto firmado
 *  con ella y un pack.json nuevo que traiga la misma llave; sin llave (packs viejos) todo sigue como antes. */
export async function applyUpdate(pack: Pack, payloadDir: string, onProgress: (done: number, total: number) => void = () => {},
  onFound: (version: string) => void = () => {}, opts: { publicKey?: string | null } = {}): Promise<Pack | null> {
  const trusted = opts.publicKey || pack.updateKey || null;
  if (!pack.updateUrl) return null;
  // Por http un atacante en la red podría servir otro manifiesto con sus sha1 y jars: solo https (o local para pruebas).
  const u = new URL(pack.updateUrl);
  if (u.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))
    throw new Error('La URL de actualización debe ser https://');
  const sep = pack.updateUrl.includes('?') ? '&' : '?';
  // t= evita que un CDN devuelva un manifest.json viejo.
  const r = await fetch(`${pack.updateUrl}${sep}t=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
  if (u.protocol === 'https:' && !r.url.startsWith('https:')) throw new Error('La URL de actualización redirige a una dirección no segura');
  if (!r.ok) throw new Error(`No se pudo comprobar actualizaciones (HTTP ${r.status})`);
  const m = ManifestSchema.parse(await r.json());
  if (compareVersions(m.packVersion, pack.packVersion) <= 0) return null;
  // La firma se comprueba antes de bajar nada: las huellas del manifiesto solo valen si las firmó el creador.
  if (trusted) {
    if (!m.signature) throw new UpdateSignatureError('UNSIGNED');
    if (!verifyManifest(m, pack.id, trusted)) throw new UpdateSignatureError('BAD_SIGNATURE');
  }
  onFound(m.packVersion);

  const staging = payloadDir + '.new'; const old = payloadDir + '.old';
  fs.rmSync(staging, { recursive: true, force: true });
  try {
    const local: Record<string, string> = {};
    for (const rel of walkFiles(payloadDir)) local[rel] = await sha1File(path.join(payloadDir, rel));
    const { reuse, download } = diffFiles(local, m.files);
    for (const f of reuse) { const to = safeJoin(staging, f.path); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(safeJoin(payloadDir, f.path), to); }
    let done = 0; const total = download.length + 1;
    for (const f of download) {
      const to = safeJoin(staging, f.path);
      // Archivo vacío: no hay blob publicado (ver buildUpdateFolder), se crea directamente.
      if (f.sha1 === EMPTY_SHA1) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, ''); }
      else await downloadFile(blobUrl(pack.updateUrl, f.sha1), to, f.sha1);
      onProgress(++done, total);
    }
    await downloadFile(blobUrl(pack.updateUrl, m.packJson.sha1), path.join(staging, 'pack.json'), m.packJson.sha1); onProgress(total, total);
    const next = parsePack(JSON.parse(fs.readFileSync(path.join(staging, 'pack.json'), 'utf8')));
    if (next.id !== pack.id) throw new Error('La actualización pertenece a otro pack');
    if (next.packVersion !== m.packVersion) throw new Error('El pack.json no coincide con el manifiesto');
    if (trusted && next.updateKey !== trusted) throw new UpdateSignatureError('KEY_CHANGED');
    fs.rmSync(old, { recursive: true, force: true });
    // 0.2.38: el antivirus revisa los archivos recién bajados y bloquea la carpeta unos instantes (EPERM al renombrar;
    // pasó en el CI de GitHub con Defender): se reintenta hasta ~3 s antes de rendirse.
    renameRetry(payloadDir, old, 10);
    // Si aun así falla el segundo rename: devolver la versión instalada a su sitio.
    try { renameRetry(staging, payloadDir, 10); } catch (e) { renameRetry(old, payloadDir, 10); throw e; }
    try { fs.rmSync(old, { recursive: true, force: true }); } catch { /* se limpia en la próxima actualización */ }
    return next;
  } catch (e) { fs.rmSync(staging, { recursive: true, force: true }); throw e; }
}
