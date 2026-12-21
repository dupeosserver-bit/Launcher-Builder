import fs from 'node:fs'; import path from 'node:path';
import { Version } from '@xmcl/core';
import { getVersionList, install, installForge, installNeoForged, installFabric, installLibraries } from '@xmcl/installer';
import { installJava, isJavaReady } from './java';
import type { Pack } from '../pack/schema';
import { planPackFiles, shouldCopyOverride, filesToRemove, type ManualFile } from './packFiles';
import { prefetchAssets } from './prefetchAssets';
import { neoforgeArtifact } from '../versions/recommend';
import { downloadFile } from '../download/download';
import { applyOptions, ensureOptionsVersion } from '../options/applyOptions';
import { cleanReinstall, needsCleanInstall, type CleanResult } from './cleanInstall';

export type Progress = { stage: 'java' | 'minecraft' | 'loader' | 'files' | 'options'; done: number; total: number; label?: string };
type Marker = { packVersion: string; files: string[]; versionId?: string; javaPath?: string };

// Con la concurrencia por defecto de xmcl, miles de assets abren demasiadas conexiones a la vez y dan
// UND_ERR_CONNECT_TIMEOUT en conexiones domésticas. (No pasar un Agent propio: xmcl necesita el suyo.)
const dl = { assetsDownloadConcurrency: 16, librariesDownloadConcurrency: 8 } as const;

// El CDN de Mojang corta algunas conexiones al descargar miles de assets. xmcl revalida lo ya
// descargado, así que reintentar el paso completo solo baja lo que falló.
export async function withRetries<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) { try { return await fn(); } catch (e) { last = e; } }
  throw last;
}

export async function installPack(pack: Pack, dirs: { gameDir: string; payloadDir: string; javaDir: string },
  onProgress: (p: Progress) => void): Promise<{ versionId: string; javaPath: string; manual: ManualFile[]; cleaned?: CleanResult }> {
  const { gameDir, payloadDir, javaDir } = dirs;
  fs.mkdirSync(gameDir, { recursive: true });
  const markerPath = path.join(gameDir, '.lp-installed.json');
  let prev: Marker | null = fs.existsSync(markerPath) ? JSON.parse(fs.readFileSync(markerPath, 'utf8')) : null;

  // Pack ya instalado en esta versión: jugar sin red y sin revalidar miles de archivos.
  if (prev?.packVersion === pack.packVersion && prev.versionId && prev.javaPath
    && fs.existsSync(path.join(gameDir, 'versions', prev.versionId, `${prev.versionId}.json`))
    && isJavaReady(path.dirname(path.dirname(prev.javaPath)))) {
    ensureOptionsVersion(gameDir, pack.minecraft);   // instalaciones de antes de 0.2.27: sin esto el juego ignora options.txt
    return { versionId: prev.versionId, javaPath: prev.javaPath, manual: planPackFiles(pack, gameDir, payloadDir).manual };
  }

  // Reinstalación limpia marcada por el creador: lo viejo va a «game.antes-<versión>» y se instala como la primera vez.
  // Si no se puede mover (algún archivo en uso), sigue como una actualización normal.
  let cleaned: CleanResult | undefined;
  if (needsCleanInstall(pack, prev?.packVersion)) {
    try { cleaned = cleanReinstall(gameDir, pack.packVersion); prev = null; } catch { fs.mkdirSync(gameDir, { recursive: true }); }
  }

  onProgress({ stage: 'minecraft', done: 0, total: 1, label: pack.minecraft });
  const meta = (await getVersionList()).versions.find(v => v.id === pack.minecraft);
  if (!meta) throw new Error(`Minecraft ${pack.minecraft} no existe`);
  await withRetries(() => prefetchAssets(meta.url, gameDir,
    (done, total) => onProgress({ stage: 'minecraft', done, total, label: 'assets' })));
  await withRetries(() => install(meta, gameDir, dl as any));
  const resolved = await Version.parse(gameDir, pack.minecraft);
  const component = resolved.javaVersion?.component ?? 'java-runtime-gamma';

  onProgress({ stage: 'java', done: 0, total: 1, label: component });
  const javaHome = path.join(javaDir, component);
  const javaPath = path.join(javaHome, 'bin', 'javaw.exe');
  if (!isJavaReady(javaHome)) {
    // No usamos installJavaRuntimeTask de xmcl 6.1.2: pasa throwOnError a undici 7, que lo rechaza.
    await withRetries(() => installJava(component, javaHome,
      (done, total) => onProgress({ stage: 'java', done, total, label: component })));
  }

  onProgress({ stage: 'loader', done: 0, total: 1, label: pack.loader.type });
  let versionId = pack.minecraft;
  const loader = pack.loader;
  if (loader.type === 'forge')
    versionId = await withRetries(() => installForge({ mcversion: pack.minecraft, version: loader.version }, gameDir, { ...dl, java: javaPath } as any));
  else if (loader.type === 'neoforge') {
    // 1.20.1 usa el artefacto net.neoforged:forge (1.20.1-47.1.x); 1.20.2+ net.neoforged:neoforge.
    const nf = neoforgeArtifact(pack.minecraft, loader.version);
    versionId = await withRetries(() => installNeoForged(nf.project, nf.version, gameDir, { ...dl, java: javaPath } as any));
  } else if (loader.type === 'fabric') {
    versionId = await withRetries(() => installFabric({ minecraftVersion: pack.minecraft, version: loader.version, minecraft: gameDir }));
    // installFabric solo escribe el JSON de la versión; sus librerías (loader, intermediary, asm…) se bajan aparte.
    await withRetries(async () => installLibraries(await Version.parse(gameDir, versionId), dl as any));
  }

  const plan = planPackFiles(pack, gameDir, payloadDir);
  const reason = prev ? 'update' : 'firstInstall';
  const wanted = [...plan.copy.map(c => c.to), ...plan.download.map(d => d.to), ...plan.overrides.map(o => o.to)];
  for (const old of filesToRemove(prev?.files ?? [], wanted, gameDir, pack.optionsPolicy)) fs.rmSync(old, { force: true });

  const total = plan.copy.length + plan.download.length + plan.overrides.length; let done = 0;
  for (const c of plan.copy) {
    fs.mkdirSync(path.dirname(c.to), { recursive: true }); fs.copyFileSync(c.from, c.to);
    onProgress({ stage: 'files', done: ++done, total, label: path.basename(c.to) });
  }
  for (const d of plan.download) {
    await downloadFile(d.url, d.to, d.sha1);
    onProgress({ stage: 'files', done: ++done, total, label: path.basename(d.to) });
  }

  for (const o of plan.overrides) {
    if (shouldCopyOverride(o, reason, pack.optionsPolicy, fs.existsSync(o.to))) {
      fs.mkdirSync(path.dirname(o.to), { recursive: true }); fs.copyFileSync(o.from, o.to);
    }
    onProgress({ stage: 'files', done: ++done, total, label: path.basename(o.to) });
  }

  onProgress({ stage: 'options', done: 0, total: 1 });
  // Después de los overrides: lo editado en el Builder (modConfigs) gana sobre la carpeta config/ importada.
  applyOptions(pack, gameDir, reason);
  fs.writeFileSync(markerPath, JSON.stringify({ packVersion: pack.packVersion, files: wanted, versionId, javaPath } satisfies Marker));
  return { versionId, javaPath, manual: plan.manual, ...(cleaned ? { cleaned } : {}) };
}
