// Detección de juegos instalados: SOLO LEE las bibliotecas de Steam, los manifiestos de Epic y la carpeta de Minecraft.
// Nunca cambia nada.
import fs from 'node:fs'; import path from 'node:path';
import { execFile } from 'node:child_process';

/** Carpetas de biblioteca listadas en steamapps/libraryfolders.vdf. */
export function parseLibraryFolders(vdf: string): string[] {
  return [...vdf.matchAll(/"path"\s+"([^"]+)"/g)].map(m => m[1].replace(/\\\\/g, '\\'));
}
/** Datos de un appmanifest_<id>.acf (formato VDF de Valve): AppID, nombre y carpeta dentro de steamapps/common. */
export function parseAcf(acf: string): { appid: number; name: string; installdir: string } | null {
  const v = (k: string) => new RegExp(`"${k}"\\s+"([^"]*)"`, 'i').exec(acf)?.[1];
  const appid = Number(v('appid')); const installdir = v('installdir');
  if (!Number.isInteger(appid) || appid <= 0 || !installdir) return null;
  return { appid, name: v('name') ?? '', installdir: installdir.replace(/\\\\/g, '\\') };
}
/** AppIDs instalados en una carpeta steamapps (archivos appmanifest_<id>.acf). */
export function installedAppIds(steamapps: string): number[] {
  try { return fs.readdirSync(steamapps).map(f => /^appmanifest_(\d+)\.acf$/.exec(f)?.[1]).filter(Boolean).map(Number); } catch { return []; }
}
/** Manifiesto de Epic Games (*.item, JSON). null si no es un juego instalado válido. */
export function parseEpicItem(text: string): { appName: string; name: string; dir: string } | null {
  let j: any; try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j.InstallLocation !== 'string' || !j.InstallLocation || typeof j.AppName !== 'string') return null;
  if (j.bIsIncompleteInstall === true) return null;
  return { appName: j.AppName, name: typeof j.DisplayName === 'string' ? j.DisplayName : j.AppName, dir: j.InstallLocation };
}
/** Ruta de Steam desde el registro de Windows (HKCU\Software\Valve\Steam → SteamPath), o la de siempre. */
function steamRoot(): Promise<string | null> {
  const fallback = ['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'].find(p => fs.existsSync(p)) ?? null;
  if (process.platform !== 'win32') return Promise.resolve(fallback);
  return new Promise(res => execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 4000 }, (err, out) => {
    const m = !err && /SteamPath\s+REG_SZ\s+(.+)/i.exec(String(out)); res(m ? path.normalize(m[1].trim()) : fallback);
  }));
}
export type SteamGame = { appid: number; name: string; dir: string };
export type EpicGame = { appName: string; name: string; dir: string };
export type Installed = { steam: SteamGame[]; epic: EpicGame[]; minecraft: boolean };

/** Juegos de Steam de todas las bibliotecas (los que tienen appmanifest). */
export function steamGames(root: string): SteamGame[] {
  const libs = new Set([root]); const out = new Map<number, SteamGame>();
  try { for (const p of parseLibraryFolders(fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8'))) libs.add(p); } catch { /* sin bibliotecas extra */ }
  for (const lib of libs) {
    const sa = path.join(lib, 'steamapps');
    for (const id of installedAppIds(sa)) {
      let a: ReturnType<typeof parseAcf> = null;
      try { a = parseAcf(fs.readFileSync(path.join(sa, `appmanifest_${id}.acf`), 'utf8')); } catch { /* manifiesto ilegible */ }
      if (a && !out.has(a.appid)) out.set(a.appid, { appid: a.appid, name: a.name, dir: path.join(sa, 'common', a.installdir) });
    }
  }
  return [...out.values()];
}
/** Juegos de Epic (C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item). */
export function epicGames(dir = path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')): EpicGame[] {
  let files: string[] = []; try { files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.item')); } catch { return []; }
  return files.flatMap(f => { try { const g = parseEpicItem(fs.readFileSync(path.join(dir, f), 'utf8')); return g ? [g] : []; } catch { return []; } });
}
export async function detectInstalled(appData = process.env.APPDATA ?? ''): Promise<Installed> {
  const root = await steamRoot();
  return { steam: root ? steamGames(root) : [], epic: epicGames(), minecraft: !!appData && fs.existsSync(path.join(appData, '.minecraft')) };
}
