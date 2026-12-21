// Mods de proyectos de otros juegos (ARK, 7 Days, Terraria, TCG…). Lo que se puede hacer sin tocar el juego:
// - bajar los archivos a la carpeta del proyecto (LauncherBuilder/game-mods/<proyecto>/files),
// - copiarlos SOLO dentro de la carpeta de mods del juego y apuntar cada cosa que se puso (para quitarla después),
// - abrir el juego con steam://run/<appid>.
// Nunca se toca el ejecutable, el DRM ni el anticheat; nunca se sobrescribe algo que no pusimos nosotros.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { fileFitsGame, type GameInfo, type ModSource } from '../shared/games';
import { allowedSharePath, dllBranch, isLoaderPack, isMelonPack, looseTarget, pkgFolder, zipPlan } from '../shared/sharePlan';
import { withModInfoV2 } from './shareExe';

export type GameModItem = { key: string; source: ModSource | 'file'; projectId: string; fileId: string; title: string; file: string; addedAt: string;
  /** Versión del archivo bajado (la que dio la página); se muestra y viaja en el .exe para compartir. */
  version?: string;
  /** Se agregó sola porque otro mod la necesita (dependencia): nombre de quién la pidió. */
  neededBy?: string };
/** gameDir: carpeta del juego elegida a mano (p. ej. un servidor dedicado); solo vale en este PC, nunca va en el pack. */
/** game: juego al que pertenecen estos mods (los de otro juego nunca se muestran ni se ponen aquí). */
/** installed.files = true: dir es la carpeta del juego y cada entrada es un ARCHIVO (BepInEx, Mods/); si no, carpetas de primer nivel. */
type Store = { items: GameModItem[]; installed: { dir: string; entries: Record<string, string[]>; files?: boolean } | null; gameDir?: string | null; game?: string };
export type InstallResult = { installed: number; skipped: string[]; legacy: string[]; loader: boolean; wrongBranch?: string[] };

const ID = /^[a-z0-9][a-z0-9-]{0,80}$/i;
/** Nombre de archivo seguro (sin carpetas ni caracteres que Windows no acepta). */
export const safeFileName = (n: string) => (path.basename(n).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 150)) || 'mod.zip';

/** Carpeta donde van los mods de un juego (null = este juego no deja instalarlos desde aquí). */
export function installDir(g: GameInfo, gameDir: string | null, documents: string): string | null {
  const i = g.install; if (!i || i.base === 'open' || g.anticheat) return null;
  if (i.base === 'documents') return path.join(documents, ...i.dir.split('/'));
  return gameDir ? path.join(gameDir, ...i.dir.split('/')) : null;
}

/** Ejecutables conocidos del cliente y del servidor dedicado de cada juego (para saber qué carpeta eligió el creador). */
export const GAME_EXES: Record<string, { client: string[]; server: string[] }> = {
  '7dtd': { client: ['7DaysToDie.exe'], server: ['7DaysToDieServer.exe', 'startdedicated.bat'] },
  valheim: { client: ['valheim.exe'], server: ['valheim_server.exe', 'start_headless_server.bat'] },
  hogwarts: { client: ['HogwartsLegacy.exe'], server: [] },
  tcg: { client: ['Card Shop Simulator.exe'], server: [] },
  repo: { client: ['REPO.exe'], server: [] },
};
export type DirCheck = { ok: true; kind: 'client' | 'server' | 'unknown' } | { ok: false; reason: 'missing' | 'system' | 'notGame' };
/**
 * ¿Sirve esta carpeta como carpeta del juego? Debe existir, no ser una carpeta del sistema (C:\, Windows, Archivos de
 * programa…) y parecer un juego: su ejecutable conocido, el del servidor dedicado, o al menos un .exe / carpeta *_Data.
 */
/**
 * Juego agregado a mano o detectado solo (sin reglas en el catálogo): ¿usa BepInEx o MelonLoader? Así no pasa lo de
 * Schedule I (se bajaban los mods y nunca se ponían). Primero se mira la carpeta del juego (si ya tiene el cargador) y
 * después qué cargador usan los .dll de los mods bajados. null = no se sabe (se queda como antes).
 */
