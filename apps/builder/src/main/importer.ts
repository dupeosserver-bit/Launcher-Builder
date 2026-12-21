// Importa un modpack de CurseForge (.zip) o Modrinth (.mrpack) como instancia nueva. Sin Electron (testeable).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { extractPayload } from '@lp/core/src/payload/payload';
import { safeJoin } from '@lp/core/src/fsutil/safePath';
import { walkFiles } from '@lp/core/src/fsutil/walk';
import { downloadFile } from '@lp/core/src/download/download';
import { parseCfManifest, parseMrIndex, kindOfPath, isCachePath, optionsFromTxt, toPackVersion, type CfManifest, type MrIndex } from '@lp/core/src/import/modpack';
import { cfEntry, KIND_BY_CLASS, type CurseForge } from '@lp/core/src/sources/curseforge';
import type { Modrinth } from '@lp/core/src/sources/modrinth';
import { recommendRamMb } from '@lp/core/src/options/presets';
import type { PackFile } from '@lp/core/src/pack/schema';

// Dominios que el formato .mrpack permite para descargas (spec de Modrinth); un modpack ajeno no puede hacer que el
// Builder pida cualquier dirección (http, la red local…).
const MRPACK_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'];
export const isAllowedMrpackUrl = (url: string) => {
  try { const u = new URL(url); return u.protocol === 'https:' && MRPACK_HOSTS.includes(u.hostname); } catch { return false; }
};
import type { InstanceStore } from './instances';

export type ImportDeps = { modrinth: Pick<Modrinth, 'byHashes'>; curseforge: () => Pick<CurseForge, 'filesByIds' | 'modsByIds'>;
  download?: (url: string, dest: string, sha1: string) => Promise<void> };
type Report = (label: string, done: number, total: number) => void;
const CONTENT = ['mods', 'resourcepacks', 'shaderpacks'] as const;

async function cfEntries(m: CfManifest, deps: ImportDeps, warnings: string[], report: Report): Promise<PackFile[]> {
  const cf = deps.curseforge(); const wanted = m.files.filter(f => f.required);
  report('Consultando CurseForge', 0, wanted.length);
  const files = await cf.filesByIds(wanted.map(f => f.fileId));
  const classes = new Map((await cf.modsByIds([...new Set(files.map(f => f.modId))])).map(x => [x.id, x.classId]));
  const out: PackFile[] = [];
  for (const f of files) {
    const kind = KIND_BY_CLASS[classes.get(f.modId) ?? 6];
    if (!kind) { warnings.push(`${f.fileName}: tipo de contenido no soportado, se omite.`); continue; }
    try { out.push(cfEntry(f, kind)); } catch (e) { warnings.push((e as Error).message); continue; }
    if (!f.downloadUrl) warnings.push(`${f.fileName}: CurseForge no permite su descarga automática; los jugadores lo bajarán a mano.`);
  }
  const found = new Set(files.map(f => f.id));
  for (const f of wanted) if (!found.has(f.fileId)) warnings.push(`No se encontró en CurseForge el archivo ${f.fileId} (proyecto ${f.projectId}).`);
  return out;
}

async function mrEntries(m: MrIndex, deps: ImportDeps, dlDir: string, warnings: string[], report: Report): Promise<PackFile[]> {
  const dl = deps.download ?? ((u: string, d: string, s: string) => downloadFile(u, d, s));
  report('Consultando Modrinth', 0, m.files.length);
  const known = await deps.modrinth.byHashes(m.files.map(f => f.sha1));
  const out: PackFile[] = []; let done = 0;
  for (const f of m.files) {
    const kind = kindOfPath(f.path); const hit = known[f.sha1];
    if (hit && (CONTENT as readonly string[]).includes(kind))
      out.push({ source: 'modrinth', projectId: hit.projectId, versionId: hit.versionId, file: f.path, url: f.urls[0] ?? hit.url, sha1: f.sha1 });
    else if (!f.urls[0]) warnings.push(`${f.path}: el modpack no trae URL de descarga, se omite.`);
    else if (!isAllowedMrpackUrl(f.urls[0])) warnings.push(`${f.path}: descarga desde un sitio no permitido por el formato .mrpack, se omite.`);
    else await dl(f.urls[0], safeJoin(dlDir, f.path), f.sha1);   // fuera de Modrinth → se embebe
    report('Archivos del modpack', ++done, m.files.length);
  }
  return out;
}

