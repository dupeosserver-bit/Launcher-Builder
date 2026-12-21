// «Actualizar desde modpack…»: mete una versión nueva de un modpack (.mrpack o CurseForge .zip) en un proyecto que ya
// existe, sin tocar lo que el creador configuró en el Builder (nombre, marca, estilo, menú, RAM, Java, controles, URL…).
// Sin Electron (testeable). Pasos: plan (importa el modpack aparte y compara) → el creador confirma → apply (o cancel).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { safeJoin } from '@lp/core/src/fsutil/safePath';
import { compareVersions } from '@lp/core/src/update/manifest';
import type { PackFile } from '@lp/core/src/pack/schema';
import { InstanceStore } from './instances';
import { importModpack, type ImportDeps } from './importer';
import { KIND_FIELD, type Draft, type FileKind } from '../shared/draft';

const KINDS = Object.keys(KIND_FIELD) as FileKind[];
const all = (d: Draft): PackFile[] => KINDS.flatMap(k => d[KIND_FIELD[k]]);
const base = (file: string) => file.split('/').pop() ?? file;

/** Mismo mod en las dos versiones: por proyecto de Modrinth/CurseForge; si va dentro del pack, por el nombre sin la versión. */
export function contentKey(f: PackFile): string {
  const kind = f.file.split('/')[0];
  if (f.source !== 'embedded') return `${kind}:${f.source}:${f.projectId}`;
  const parts = base(f.file).replace(/\.(jar|zip)$/i, '').toLowerCase().split(/[-_+ ]+/);
  const i = parts.findIndex(p => /^(v|mc)?\d/.test(p));
  return `${kind}:file:${(i > 0 ? parts.slice(0, i) : parts).join('-')}`;
}

export type UpdateSummary = {
  from: { packVersion: string; minecraft: string; loader: string }; to: { packVersion: string; minecraft: string; loader: string };
  added: string[]; removed: string[]; updated: { from: string; to: string }[]; unchanged: number;
  configs: { added: string[]; changed: string[]; onlyMine: string[] };
  /** Opciones de «Configuración del juego» que el options.txt del modpack cambiaría (si el creador lo pide). */
  options: string[];
};

const loaderText = (d: Draft) => d.loader.type === 'vanilla' ? 'vanilla' : `${d.loader.type} ${d.loader.version}`;
const newPackVersion = (cur: Draft, inc: Draft) => compareVersions(inc.packVersion, cur.packVersion) > 0 ? inc.packVersion : cur.packVersion;

/** Opciones del modpack (options.txt) que son distintas de las del proyecto. */
function optionChanges(cur: Draft, inc: Draft): string[] {
  const { keybinds: kb, ...rest } = inc.options; const out: string[] = [];
  for (const [k, v] of Object.entries(rest)) if (String(cur.options[k] ?? '') !== String(v)) out.push(k);
  for (const [k, v] of Object.entries(kb ?? {})) if ((cur.options.keybinds ?? {})[k] !== v) out.push(k);
  return out.sort();
}

export function summarizeUpdate(cur: Draft, inc: Draft): UpdateSummary {
  const before = all(cur); const now = all(inc);
  const used = new Set<PackFile>(); const added: string[] = []; const updated: { from: string; to: string }[] = []; let unchanged = 0;
  for (const f of now) {
    const old = before.find(c => !used.has(c) && c.file === f.file) ?? before.find(c => !used.has(c) && contentKey(c) === contentKey(f));
    if (!old) { added.push(base(f.file)); continue; }
    used.add(old);
    if (old.file === f.file && old.sha1 === f.sha1) unchanged++; else updated.push({ from: base(old.file), to: base(f.file) });
  }
  const removed = before.filter(c => !used.has(c)).map(c => base(c.file));
  const mine = new Map(cur.overrides.map(o => [o.path, o.sha1])); const theirs = new Set(inc.overrides.map(o => o.path));
  return {
    from: { packVersion: cur.packVersion, minecraft: cur.minecraft, loader: loaderText(cur) },
    to: { packVersion: newPackVersion(cur, inc), minecraft: inc.minecraft, loader: loaderText(inc) },
    added: added.sort(), removed: removed.sort(), updated, unchanged,
    configs: { added: inc.overrides.filter(o => !mine.has(o.path)).map(o => o.path),
      changed: inc.overrides.filter(o => mine.has(o.path) && mine.get(o.path) !== o.sha1).map(o => o.path),
      onlyMine: cur.overrides.filter(o => !theirs.has(o.path)).map(o => o.path) },
    options: optionChanges(cur, inc),
  };
}

