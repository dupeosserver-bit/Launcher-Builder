// Reinstalación limpia (0.2.28): el creador la marca en una versión publicada (pack.cleanInstall). Al llegar a esa versión,
// la carpeta del juego se mueve a «<game>.antes-<versión>» (no se borra) y se instala desde cero; vuelven solo los mundos,
// las capturas, los schematics, la lista de servidores y los mapas. options.txt y configs salen otra vez del pack.
// Todo se MUEVE (rename, sin copiar): si un paso falla a la mitad, se deshace y la carpeta queda como estaba.
import fs from 'node:fs'; import path from 'node:path';

/** Lo del jugador que vuelve a la carpeta nueva. */
export const KEEP_ON_CLEAN = ['saves', 'screenshots', 'schematics', 'servers.dat', 'XaeroWorldMap', 'XaeroWaypoints', 'journeymap'] as const;
/** Minecraft, librerías y assets: no son configs ni mods; vuelven para no bajar cientos de MB otra vez. */
export const CACHE_ON_CLEAN = ['assets', 'libraries', 'versions'] as const;

export type CleanResult = { backup: string; kept: string[] };
type Rename = (from: string, to: string) => void;

/** Solo si el jugador ya tenía otra versión instalada (una instalación nueva ya es limpia). */
export const needsCleanInstall = (pack: { cleanInstall?: boolean; packVersion: string }, prevVersion?: string | null) =>
  !!pack.cleanInstall && !!prevVersion && prevVersion !== pack.packVersion;

export const cleanBackupDir = (gameDir: string, version: string) =>
  path.join(path.dirname(gameDir), `${path.basename(gameDir)}.antes-${version.replace(/[^\w.-]/g, '_')}`);

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Windows suelta tarde algunos archivos (antivirus, el juego recién cerrado): se reintenta con una espera corta. */
export function renameRetry(from: string, to: string, tries = 3, waitMs = 300) {
  for (let i = 1; ; i++) {
    try { fs.renameSync(from, to); return; } catch (e) { if (i >= tries) throw e; sleep(waitMs); }
  }
}

/** Mueve gameDir a un respaldo y deja en gameDir lo del jugador y la caché. Si algo falla, deshace todo y lanza el error
 *  (installPack sigue como actualización normal). Los respaldos viejos se borran solo al final, si todo salió bien. */
export function cleanReinstall(gameDir: string, version: string, rename: Rename = renameRetry): CleanResult {
  const parent = path.dirname(gameDir); const prefix = `${path.basename(gameDir)}.antes-`;
  const backup = cleanBackupDir(gameDir, version);
  const staging = `${backup}.parcial-${Date.now()}`;
  rename(gameDir, staging);                        // si falla aquí, no se tocó nada
  const moved: string[] = [];
  try {
    fs.mkdirSync(gameDir, { recursive: true });
    for (const d of [...KEEP_ON_CLEAN, ...CACHE_ON_CLEAN]) {
      if (!fs.existsSync(path.join(staging, d))) continue;
      rename(path.join(staging, d), path.join(gameDir, d)); moved.push(d);
    }
  } catch (e) {
    // Deshacer: lo movido vuelve al respaldo, se quita la carpeta nueva y el respaldo vuelve a ser gameDir.
    for (const d of moved.reverse()) renameRetry(path.join(gameDir, d), path.join(staging, d));
    fs.rmSync(gameDir, { recursive: true, force: true });
    renameRetry(staging, gameDir);
    throw e;
  }
  // Todo bien: ahora sí se borran los respaldos viejos y el nuevo toma su nombre final.
  for (const n of fs.readdirSync(parent)) {
    const p = path.join(parent, n);
    if (n.startsWith(prefix) && p !== staging) fs.rmSync(p, { recursive: true, force: true });
  }
  let final = backup;
  try { renameRetry(staging, backup); } catch { final = staging; }   // sigue siendo un respaldo, con otro nombre
  return { backup: final, kept: moved.filter(d => (KEEP_ON_CLEAN as readonly string[]).includes(d)) };
}
