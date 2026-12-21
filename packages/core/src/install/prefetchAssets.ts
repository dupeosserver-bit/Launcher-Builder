import fs from 'node:fs'; import path from 'node:path';
import { downloadFile } from '../download/download';

type AssetIndex = { objects: Record<string, { hash: string; size: number }> };
type Job = { url: string; to: string; sha1: string };

/** Ejecuta fn sobre todos los items con como máximo `limit` a la vez; lanza el primer error al terminar. */
export async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0; let firstErr: unknown = null;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      try { await fn(item); } catch (e) { firstErr ??= e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (firstErr) throw firstErr;
}

export function assetJobs(index: AssetIndex, gameDir: string): Job[] {
  const seen = new Set<string>(); const jobs: Job[] = [];
  for (const { hash } of Object.values(index.objects)) {
    if (seen.has(hash)) continue; seen.add(hash);
    const sub = `${hash.slice(0, 2)}/${hash}`;
    jobs.push({ url: `https://resources.download.minecraft.net/${sub}`,
      to: path.join(gameDir, 'assets', 'objects', hash.slice(0, 2), hash), sha1: hash });
  }
  return jobs;
}

/**
 * Descarga los assets de una versión con fetch nativo antes de que xmcl instale: su descargador
 * provoca miles de UND_ERR_CONNECT_TIMEOUT contra el CDN de Mojang. xmcl luego solo revalida.
 */
export async function prefetchAssets(versionJsonUrl: string, gameDir: string,
  onProgress: (done: number, total: number) => void): Promise<void> {
  const version = await (await fetch(versionJsonUrl)).json() as { assetIndex: { id: string; url: string; sha1: string } };
  const ai = version.assetIndex;
  const indexPath = path.join(gameDir, 'assets', 'indexes', `${ai.id}.json`);
  await downloadFile(ai.url, indexPath, ai.sha1);
  const jobs = assetJobs(JSON.parse(fs.readFileSync(indexPath, 'utf8')), gameDir);
  let done = 0;
  await runPool(jobs, 16, async j => { await downloadFile(j.url, j.to, j.sha1); onProgress(++done, jobs.length); });
}
