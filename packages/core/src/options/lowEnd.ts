// «Modo PC básica»: en la primera instalación el launcher mira la tarjeta de video y, si es muy débil (GT 710,
// Intel HD/UHD, Vega integradas…), pone la gama Baja, quita los resource packs pesados y apaga Distant Horizons
// y los shaders. Todo se puede deshacer: antes de cambiar nada se guarda lo de antes en .lp-lowend.json.
import fs from 'node:fs'; import path from 'node:path';
import type { Pack } from '../pack/schema';
import type { PlayerPrefs } from './tier';
import { applyTier } from './tier';
import { tierOptions, isHeavyPackName } from './presets';
export { isHeavyPackName };
import { readOptions, patchOptions } from './applyOptions';
import type { OptimizationMod } from './optimization';

export type Gpu = { name: string; vramMb?: number };
export type LowEndPrefs = { on: boolean; detected: boolean; gpu?: string; applied?: string };

// Adaptadores que no dibujan el juego (escritorio remoto, máquinas virtuales, pantallas USB).
const VIRTUAL = /microsoft basic|remote display|virtual|parsec|citrix|vmware|hyper-v|mirage|displaylink|indirect display|spacedesk/i;
const WEAK = [
  /geforce\s+gt\s*\d{3,4}\b/i,                                  // GT 710/730/1030…
  /geforce\s+(?:[2-4]\d0|[89]\d{3})m?\b/i,                      // GeForce 210, 310, 8400, 9500…
  /geforce\s+gtx\s*[4-6]\d0m?\b/i, /geforce\s+mx\s*\d{3}\b/i,   // GTX 4xx-6xx viejas, MX de laptop
  /intel.*\b(?:u?hd|iris)\b.*graphics/i, /intel.*graphics media accelerator/i,
  /radeon.*\bvega\s*\d+\s*graphics/i, /radeon.*\br[2-7]\s+graphics/i, /radeon\s+hd\s*\d/i,
  /^amd radeon\(tm\) graphics$/i,                               // integrada genérica de los Ryzen con gráficos
];

/** Win32_VideoController (Name, AdapterRAM en bytes; 0 o negativo = no se sabe) → tarjetas. */
export function gpusFromCim(j: unknown): Gpu[] {
  const rows = (Array.isArray(j) ? j : [j]) as { Name?: unknown; AdapterRAM?: unknown }[];
  return rows.filter(r => r && typeof r.Name === 'string' && r.Name.trim()).map(r => {
    const b = Number(r.AdapterRAM); return { name: String(r.Name).trim(), ...(b > 0 ? { vramMb: Math.round(b / 1048576) } : {}) };
  });
}
/** «Nombre|MB;Otra|MB» (LP_FAKE_GPU, para pruebas) → tarjetas. */
export const parseGpuList = (s: string): Gpu[] => s.split(';').map(x => x.split('|')).filter(([n]) => n?.trim())
  .map(([n, mb]) => ({ name: n.trim(), ...(Number(mb) > 0 ? { vramMb: Number(mb) } : {}) }));

/** Una tarjeta débil: por nombre, o con menos de 2 GB de memoria de video (si se sabe). */
export function isWeakGpu(g: Gpu): boolean {
  if (WEAK.some(r => r.test(g.name.trim()))) return true;
  return g.vramMb != null && g.vramMb > 0 && g.vramMb < 2048;
}
/** PC débil solo si todas sus tarjetas reales lo son (una laptop con integrada + dedicada buena no lo es). */
export function isWeakPc(gpus: Gpu[]): boolean {
  const real = gpus.filter(g => g.name && !VIRTUAL.test(g.name));
  return real.length > 0 && real.every(isWeakGpu);
}

/** Nombres de archivo (sin «resourcepacks/») de los resource packs pesados del pack. */
export const heavyPackFiles = (pack: Pick<Pack, 'resourcePacks'>) =>
  pack.resourcePacks.filter(f => f.heavy ?? isHeavyPackName(f.file)).map(f => path.posix.basename(f.file));

// ───────── Aplicar / deshacer ─────────
const backupFile = (d: string) => path.join(d, '.lp-lowend.json');
const dhFile = (d: string) => path.join(d, 'config', 'DistantHorizons.toml');
const shaderFiles = (d: string) => ['oculus.properties', 'iris.properties'].map(f => path.join(d, 'config', f));
type Backup = { options: Record<string, string | null>; dh?: string | null; shaders?: Record<string, string | null> };

const DH_RE = /^(\s*rendererMode\s*=\s*)"([^"]*)"/m;
const SH_RE = /^enableShaders=(.*)$/m;
const readText = (f: string) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

