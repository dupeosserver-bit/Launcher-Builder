// Exporta el pack a formatos que importan otros launchers:
//  - .mrpack (Modrinth): modrinth.index.json + overrides/  → Prism Launcher, Modrinth App, ATLauncher, MultiMC…
//  - .zip (CurseForge): manifest.json + overrides/        → CurseForge App, Prism Launcher…
// En ambos van dentro de overrides/ las configs de mods, options.txt y todo lo que no se puede descargar de una URL.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { parsePack, type Pack, type PackFile } from '../pack/schema';
import { safeJoin } from '../fsutil/safePath';
import { downloadFile, sha1File } from '../download/download';
import { serializeOptions } from '../options/optionsTxt';

export type ModpackFormat = 'mrpack' | 'curseforge';
export type ExportDeps = {
  /** Descarga con verificación sha1 (por defecto downloadFile). */
  fetchFile?: (url: string, dest: string, sha1: string) => Promise<void>;
  /** Carpetas de juego donde quizá ya estén los archivos (p. ej. la de "Probar"): evita volver a descargarlos. */
  cacheDirs?: string[];
  onProgress?: (label: string, done: number, total: number) => void;
};
type Folder = 'mods' | 'resourcepacks' | 'shaderpacks';

const content = (p: Pack): [PackFile, Folder][] => [
  ...p.mods.map(f => [f, 'mods'] as [PackFile, Folder]), ...p.resourcePacks.map(f => [f, 'resourcepacks'] as [PackFile, Folder]),
  ...p.shaderPacks.map(f => [f, 'shaderpacks'] as [PackFile, Folder])];
const baseName = (f: PackFile) => path.posix.basename(f.file.replace(/\\/g, '/'));

async function hashFile(p: string, algo: 'sha512'): Promise<string> {
  const h = crypto.createHash(algo); for await (const c of fs.createReadStream(p)) h.update(c); return h.digest('hex');
}

/** options.txt del pack (opciones + teclas) o null si el creador no definió ninguna. */
export function packOptionsTxt(pack: Pack): string | null {
  const { keybinds, ...rest } = pack.options;
  const m = new Map<string, string>([...Object.entries(rest).map(([k, v]) => [k, String(v)] as [string, string]), ...Object.entries(keybinds)]);
  return m.size ? serializeOptions(m) : null;
}

/** Overrides comunes: carpetas/archivos del pack, configs editadas en el Builder (ganan, como al instalar) y options.txt. */
function addOverrides(zip: AdmZip, pack: Pack, packDir: string): void {
  const written = new Set<string>();
  const put = (rel: string, data: Buffer) => { const p = `overrides/${rel}`; if (written.has(p)) zip.updateFile(p, data); else zip.addFile(p, data); written.add(p); };
  for (const o of pack.overrides) put(o.path, fs.readFileSync(safeJoin(packDir, `overrides/${o.path}`)));
  for (const [name, c] of Object.entries(pack.modConfigs)) {
    safeJoin(packDir, `config/${name}`);   // valida la ruta
    put(`config/${name}`, Buffer.from(typeof c === 'string' ? c : JSON.stringify(c, null, 2)));
  }
  const opts = packOptionsTxt(pack); if (opts) put('options.txt', Buffer.from(opts));
}

class Files {
  private tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-mpexport-'));
  constructor(private packDir: string, private deps: ExportDeps) {}
  /** Ruta local del archivo: embebido en el pack, ya presente en una carpeta de juego o descargado. */
  async local(f: PackFile, folder: Folder): Promise<string | null> {
    if (f.source === 'embedded') return safeJoin(this.packDir, f.file);
    for (const dir of this.deps.cacheDirs ?? []) {
      const p = path.join(dir, folder, baseName(f));
      if (fs.existsSync(p) && await sha1File(p) === f.sha1) return p;
    }
    if (!f.url) return null;
    const dest = path.join(this.tmp, folder, baseName(f));
    await (this.deps.fetchFile ?? ((u, d, s) => downloadFile(u, d, s)))(f.url, dest, f.sha1);
    return dest;
  }
  dispose() { fs.rmSync(this.tmp, { recursive: true, force: true }); }
}

const MR_LOADER: Record<string, string> = { fabric: 'fabric-loader', forge: 'forge', neoforge: 'neoforge' };

export async function exportModpack(format: ModpackFormat, packDir: string, outFile: string, deps: ExportDeps = {}): Promise<{ warnings: string[] }> {
  const pack = parsePack(JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8')));
  const zip = new AdmZip(); const files = new Files(packDir, deps); const warnings: string[] = [];
  const items = content(pack); let done = 0;
  const step = (label: string) => deps.onProgress?.(label, ++done, items.length);
  try {
    if (format === 'mrpack') {
      const index = { formatVersion: 1, game: 'minecraft', versionId: pack.packVersion, name: pack.name,
        files: [] as unknown[], dependencies: { minecraft: pack.minecraft } as Record<string, string> };
      if (pack.loader.type !== 'vanilla') index.dependencies[MR_LOADER[pack.loader.type]] = pack.loader.version;
      for (const [f, folder] of items) {
        const rel = `${folder}/${baseName(f)}`; const local = await files.local(f, folder);
        if (!local) warnings.push(`${baseName(f)}: CurseForge no permite su descarga directa; no se incluye (añádelo a mano tras importar).`);
        else if (f.source !== 'embedded' && f.url) index.files.push({ path: rel, hashes: { sha1: f.sha1, sha512: await hashFile(local, 'sha512') },
          // Resource packs y shaders solo tienen sentido en el cliente.
          ...(folder !== 'mods' ? { env: { client: 'required', server: 'unsupported' } } : {}),
          downloads: [f.url], fileSize: fs.statSync(local).size });
        else zip.addFile(`overrides/${rel}`, fs.readFileSync(local));
        step(baseName(f));
      }
      zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify(index, null, 2)));
    } else {
      const manifest = { minecraft: { version: pack.minecraft,
          modLoaders: pack.loader.type === 'vanilla' ? [] : [{ id: pack.loader.type === 'neoforge' && pack.minecraft === '1.20.1' ? `neoforge-1.20.1-${pack.loader.version}` : `${pack.loader.type}-${pack.loader.version}`, primary: true }] },
        manifestType: 'minecraftModpack', manifestVersion: 1, name: pack.name, version: pack.packVersion, author: '',
        files: [] as { projectID: number; fileID: number; required: boolean }[], overrides: 'overrides' };
      for (const [f, folder] of items) {
        if (f.source === 'curseforge') manifest.files.push({ projectID: f.projectId, fileID: f.fileId, required: true });
        else {
          const local = await files.local(f, folder);
          if (local) zip.addFile(`overrides/${folder}/${baseName(f)}`, fs.readFileSync(local));
        }
        step(baseName(f));
      }
      zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    }
    addOverrides(zip, pack, packDir);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    zip.writeZip(outFile);
    return { warnings };
  } finally { files.dispose(); }
}