export type UpdateOptions = {
  /** Usar el options.txt del modpack: sus valores pisan los de «Configuración del juego». Sin marcar no se toca nada. */
  useModpackOptions?: boolean;
  /** Quitar las configs del proyecto que el modpack nuevo ya no trae. Sin marcar se conservan (pueden ser tuyas). */
  dropOldConfigs?: boolean;
};

/** Pack nuevo = el proyecto de siempre con el contenido del modpack: solo cambian mods, resource packs, shaders,
 *  configs (overrides), versión de Minecraft y loader, y la versión del pack si el modpack trae una mayor. */
export function mergeModpackDraft(cur: Draft, inc: Draft, opts: UpdateOptions = {}): Draft {
  // Un archivo idéntico conserva su entrada de antes (enlaces a la otra página, de quién es dependencia…).
  const keep = (list: PackFile[]) => list.map(f => all(cur).find(c => c.file === f.file && c.sha1 === f.sha1) ?? f);
  const theirs = new Set(inc.overrides.map(o => o.path));
  const overrides = [...(opts.dropOldConfigs ? [] : cur.overrides.filter(o => !theirs.has(o.path))), ...inc.overrides]
    .sort((a, b) => a.path.localeCompare(b.path));
  const { keybinds: kb, ...rest } = inc.options;
  const options = opts.useModpackOptions ? { ...cur.options, ...rest, keybinds: { ...cur.options.keybinds, ...kb } } : cur.options;
  return { ...cur, minecraft: inc.minecraft, loader: inc.loader, packVersion: newPackVersion(cur, inc),
    mods: keep(inc.mods), resourcePacks: keep(inc.resourcePacks), shaderPacks: keep(inc.shaderPacks), overrides, options };
}

// ───────── En disco ─────────
const SCRATCH = 'lp-update-';
/** Carpeta temporal del plan: solo las que creó planModpackUpdate (la ventana no puede pedir otra ruta). */
export function scratchDir(token: string): string {
  if (!/^lp-update-[A-Za-z0-9]{6,}$/.test(token)) throw new Error('Actualización no válida: vuelve a elegir el modpack.');
  const dir = path.join(os.tmpdir(), token);
  if (!fs.existsSync(dir)) throw new Error('La actualización preparada ya no está: vuelve a elegir el modpack.');
  return dir;
}
const scratchStore = (dir: string) => {
  const s = new InstanceStore(dir); const sid = fs.readdirSync(path.join(dir, 'drafts')).find(n => !n.startsWith('.'));
  if (!sid) throw new Error('La actualización preparada está vacía: vuelve a elegir el modpack.');
  return { s, sid };
};

/** Planes que se quedaron sin aplicar ni cancelar (se cerró el Builder con la ventanita abierta, se colgó…): pueden pesar
 *  cientos de MB en %TEMP%. Se borran los de más de unas horas cada vez que se prepara uno nuevo. */
const SCRATCH_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export function sweepOldScratch(now = Date.now()): void {
  let names: string[] = []; try { names = fs.readdirSync(os.tmpdir()); } catch { return; }
  for (const n of names) {
    if (!/^lp-update-[A-Za-z0-9]{6,}$/.test(n)) continue;
    const p = path.join(os.tmpdir(), n);
    try { if (now - fs.statSync(p).mtimeMs > SCRATCH_MAX_AGE_MS) fs.rmSync(p, { recursive: true, force: true }); } catch { /* en uso: la próxima vez */ }
  }
}

/** Importa el modpack en una carpeta temporal (nunca dentro de los proyectos) y lo compara con el proyecto. */
export async function planModpackUpdate(store: InstanceStore, id: string, file: string, deps: ImportDeps,
  report: (label: string, done: number, total: number) => void = () => {}): Promise<{ token: string; summary: UpdateSummary; warnings: string[] }> {
  const cur = store.load(id).draft;
  sweepOldScratch();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), SCRATCH));
  try {
    const s = new InstanceStore(dir); const r = await importModpack(s, file, deps, report);
    return { token: path.basename(dir), summary: summarizeUpdate(cur, s.load(r.id).draft), warnings: r.warnings };
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
}

export function cancelModpackUpdate(token: string): void {
  try { fs.rmSync(scratchDir(token), { recursive: true, force: true }); } catch { /* ya no estaba */ }
}

/** Respaldos antes de actualizar: <datos>/respaldos/modpack/<id>/<fecha>/ (pack + builder.json). Se guardan los 3 últimos. */
const backupsOf = (root: string, id: string) => path.join(root, 'respaldos', 'modpack', id);
const BACKUPS_KEPT = 3;