const withoutHeavy = (list: string | undefined, heavy: Set<string>) => {
  if (list == null) return undefined;
  try {
    const a = JSON.parse(list); if (!Array.isArray(a)) return undefined;
    return JSON.stringify(a.filter(p => !(typeof p === 'string' && p.startsWith('file/') && heavy.has(p.slice(5).normalize('NFC')))));
  } catch { return undefined; }
};

export function applyLowEnd(gameDir: string, pack: Pack, opt: OptimizationMod | null): void {
  const cur = readOptions(gameDir);
  const heavy = new Set(heavyPackFiles(pack).map(n => n.normalize('NFC')));
  const packs = { resourcePacks: withoutHeavy(cur.resourcePacks, heavy), incompatibleResourcePacks: withoutHeavy(cur.incompatibleResourcePacks, heavy) };
  const tier = tierOptions('low', pack.minecraft || '1.21');
  // Lo de antes, solo la primera vez (si se aplica otra vez tras una actualización, el respaldo sigue siendo el original).
  if (!fs.existsSync(backupFile(gameDir))) {
    const b: Backup = { options: {} };
    for (const k of [...Object.keys(tier), 'resourcePacks', 'incompatibleResourcePacks']) b.options[k] = cur[k] ?? null;
    const dh = readText(dhFile(gameDir)); if (dh != null) b.dh = DH_RE.exec(dh)?.[2] ?? null;
    for (const f of shaderFiles(gameDir)) { const s = readText(f); if (s != null) (b.shaders ??= {})[path.basename(f)] = SH_RE.exec(s)?.[1] ?? null; }
    fs.writeFileSync(backupFile(gameDir), JSON.stringify(b));
  }
  applyTier(gameDir, 'low', opt, pack.minecraft || '1.21');
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(packs)) if (v !== undefined) p[k] = v;
  if (Object.keys(p).length) patchOptions(gameDir, p);
  const dh = readText(dhFile(gameDir));
  if (dh != null && DH_RE.test(dh)) fs.writeFileSync(dhFile(gameDir), dh.replace(DH_RE, '$1"DISABLED"'));
  for (const f of shaderFiles(gameDir)) {
    const s = readText(f); if (s == null) continue;
    fs.writeFileSync(f, SH_RE.test(s) ? s.replace(SH_RE, 'enableShaders=false') : `${s.replace(/\s*$/, '\n')}enableShaders=false\n`);
  }
}

/** Deja opciones, Distant Horizons y shaders como estaban antes del modo Baja. */
export function undoLowEnd(gameDir: string): void {
  let b: Backup; try { b = JSON.parse(fs.readFileSync(backupFile(gameDir), 'utf8')); } catch { return; }
  if (fs.existsSync(path.join(gameDir, 'options.txt'))) patchOptions(gameDir, b.options);
  const dh = readText(dhFile(gameDir));
  if (dh != null && b.dh != null) fs.writeFileSync(dhFile(gameDir), dh.replace(DH_RE, `$1"${b.dh}"`));
  for (const [name, v] of Object.entries(b.shaders ?? {})) {
    const f = path.join(gameDir, 'config', name); const s = readText(f); if (s == null) continue;
    fs.writeFileSync(f, v == null ? s.replace(/^enableShaders=.*\r?\n?/m, '') : s.replace(SH_RE, `enableShaders=${v}`));
  }
  fs.rmSync(backupFile(gameDir), { force: true });
}

/** ¿Hay que mirar la tarjeta de video? (solo la primera vez y si el creador no lo apagó). */
export const needsGpuCheck = (prefs: PlayerPrefs, pack: Pack) => !prefs.lowEnd && pack.performance.autoLowEnd !== false;

/** Qué hace el launcher al jugar: detectar (la primera vez), aplicar (si toca) y si avisar al jugador. */
export function lowEndStep(prefs: PlayerPrefs, pack: Pack, detect: () => Gpu[]): { apply: boolean; notice: boolean; lowEnd?: LowEndPrefs } {
  let le = prefs.lowEnd; let fresh = false;
  if (needsGpuCheck(prefs, pack)) {
    let gpus: Gpu[] = []; try { gpus = detect(); } catch { /* sin datos: no se toca nada */ }
    const weak = isWeakPc(gpus);
    le = { on: weak, detected: weak, ...(gpus.find(g => !VIRTUAL.test(g.name)) ? { gpu: gpus.find(g => !VIRTUAL.test(g.name))!.name } : {}) };
    fresh = weak;
  }
  if (!le?.on || le.applied === pack.packVersion) return { apply: false, notice: false, lowEnd: le };
  return { apply: true, notice: fresh, lowEnd: { ...le, applied: pack.packVersion } };
}
