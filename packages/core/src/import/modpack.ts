import { parseOptions } from '../options/optionsTxt';

export type ImportedLoader = { type: 'vanilla' } | { type: 'forge' | 'neoforge' | 'fabric'; version: string };
export type CfManifest = { kind: 'curseforge'; name: string; version: string; minecraft: string; loader: ImportedLoader;
  files: { projectId: number; fileId: number; required: boolean }[]; overrides: string };
export type MrIndex = { kind: 'modrinth'; name: string; version: string; minecraft: string; loader: ImportedLoader;
  files: { path: string; sha1: string; size: number; urls: string[] }[] };
type Options = { keybinds: Record<string, string>; [k: string]: string | Record<string, string> };

const QUILT = 'Quilt no está soportado (usa la versión Fabric del modpack).';

export function parseCfLoader(id?: string): ImportedLoader {
  if (!id) return { type: 'vanilla' };
  const m = /^(forge|neoforge|fabric|quilt)-(.+)$/.exec(id);
  if (!m) throw new Error(`Loader no reconocido: ${id}`);
  if (m[1] === 'quilt') throw new Error(QUILT);
  // CurseForge nombra NeoForge 1.20.1 «neoforge-1.20.1-47.1.106»: se guarda solo «47.1.106».
  const version = m[1] === 'neoforge' ? m[2].replace(/^1\.20\.1-/, '') : m[2];
  return { type: m[1] as 'forge' | 'neoforge' | 'fabric', version };
}

export function parseCfManifest(json: any): CfManifest {
  if (json?.manifestType !== 'minecraftModpack') throw new Error('manifest.json no es un modpack de CurseForge.');
  const loaders: { id: string; primary?: boolean }[] = json.minecraft?.modLoaders ?? [];
  return { kind: 'curseforge', name: String(json.name || 'Modpack'), version: String(json.version ?? ''), minecraft: String(json.minecraft?.version ?? ''),
    loader: parseCfLoader((loaders.find(l => l.primary) ?? loaders[0])?.id),
    files: (json.files ?? []).map((f: any) => ({ projectId: Number(f.projectID), fileId: Number(f.fileID), required: f.required !== false })),
    overrides: String(json.overrides || 'overrides') };
}

const unsafe = (p: string) => /^([a-zA-Z]:|\/|\\)/.test(p) || p.split(/[\\/]/).includes('..');

export function parseMrIndex(json: any): MrIndex {
  if (json?.game !== 'minecraft' || json?.formatVersion !== 1) throw new Error('modrinth.index.json no válido.');
  const d = json.dependencies ?? {};
  if (d['quilt-loader']) throw new Error(QUILT);
  const loader: ImportedLoader = d.forge ? { type: 'forge', version: d.forge } : d.neoforge ? { type: 'neoforge', version: String(d.neoforge).replace(/^1\.20\.1-/, '') }
    : d['fabric-loader'] ? { type: 'fabric', version: d['fabric-loader'] } : { type: 'vanilla' };
  const files = (json.files ?? []).filter((f: any) => f.env?.client !== 'unsupported').map((f: any) => {
    const p = String(f.path).replace(/\\/g, '/'); if (unsafe(p)) throw new Error(`Ruta insegura en el modpack: ${f.path}`);
    return { path: p, sha1: f.hashes.sha1, size: f.fileSize ?? 0, urls: f.downloads ?? [] };
  });
  return { kind: 'modrinth', name: String(json.name || 'Modpack'), version: String(json.versionId ?? ''), minecraft: String(d.minecraft ?? ''), loader, files };
}

// Cachés y datos locales de un juego (mapas de Xaero/JourneyMap/Bobby/Voxy, logs, descargas…): no son configuración
// y pueden pesar GB. No entran en el pack como overrides.
const CACHE_DIRS = ['.map_cache', '.bobby', '.voxy', '.cache', 'cache', '.mixin.out', '.fabric', 'logs', 'crash-reports', 'screenshots',
  'debug', 'downloads', 'essential', 'xaero', 'distant_horizons_server_data', 'replay_recordings', 'backups', '.replay_cache'];
const CACHE_FILES = ['command_history.txt', 'usercache.json', 'usernamecache.json', 'servers.dat_old', 'shader_dump.txt', 'launcher_log.txt'];
export function isCachePath(p: string): boolean {
  const n = p.replace(/\\/g, '/').toLowerCase(); const [top, second] = n.split('/');
  if (n.includes('/') && CACHE_DIRS.includes(top)) return true;
  if (top === 'journeymap' && second === 'data') return true;                    // journeymap/config sí es configuración
  if (/^xaerowaypoints_backup/.test(top)) return true;
  return !n.includes('/') && (CACHE_FILES.includes(n) || /\.log$/.test(n));
}

export function kindOfPath(p: string): 'mods' | 'resourcepacks' | 'shaderpacks' | 'options' | 'override' {
  const n = p.replace(/\\/g, '/');
  if (n === 'options.txt') return 'options';
  if (/^mods\/[^/]+\.jar$/i.test(n)) return 'mods';
  if (/^resourcepacks\/[^/]+\.zip$/i.test(n)) return 'resourcepacks';
  if (/^shaderpacks\/[^/]+\.zip$/i.test(n)) return 'shaderpacks';
  return 'override';
}

/** options.txt de un modpack → opciones del pack (key_* a keybinds; "version" se omite). */
export function optionsFromTxt(text: string): Options {
  const out: Options = { keybinds: {} };
  for (const [k, v] of parseOptions(text)) {
    if (k === 'version') continue;
    if (k.startsWith('key_')) out.keybinds[k] = v; else out[k] = v;
  }
  return out;
}

export function toPackVersion(v: string): string {
  if (/^\d+\.\d+\.\d+$/.test(v)) return v;
  const n = v.match(/\d+/g); if (!n) return '1.0.0';
  return [...n, '0', '0'].slice(0, 3).map(x => String(Number(x))).join('.');
}