async function backup(root: string, store: InstanceStore, id: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = safeJoin(backupsOf(root, id), stamp);
  await fs.promises.cp(path.dirname(store.packDir(id)), dir, { recursive: true });
  const old = fs.readdirSync(backupsOf(root, id)).filter(n => !n.startsWith('.')).sort().reverse().slice(BACKUPS_KEPT);
  for (const o of old) await fs.promises.rm(path.join(backupsOf(root, id), o), { recursive: true, force: true }).catch(() => {});
  return stamp;
}

const copy = (src: string, dst: string) => { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); };

/** Aplica el plan: respaldo → contenido nuevo → pack.json mezclado. Devuelve el borrador y el nombre del respaldo (Deshacer). */
export async function applyModpackUpdate(root: string, store: InstanceStore, id: string, token: string, opts: UpdateOptions = {}): Promise<{ draft: Draft; backup: string }> {
  const dir = scratchDir(token);
  try {
    const { s, sid } = scratchStore(dir);
    const cur = store.load(id).draft; const inc = s.load(sid).draft;
    const stamp = await backup(root, store, id);
    try {
      const merged = mergeModpackDraft(cur, inc, opts);
      const pack = store.packDir(id); const from = s.packDir(sid);
      // Archivos dentro del pack (jar/zip «embebidos») que ya no se usan, fuera; los del modpack nuevo, dentro.
      const stays = new Set(all(merged).filter(f => f.source === 'embedded').map(f => f.file));
      for (const f of all(cur)) if (f.source === 'embedded' && !stays.has(f.file)) fs.rmSync(safeJoin(pack, f.file), { force: true });
      for (const f of all(inc)) if (f.source === 'embedded') copy(safeJoin(from, f.file), safeJoin(pack, f.file));
      // Configs: las del modpack pisan a las de antes; las que solo tenía el proyecto se quedan salvo que se pida quitarlas.
      const theirs = new Set(inc.overrides.map(o => o.path));
      if (opts.dropOldConfigs) for (const o of cur.overrides) if (!theirs.has(o.path)) fs.rmSync(safeJoin(pack, `overrides/${o.path}`), { force: true });
      for (const o of inc.overrides) copy(safeJoin(from, `overrides/${o.path}`), safeJoin(pack, `overrides/${o.path}`));
      store.save(id, merged); store.setMeta(id, { dirty: true });
      return { draft: merged, backup: stamp };
    } catch (e) {
      // Falló a medias (disco lleno, archivo en uso…): el proyecto vuelve solo a como estaba, sin tener que pulsar Deshacer.
      const why = e instanceof Error ? e.message : String(e);
      try { await restorePack(root, store, id, stamp); }
      catch { throw new Error(`${why}\nNo se pudo dejar el proyecto como estaba: hay una copia en ${safeJoin(backupsOf(root, id), stamp)}.`); }
      throw new Error(`${why}\nNo se cambió nada: el proyecto sigue como antes.`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Cambia una carpeta de sitio; Windows a veces la tiene ocupada un instante (antivirus, indexador). */
async function renameRetry(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await fs.promises.rename(from, to); }
    catch (e) { if (i >= 9) throw e; await new Promise(r => setTimeout(r, 100)); }
  }
}

/** Pone el pack del respaldo en el proyecto. Primero copia el respaldo aparte y luego cambia las carpetas de sitio:
 *  si algo falla, el proyecto se queda como estaba (nunca a medio borrar). */
async function restorePack(root: string, store: InstanceStore, id: string, stamp: string): Promise<void> {
  const pack = store.packDir(id);   // valida el id (y que el proyecto esté abierto) antes de armar rutas con él
  const dir = safeJoin(backupsOf(root, id), stamp);
  if (!fs.existsSync(path.join(dir, 'pack', 'pack.json'))) throw new Error('Ese respaldo ya no existe.');
  // Junto a los respaldos (mismo disco que el proyecto, y fuera de la copia de trabajo que «Guardar» copia entera).
  const n = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const fresh = path.join(backupsOf(root, id), `.restore-${n}`); const old = path.join(backupsOf(root, id), `.old-${n}`);
  try {
    await fs.promises.cp(path.join(dir, 'pack'), fresh, { recursive: true });
    await renameRetry(pack, old);
    try { await renameRetry(fresh, pack); }
    catch (e) { await renameRetry(old, pack); throw e; }
  } finally {
    for (const p of [fresh, old]) await fs.promises.rm(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
  }
}

/** Deshacer: el proyecto vuelve a estar como antes de actualizar (queda como cambio sin guardar). */
export async function undoModpackUpdate(root: string, store: InstanceStore, id: string, stamp: string): Promise<{ draft: Draft }> {
  if (!/^[\w-]+$/.test(stamp)) throw new Error('Respaldo no válido.');
  await restorePack(root, store, id, stamp);
  const draft = store.load(id).draft; store.save(id, draft); store.setMeta(id, { dirty: true });
  return { draft };
}
