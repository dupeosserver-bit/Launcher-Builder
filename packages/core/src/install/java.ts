import fs from 'node:fs'; import path from 'node:path';
import { safeJoin } from '../fsutil/safePath';
import { downloadFile } from '../download/download';
import { runPool } from './prefetchAssets';

// Índice oficial de runtimes de Java de Mojang (el mismo que usa el launcher oficial).
const ALL_URL = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';

type RuntimeManifest = { files: Record<string, { type: 'file' | 'directory' | 'link'; downloads?: { raw: { url: string; sha1: string } } }> };

export function javaJobs(manifest: RuntimeManifest, javaHome: string) {
  const dirs: string[] = []; const files: { url: string; to: string; sha1: string }[] = [];
  for (const [rel, e] of Object.entries(manifest.files)) {
    let to: string;
    try { to = safeJoin(javaHome, rel); } catch { continue; }
    if (e.type === 'directory') dirs.push(to);
    else if (e.type === 'file' && e.downloads) files.push({ url: e.downloads.raw.url, to, sha1: e.downloads.raw.sha1 });
  }
  return { dirs, files };
}

const marker = (javaHome: string) => path.join(javaHome, '.lp-complete');
/** javaw.exe puede existir aunque la instalación fallara a medias; solo el marcador indica que terminó. */
export const isJavaReady = (javaHome: string) => fs.existsSync(marker(javaHome)) && fs.existsSync(path.join(javaHome, 'bin', 'javaw.exe'));
export const markJavaReady = (javaHome: string) => fs.writeFileSync(marker(javaHome), new Date().toISOString());

/** Instala el runtime de Java `component` (p. ej. java-runtime-delta) para windows-x64 en javaHome. */
export async function installJava(component: string, javaHome: string, onProgress: (done: number, total: number) => void): Promise<void> {
  const all = await (await fetch(ALL_URL)).json() as Record<string, Record<string, { manifest: { url: string } }[]>>;
  const target = all['windows-x64']?.[component]?.[0];
  if (!target) throw new Error(`No hay Java ${component} para Windows`);
  const manifest = await (await fetch(target.manifest.url)).json() as RuntimeManifest;
  const { dirs, files } = javaJobs(manifest, javaHome);
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });
  let done = 0;
  await runPool(files, 16, async f => { await downloadFile(f.url, f.to, f.sha1); onProgress(++done, files.length); });
  markJavaReady(javaHome);
}