/** Carpeta del modpack → pack: .jar/.zip de contenido embebidos, options.txt a opciones, el resto a overrides. */
async function importTree(store: InstanceStore, id: string, dir: string, warnings: string[], keep: (rel: string) => boolean = () => true): Promise<void> {
  const rels = walkFiles(dir).filter(r => keep(r) && !isCachePath(r));
  for (const kind of CONTENT) {
    const files = rels.filter(r => kindOfPath(r) === kind).map(r => path.join(dir, r));
    if (files.length) { const r = await store.addFiles(id, kind, files); if (r.rejected.length) warnings.push(`Ignorados: ${r.rejected.join(', ')}`); }
  }
  if (rels.includes('options.txt')) {
    const { draft } = store.load(id); const o = optionsFromTxt(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'));
    store.save(id, { ...draft, options: { ...draft.options, ...o, keybinds: { ...draft.options.keybinds, ...o.keybinds } } });
  }
  await store.addOverrideTree(id, dir, '', r => keep(r) && !isCachePath(r) && kindOfPath(r) === 'override');
}

// De una carpeta de juego propia solo interesa lo que forma el modpack (no mundos, capturas, logs ni librerías).
const FOLDER_DIRS = ['mods', 'resourcepacks', 'shaderpacks', 'config', 'defaultconfigs', 'kubejs', 'scripts', 'global_packs', 'datapacks'];
const FOLDER_FILES = ['options.txt', 'optionsshaders.txt'];
export const keepFromGameFolder = (rel: string) => {
  const [top, ...rest] = rel.split('/'); return rest.length ? FOLDER_DIRS.includes(top) : FOLDER_FILES.includes(top);
};

export type InstanceMeta = { minecraft?: string; loader?: { type: 'forge' | 'neoforge' | 'fabric'; version: string } };

/** Versión y loader de una instancia de Prism/MultiMC (mmc-pack.json) o de la app de CurseForge (minecraftinstance.json). */
export function detectInstanceMeta(dir: string): InstanceMeta {
  try {
    const mmc = path.join(dir, 'mmc-pack.json');
    if (fs.existsSync(mmc)) {
      const comps: { uid: string; version: string }[] = JSON.parse(fs.readFileSync(mmc, 'utf8')).components ?? [];
      const v = (uid: string) => comps.find(c => c.uid === uid)?.version;
      const loader = v('net.fabricmc.fabric-loader') ? { type: 'fabric' as const, version: v('net.fabricmc.fabric-loader')! }
        : v('net.neoforged') ? { type: 'neoforge' as const, version: v('net.neoforged')! }
        : v('net.minecraftforge') ? { type: 'forge' as const, version: v('net.minecraftforge')! } : undefined;
      return { minecraft: v('net.minecraft'), loader };
    }
    const cf = path.join(dir, 'minecraftinstance.json');
    if (fs.existsSync(cf)) {
      const j = JSON.parse(fs.readFileSync(cf, 'utf8')); const m = /^(forge|neoforge|fabric)-(.+)$/.exec(j.baseModLoader?.name ?? '');
      const mc: string | undefined = j.gameVersion ?? j.baseModLoader?.minecraftVersion;
      // CurseForge escribe "fabric-0.15.0-1.20.1" (loader-versión-minecraft) en Fabric.
      // NeoForge 1.20.1 viene como "neoforge-1.20.1-47.1.106" (minecraft-versión).
      const ver = !m ? '' : m[1] === 'neoforge' ? m[2].replace(/^1\.20\.1-/, '')
        : mc && m[2].endsWith(`-${mc}`) ? m[2].slice(0, -(mc.length + 1)) : m[2];
      return { minecraft: mc, loader: m ? { type: m[1] as 'forge' | 'neoforge' | 'fabric', version: ver } : undefined };
    }
  } catch { /* ilegible: sin datos */ }
  return {};
}

/** Prism/MultiMC guardan el juego en minecraft/ o .minecraft/ dentro de la instancia. */
export function gameFolderOf(dir: string): string {
  for (const sub of ['.minecraft', 'minecraft']) if (fs.existsSync(path.join(dir, sub, 'mods')) || fs.existsSync(path.join(dir, sub, 'config'))) return path.join(dir, sub);
  return dir;
}

/** Modpack hecho por el usuario en una carpeta (instancia de Prism, CurseForge, .minecraft…) → dentro de la instancia abierta. */
export async function importFolder(store: InstanceStore, id: string, dir: string): Promise<{ warnings: string[]; meta: InstanceMeta }> {
  const game = gameFolderOf(dir);
  if (!FOLDER_DIRS.some(d => fs.existsSync(path.join(game, d)))) throw new Error('Esa carpeta no tiene mods/, config/, resourcepacks/ ni shaderpacks/.');
  const warnings: string[] = []; const meta = detectInstanceMeta(dir);
  await importTree(store, id, game, warnings, keepFromGameFolder);
  const { draft } = store.load(id);
  if (meta.minecraft && !draft.minecraft) store.save(id, { ...draft, minecraft: meta.minecraft, ...(meta.loader ? { loader: meta.loader } : {}) });
  return { warnings, meta };
}

/** intoId: importar dentro de una instancia existente (Mods → Modpacks) en vez de crear una nueva. */
export async function importModpack(store: InstanceStore, file: string, deps: ImportDeps, report: Report = () => {}, intoId?: string): Promise<{ id: string; warnings: string[] }> {
  const zip = new AdmZip(file);
  const isCf = !!zip.getEntry('manifest.json'); const isMr = !!zip.getEntry('modrinth.index.json');
  if (!isCf && !isMr) throw new Error('No es un modpack de CurseForge (.zip con manifest.json) ni de Modrinth (.mrpack).');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-import-'));
  const zipDir = path.join(tmp, 'zip'); const dlDir = path.join(tmp, 'dl');
  try {
    report('Leyendo modpack', 0, 1);
    extractPayload(fs.readFileSync(file), zipDir);   // valida cada ruta con safeJoin
    const raw = JSON.parse(fs.readFileSync(path.join(zipDir, isCf ? 'manifest.json' : 'modrinth.index.json'), 'utf8'));
    const meta = isCf ? parseCfManifest(raw) : parseMrIndex(raw);
    const warnings: string[] = []; const id = intoId ?? store.create(meta.name);
    try {
      const entries = meta.kind === 'curseforge' ? await cfEntries(meta, deps, warnings, report) : await mrEntries(meta, deps, dlDir, warnings, report);
      store.addEntries(id, entries);
      const roots = meta.kind === 'curseforge' ? [safeJoin(zipDir, meta.overrides)] : [dlDir, path.join(zipDir, 'overrides'), path.join(zipDir, 'client-overrides')];
      for (const dir of roots) if (fs.existsSync(dir)) await importTree(store, id, dir, warnings);
      const { draft } = store.load(id);
      store.save(id, { ...draft, minecraft: meta.minecraft, loader: meta.loader, packVersion: intoId ? draft.packVersion : toPackVersion(meta.version),
        memory: { minMb: 2048, maxMb: recommendRamMb(draft.mods.length) } }, 'brand');
      return { id, warnings };
    } catch (e) { if (!intoId) await store.remove(id); throw e; }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