export function inferLayout(gameDir: string | null, zips: string[]): 'bepinex' | 'melon' | null {
  if (gameDir) {
    if (fs.existsSync(path.join(gameDir, 'BepInEx', 'core'))) return 'bepinex';
    if (fs.existsSync(path.join(gameDir, 'MelonLoader'))) return 'melon';
  }
  let bep = 0, melon = 0;
  for (const f of zips.filter(z => /\.zip$/i.test(z)).slice(0, 40)) {
    let entries: AdmZip.IZipEntry[] = []; try { entries = new AdmZip(f).getEntries(); } catch { continue; }
    const names = entries.map(e => e.entryName);
    if (names.some(n => /(^|\/)bepinex\/(core|plugins)\//i.test(n))) { bep++; continue; }
    if (names.some(n => /(^|\/)melonloader\/[^/]+\/melonloader\.dll$/i.test(n))) { melon++; continue; }
    for (const e of entries.filter(x => /\.dll$/i.test(x.entryName) && x.header.size < 20 * 1024 * 1024).slice(0, 5)) {
      const t = e.getData().toString('latin1');
      if (t.includes('MelonLoader')) { melon++; break; }
      if (t.includes('BepInEx')) { bep++; break; }
    }
  }
  return melon > bep ? 'melon' : bep > melon ? 'bepinex' : null;
}
/** Versión de un juego de Unity: il2cpp (trae GameAssembly.dll) o mono (trae <juego>_Data/Managed/Assembly-CSharp.dll). */
export function gameBranch(dir: string): 'il2cpp' | 'mono' | null {
  try {
    if (fs.existsSync(path.join(dir, 'GameAssembly.dll'))) return 'il2cpp';
    const data = fs.readdirSync(dir).find(n => /_Data$/i.test(n));
    return data && fs.existsSync(path.join(dir, data, 'Managed', 'Assembly-CSharp.dll')) ? 'mono' : null;
  } catch { return null; }
}
export function checkGameDir(gameId: string, dir: string): DirCheck {
  let st: fs.Stats; try { st = fs.statSync(dir); } catch { return { ok: false, reason: 'missing' }; }
  if (!st.isDirectory()) return { ok: false, reason: 'missing' };
  const abs = path.resolve(dir); const parts = abs.split(/[\\/]+/).filter(Boolean);
  const sys = /^(windows|program files( \(x86\))?|programdata|users|steamapps|common|system32)$/i;
  if (parts.length <= 1 || sys.test(parts[parts.length - 1])) return { ok: false, reason: 'system' };
  let names: string[] = []; try { names = fs.readdirSync(abs); } catch { return { ok: false, reason: 'missing' }; }
  const has = (list: string[]) => list.some(f => names.some(n => n.toLowerCase() === f.toLowerCase()));
  const exes = GAME_EXES[gameId];
  if (exes && has(exes.server)) return { ok: true, kind: 'server' };
  if (exes && has(exes.client)) return { ok: true, kind: 'client' };
  if (names.some(n => /\.exe$/i.test(n) || /_Data$/i.test(n))) return { ok: true, kind: 'unknown' };
  return { ok: false, reason: 'notGame' };
}

/** Ruta relativa segura dentro de un zip (sin «..», sin absolutas). null = se ignora. */
export function cleanEntry(name: string): string | null {
  const parts = name.replace(/\\/g, '/').split('/').filter(p => p && p !== '.');
  if (!parts.length || parts.some(p => p === '..' || /^[a-z]:$/i.test(p) || /[<>:"|?*]/.test(p))) return null;
  return parts.join('/');
}
/**
 * Cómo extraer un zip: si todo cuelga de una sola carpeta se extrae tal cual; si no (y el juego quiere una carpeta por mod)
 * se mete dentro de una carpeta con el nombre del mod. Devuelve el prefijo ('' = ninguno).
 */
export function zipPrefix(entries: string[], modName: string, perMod: boolean): string {
  // Solo cuentan los archivos (las entradas de carpeta «X/» no dicen nada).
  const files = entries.filter(e => !/[\\/]$/.test(e)).map(cleanEntry).filter((x): x is string => !!x);
  const tops = new Set(files.map(e => e.split('/')[0]));
  const oneFolder = tops.size === 1 && files.every(e => e.includes('/'));
  return perMod && !oneFolder ? safeFileName(modName).replace(/\.[^.]+$/, '') : '';
}

/** Descarga https a un archivo (con .part y tiempo máximo). */
/** sha1: huella que da la página (CurseForge); si no coincide, el archivo no se guarda. */
export async function downloadTo(url: string, dest: string, f: typeof fetch = fetch, sha1?: string): Promise<void> {
  if (!/^https:\/\//.test(url)) throw new Error('Solo se descargan enlaces https.');
  const r = await f(url, { signal: AbortSignal.timeout(10 * 60_000), headers: { 'User-Agent': 'LauncherBuilder' } });
  if (url.startsWith('https:') && r.url && !r.url.startsWith('https:')) throw new Error('Redirección insegura.');
  if (!r.ok || !r.body) throw new Error(`La descarga respondió ${r.status}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = dest + '.part';
  const data = Buffer.from(await r.arrayBuffer());
  if (sha1 && crypto.createHash('sha1').update(data).digest('hex') !== sha1.toLowerCase()) throw new Error('El archivo bajado no coincide con su huella (sha1): se descartó.');
  try { fs.writeFileSync(part, data); fs.renameSync(part, dest); } finally { fs.rmSync(part, { force: true }); }
}

export class GameMods {
  constructor(private root: string) {}
  dir(id: string) { if (!ID.test(id)) throw new Error('Proyecto no válido.'); return path.join(this.root, 'game-mods', id); }
  filesDir(id: string) { return path.join(this.dir(id), 'files'); }
  private read(id: string): Store {
    try { const j = JSON.parse(fs.readFileSync(path.join(this.dir(id), 'mods.json'), 'utf8')); return { items: j.items ?? [], installed: j.installed ?? null, gameDir: j.gameDir ?? null, ...(j.game ? { game: String(j.game) } : {}) }; }
    catch { return { items: [], installed: null, gameDir: null }; }
  }
  private write(id: string, s: Store) { fs.mkdirSync(this.dir(id), { recursive: true }); fs.writeFileSync(path.join(this.dir(id), 'mods.json'), JSON.stringify(s, null, 2)); }
  /** Con game: solo lo que es de ese juego (restos de otro juego o archivos que no le sirven no se muestran). */
  state(id: string, game?: string) {
    const s = this.read(id);
    if (game && s.game && s.game !== game) return { items: [] as GameModItem[], installedIn: null, installed: [] as string[] };
    return { items: game ? s.items.filter(i => fileFitsGame(game, i.file)) : s.items, installedIn: s.installed?.dir ?? null,
      installed: Object.keys(s.installed?.entries ?? {}) };
  }
  /** Carpeta del juego elegida a mano (null = la que encuentra Steam). */
  gameDir(id: string): string | null { return this.read(id).gameDir ?? null; }
  /** Cambiar de carpeta quita antes lo que se puso en la otra (así nunca quedan mods huérfanos). */
  setGameDir(id: string, dir: string | null) {
    const s = this.read(id); if ((s.gameDir ?? null) === dir) return;
    this.uninstallStore(s); s.gameDir = dir; this.write(id, s);
  }
  /** Agrega un archivo ya bajado (se mueve a files/). Si ya estaba ese mismo archivo, se reemplaza. */
  add(id: string, item: Omit<GameModItem, 'file' | 'addedAt'>, src: string, fileName: string, game?: string): GameModItem {
    const s = this.read(id); const file = safeFileName(fileName);
    // Un .mcaddon nunca entra en un proyecto de ARK (ni mods de un juego en la carpeta de otro).
    if (game && (!fileFitsGame(game, file) || (s.game && s.game !== game))) {
      if (/\.part$/.test(src) && path.resolve(src).startsWith(path.resolve(this.root, 'game-mods') + path.sep)) fs.rmSync(src, { force: true });
      throw new Error('juegos.wrongGameFile');
    }
    if (game) s.game = game;
    fs.mkdirSync(this.filesDir(id), { recursive: true });
    const dest = path.join(this.filesDir(id), file);
    if (path.resolve(src) !== path.resolve(dest)) { fs.copyFileSync(src, dest); fs.rmSync(src, { force: true }); }
    const it: GameModItem = { ...item, file, addedAt: new Date().toISOString() };
    s.items = [...s.items.filter(x => x.key !== it.key && x.file !== file), it]; this.write(id, s); return it;
  }
  /** Pasa lo bajado en Explorar sin proyecto (carpeta «explore-<juego>») al proyecto que el creador eligió (a mano, nunca solo).
   *  Solo entre el mismo juego. Se mueve: no queda dos veces. */
  adopt(from: string, to: string, game: string): number {
    const src = this.read(from); if (!src.items.length || (src.game && src.game !== game)) return 0;
    const dst = this.read(to); if (dst.game && dst.game !== game) return 0;
    let n = 0;
    for (const it of src.items) {
      const file = path.join(this.filesDir(from), it.file); if (!fs.existsSync(file) || !fileFitsGame(game, it.file)) continue;
      this.add(to, { key: it.key, source: it.source, projectId: it.projectId, fileId: it.fileId, title: it.title }, file, it.file, game); n++;
    }
    fs.rmSync(this.dir(from), { recursive: true, force: true });
    return n;
  }
  /** Quita un mod de la lista (y del juego, si estaba puesto). */
  remove(id: string, key: string) {
    const s = this.read(id); const it = s.items.find(x => x.key === key); if (!it) return this.state(id);
    if (s.installed) { for (const rel of s.installed.entries[key] ?? []) { this.rmInside(s.installed.dir, rel); if (s.installed.files) this.pruneUp(s.installed.dir, rel); } delete s.installed.entries[key]; }
    fs.rmSync(path.join(this.filesDir(id), it.file), { force: true });
    s.items = s.items.filter(x => x.key !== key); this.write(id, s); return this.state(id);
  }
  private rmInside(dir: string, rel: string) {
    const p = path.resolve(dir, rel); if (!p.startsWith(path.resolve(dir) + path.sep)) return;
    fs.rmSync(p, { recursive: true, force: true });
  }
  /**
   * Pone los mods en la carpeta del juego. Cada archivo o carpeta de primer nivel que se crea queda apuntado.
   * Lo que ya existía y no es nuestro no se toca (sale en «skipped»).
   */
  install(id: string, g: GameInfo, target: string, gameDir?: string | null): InstallResult {
    if ((g.share?.layout ?? g.layout) && gameDir) return this.installLayout(id, g, gameDir);
    const s = this.read(id);
    if (s.game && s.game !== g.id) throw new Error('juegos.wrongGameFile');
    if (s.installed && path.resolve(s.installed.dir) !== path.resolve(target)) this.uninstallStore(s);
    const st = s.installed ?? { dir: target, entries: {} }; s.installed = st;
    const ours = new Set(Object.values(st.entries).flat());
    fs.mkdirSync(target, { recursive: true });
    const unzip = g.install && g.install.base !== 'open' && g.install.unzip; const perMod = !!(g.install && 'perMod' in g.install && g.install.perMod);
    let installed = 0; const skipped: string[] = [];
    for (const it of s.items) {
      if (st.entries[it.key]) continue;
      if (!fileFitsGame(g.id, it.file)) { skipped.push(it.file); continue; }   // p. ej. un .mcaddon que quedó de otro juego
      const src = path.join(this.filesDir(id), it.file); if (!fs.existsSync(src)) { skipped.push(it.file); continue; }
      const made: string[] = [];
      if (unzip && /\.zip$/i.test(it.file)) {
        const zip = new AdmZip(src); const entries = zip.getEntries();
        const prefix = zipPrefix(entries.map(e => e.entryName), it.title || it.file, perMod);
        const plan = entries.filter(e => !e.isDirectory).map(e => ({ e, rel: cleanEntry(e.entryName) })).filter(x => x.rel) as { e: AdmZip.IZipEntry; rel: string }[];
        const tops = new Set(plan.map(x => (prefix ? prefix : x.rel.split('/')[0])));
        if ([...tops].some(t => fs.existsSync(path.join(target, t)) && !ours.has(t))) { skipped.push(it.file); continue; }
        for (const { e, rel } of plan) {
          const out = path.resolve(target, prefix ? `${prefix}/${rel}` : rel);
          if (!out.startsWith(path.resolve(target) + path.sep)) continue;
          fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, e.getData());
        }
        made.push(...tops);
      } else {
        if (fs.existsSync(path.join(target, it.file)) && !ours.has(it.file)) { skipped.push(it.file); continue; }
        fs.copyFileSync(src, path.join(target, it.file)); made.push(it.file);
      }
      st.entries[it.key] = made; made.forEach(m => ours.add(m)); installed++;
    }
    this.write(id, s); return { installed, skipped, legacy: [], loader: false };
  }
  /**
   * BepInEx (TCG, Valheim, R.E.P.O.) y Mods/ (7 Days to Die): con las MISMAS reglas que el .exe para compartir.
   * - BepInEx en sí (de Thunderstore o de Nexus) va a la raíz del juego: winhttp.dll + doorstop_config.ini junto al .exe
   *   y BepInEx/core/. Antes quedaba dentro de BepInEx/plugins/<mod>/ y el juego nunca lo cargaba.
   * - Los mods van a BepInEx/plugins/<paquete>/ y sus configs a BepInEx/config/.
   * - 7 Days: cada carpeta con ModInfo.xml va a Mods/<carpeta>/ (sin anidar dos veces) y un ModInfo.xml viejo pasa a V2.
   * Se apunta cada archivo puesto. Un archivo que ya estaba y no es nuestro no se pisa: si es una config se deja la del
   * jugador; si es otra cosa, ese mod no se pone (sale en «skipped»).
   */
  private installLayout(id: string, g: GameInfo, gameDir: string): InstallResult {
    const layout = (g.share?.layout ?? g.layout)!; const s = this.read(id);
    if (s.game && s.game !== g.id) throw new Error('juegos.wrongGameFile');
    const root = path.resolve(gameDir);
    if (s.installed && (path.resolve(s.installed.dir) !== root || !s.installed.files)) this.uninstallStore(s);   // también lo del modo viejo
    const st = s.installed ?? { dir: root, entries: {}, files: true }; s.installed = st;
    const ours = new Set(Object.values(st.entries).flat().map(r => r.toLowerCase()));
    const res: InstallResult = { installed: 0, skipped: [], legacy: [], loader: false, wrongBranch: [] };
    // MelonLoader: los mods de IL2CPP (la versión normal) no cargan en la rama Mono («alternate») ni al revés.
    const branch = layout === 'melon' ? gameBranch(root) : null;
    // Primero el cargador: así sus archivos ganan y los mods no lo pisan.
    const items = [...s.items].sort((a, b) => Number(this.isLoader(id, b, layout)) - Number(this.isLoader(id, a, layout)));
    for (const it of items) {
      if (st.entries[it.key]) { if (this.isLoader(id, it, layout)) res.loader = true; continue; }
      if (!fileFitsGame(g.id, it.file)) { res.skipped.push(it.file); continue; }
      const src = path.join(this.filesDir(id), it.file); if (!fs.existsSync(src)) { res.skipped.push(it.file); continue; }
      let plan: { rel: string; data: () => Buffer }[] = []; let loader = false;
      if (/\.zip$/i.test(it.file)) {
        let zip: AdmZip; try { zip = new AdmZip(src); } catch { res.skipped.push(it.file); continue; }
        const p = zipPlan(layout, zip.getEntries().filter(e => !e.isDirectory), it.source === 'file' ? it.title || it.file : it.projectId);
        loader = p.some(x => x.loader);
        plan = p.map(x => ({ rel: x.rel, data: () => x.e.getData() }));
      } else {
        const rel = looseTarget(layout, it.file, pkgFolder(it.title || it.file)); if (rel) plan = [{ rel, data: () => fs.readFileSync(src) }];
      }
      plan = plan.filter(x => allowedSharePath(layout, x.rel));
      if (branch && !loader) {
        const dlls = plan.filter(x => /\.dll$/i.test(x.rel)).map(x => ({ x, b: dllBranch(x.data().toString('latin1')) }));
        const bad = dlls.filter(d => d.b && d.b !== branch);
        if (bad.length && bad.length === dlls.length) { res.wrongBranch!.push(it.title || it.file); continue; }
        plan = plan.filter(x => !bad.some(d => d.x === x));             // zip con las dos versiones: solo la que sirve
      }
      if (!plan.length) { res.skipped.push(it.file); continue; }
      const isConfig = (rel: string) => /^(bepinex\/config|userdata)\//i.test(rel);
      const taken = (rel: string) => fs.existsSync(path.join(root, ...rel.split('/'))) && !ours.has(rel.toLowerCase());
      if (plan.some(x => !isConfig(x.rel) && taken(x.rel))) { res.skipped.push(it.file); continue; }
      const made: string[] = [];
      for (const x of plan) {
        if (taken(x.rel)) continue;                                   // config del jugador: se queda la suya
        const out = path.resolve(root, ...x.rel.split('/')); if (!out.startsWith(root + path.sep)) continue;
        let data = x.data();
        if (layout === 'mods' && /(^|\/)modinfo\.xml$/i.test(x.rel)) { const v2 = withModInfoV2(x.rel, data); if (v2 !== data) { data = v2; res.legacy.push(it.title || it.file); } }
        fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, data); made.push(x.rel);
      }
      st.entries[it.key] = made; made.forEach(m => ours.add(m.toLowerCase())); res.installed++; if (loader) res.loader = true;
    }
    this.write(id, s); return res;
  }
  /** ¿El proyecto ya trae BepInEx (de Thunderstore o de Nexus)? */
  hasLoader(id: string, layout: 'bepinex' | 'melon' = 'bepinex'): boolean { return this.read(id).items.some(it => this.isLoader(id, it, layout)); }
  /** Un juego del catálogo que antes salía como «detectado» (auto-…) cambia de id: sus mods siguen siendo del proyecto. */
  renameGame(id: string, from: string, to: string) { const s = this.read(id); if (s.game === from) { s.game = to; this.write(id, s); } }
  private isLoader(id: string, it: GameModItem, layout: string): boolean {
    if (layout !== 'bepinex' && layout !== 'melon') return false;
    if (layout === 'bepinex' ? isLoaderPack(it.projectId) : isMelonPack(it.projectId)) return true;
    if (!/\.zip$/i.test(it.file)) return false;
    try { return zipPlan(layout as 'bepinex' | 'melon', new AdmZip(path.join(this.filesDir(id), it.file)).getEntries().filter(e => !e.isDirectory), it.projectId).some(x => x.loader); } catch { return false; }
  }
  private uninstallStore(s: Store) {
    if (!s.installed) return;
    const dir = s.installed.dir;
    for (const rels of Object.values(s.installed.entries)) for (const rel of rels) { this.rmInside(dir, rel); if (s.installed.files) this.pruneUp(dir, rel); }
    s.installed = null;
  }
  /** Borra las carpetas que quedaron vacías al quitar un archivo (sin salir de la carpeta del juego). */
  private pruneUp(dir: string, rel: string) {
    const root = path.resolve(dir); let d = path.dirname(path.resolve(root, rel));
    while (d.startsWith(root + path.sep)) { try { if (fs.readdirSync(d).length) break; fs.rmdirSync(d); } catch { break; } d = path.dirname(d); }
  }
  /** Quita del juego todo lo que pusimos (y nada más). */
  uninstall(id: string) { const s = this.read(id); this.uninstallStore(s); this.write(id, s); return this.state(id); }
}
