// 0.2.37 · Conexión con «Mexicanland Launcher» (fork de Prism). Contrato con el chat del launcher:
// setup\…\side-session-notes\…\CONTRATO-MEXICANLAND-LAUNCHER-BUILDER.md
// - El launcher escribe %APPDATA%\MexicanlandLauncher\mexicanland.json (sin cuentas ni claves).
// - Builder → launcher: exportar .mrpack y abrirlo con `mexicanlandlauncher.exe --import <archivo>`.
// - Launcher → Builder: `launcherbuilder://importar-instancia?ruta=…&nombre=…` (solo carpetas dentro de las suyas).
import fs from 'node:fs'; import path from 'node:path';
import { detectInstanceMeta, gameFolderOf, type InstanceMeta } from './importer';

export const LB_PROTOCOL = 'launcherbuilder';
export const EXE_NAME = 'mexicanlandlauncher.exe';
export type Bridge = { exe: string; version: string; dataDir: string; folders: string[] };
export type MxlInstance = { dir: string; name: string; minecraft?: string; loader?: InstanceMeta['loader']; mods: number };

/** Lee el archivo puente. null si no está, está dañado o no cumple el contrato (formato 1 y exe real de Mexicanland). */
export function readBridge(appData = process.env.APPDATA ?? ''): Bridge | null {
  if (!appData) return null;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(appData, 'MexicanlandLauncher', 'mexicanland.json'), 'utf8'));
    if (!j || j.formato !== 1 || typeof j.exe !== 'string') return null;
    const exe = path.resolve(j.exe);
    if (!path.isAbsolute(j.exe) || path.basename(exe).toLowerCase() !== EXE_NAME || !fs.statSync(exe).isFile()) return null;
    const folders = (Array.isArray(j.carpetasInstancias) ? j.carpetasInstancias : [])
      .filter((f: unknown): f is string => typeof f === 'string' && path.isAbsolute(f))
      .map((f: string) => path.resolve(f)).filter((f: string) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } }).slice(0, 10);
    return { exe, version: typeof j.version === 'string' ? j.version.slice(0, 40) : '', dataDir: typeof j.carpetaDatos === 'string' ? j.carpetaDatos : '', folders };
  } catch { return null; }
}

/** «name=…» de instance.cfg (formato INI de Prism/MultiMC). */
export function cfgName(text: string): string {
  const m = /^name=(.*)$/m.exec(text); return (m?.[1] ?? '').trim().slice(0, 80);
}

const countMods = (dir: string) => { try { return fs.readdirSync(path.join(gameFolderOf(dir), 'mods')).filter(f => /\.jar$/i.test(f)).length; } catch { return 0; } };

/** Instancias de las carpetas compartidas: cada subcarpeta con instance.cfg (como mucho 200). */
export function listInstances(b: Bridge): MxlInstance[] {
  const out: MxlInstance[] = [];
  for (const base of b.folders) {
    let subs: fs.Dirent[] = []; try { subs = fs.readdirSync(base, { withFileTypes: true }); } catch { continue; }
    for (const s of subs) {
      if (!s.isDirectory() || s.name.startsWith('.') || s.name.startsWith('_')) continue;
      const dir = path.join(base, s.name); let cfg = '';
      try { cfg = fs.readFileSync(path.join(dir, 'instance.cfg'), 'utf8'); } catch { continue; }
      const meta = detectInstanceMeta(dir);
      out.push({ dir, name: cfgName(cfg) || s.name, minecraft: meta.minecraft, loader: meta.loader, mods: countMods(dir) });
      if (out.length >= 200) return out;
    }
  }
  return out.sort((a, b2) => a.name.localeCompare(b2.name));
}

/** Enlace launcherbuilder://importar-instancia?ruta=…&nombre=… → datos crudos (sin validar la ruta todavía). */
export function parseLbUrl(url: string): { ruta: string; nombre: string } | null {
  if (typeof url !== 'string' || url.length > 4096) return null;
  let u: URL; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== `${LB_PROTOCOL}:`) return null;
  // «launcherbuilder://importar-instancia?…»: según el navegador/Windows la acción llega como host o como ruta.
  const action = (u.hostname || u.pathname.replace(/^\/+/, '')).replace(/\/+$/, '').toLowerCase();
  if (action !== 'importar-instancia') return null;
  const ruta = u.searchParams.get('ruta') ?? ''; if (!ruta) return null;
  return { ruta, nombre: (u.searchParams.get('nombre') ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) };
}
export const lbFromArgv = (argv: string[]) => argv.find(a => typeof a === 'string' && a.toLowerCase().startsWith(`${LB_PROTOCOL}://`)) ?? null;

/** La carpeta de una instancia, solo si está DENTRO de alguna carpeta de instancias del launcher (ruta real, sin «..»
 *  ni enlaces que salgan) y tiene instance.cfg. Devuelve la ruta real; si no, lanza un error. */
export function safeInstanceDir(ruta: string, folders: string[]): string {
  if (typeof ruta !== 'string' || !ruta || ruta.length > 1024 || /[\u0000]/.test(ruta)) throw new Error('mxl.badPath');
  if (!path.isAbsolute(ruta) || ruta.split(/[\\/]+/).includes('..')) throw new Error('mxl.badPath');
  let real: string; try { real = fs.realpathSync.native(path.resolve(ruta)); } catch { throw new Error('mxl.notFound'); }
  const inside = folders.some(f => {
    let base: string; try { base = fs.realpathSync.native(path.resolve(f)); } catch { return false; }
    const rel = path.relative(base, real);
    return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
  });
  if (!inside) throw new Error('mxl.outside');
  if (!fs.existsSync(path.join(real, 'instance.cfg')) || !fs.statSync(real).isDirectory()) throw new Error('mxl.notInstance');
  return real;
}

/** Datos de una instancia ya validada (para la pantalla de confirmar). */
export function instanceInfo(dir: string, fallbackName = ''): MxlInstance {
  let cfg = ''; try { cfg = fs.readFileSync(path.join(dir, 'instance.cfg'), 'utf8'); } catch { /* sin nombre */ }
  const meta = detectInstanceMeta(dir);
  return { dir, name: cfgName(cfg) || fallbackName || path.basename(dir), minecraft: meta.minecraft, loader: meta.loader, mods: countMods(dir) };
}
