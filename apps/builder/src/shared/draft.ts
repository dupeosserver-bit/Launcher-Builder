// Lógica pura del borrador de pack; sin Node ni Electron (la usa también el renderer).
import { PACK_VERSION_RE, type Pack } from '@lp/core/src/pack/schema';
import { DEFAULT_STYLE } from '@lp/core/src/pack/style';

// El tipo de zod (catchall) no admite literales con keybinds; el pack.json final lo valida parsePack al exportar.
// auth (Client ID, Supabase) no es parte del borrador: lo inyecta el Builder desde sus Ajustes al exportar.
export type Draft = Omit<Pack, 'loader' | 'options' | 'auth'> & {
  loader: { type: 'vanilla' } | { type: 'forge' | 'neoforge' | 'fabric'; version: string };
  options: { keybinds: Record<string, string>; [k: string]: any };
};
export type FileKind = 'mods' | 'resourcepacks' | 'shaderpacks';
export const KIND_FIELD = { mods: 'mods', resourcepacks: 'resourcePacks', shaderpacks: 'shaderPacks' } as const;

export function slugify(name: string): string {
  let s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!s) s = 'mi-serie'; if (s.length < 2) s += '-pack';
  return s.slice(0, 41).replace(/-+$/, '');
}

export { recommendRamMb } from '@lp/core/src/options/presets';

export const exeFileName = (name: string) => `${name.replace(/[^A-Za-z0-9_-]/g, '') || 'Launcher'}.exe`;

export const acceptFile = (kind: FileKind, fileName: string) =>
  fileName.toLowerCase().endsWith(kind === 'mods' ? '.jar' : '.zip');

export function newDraft(name: string): Draft {
  return { schema: 1, id: slugify(name), name, game: 'minecraft', packVersion: '1.0.0', minecraft: '', loader: { type: 'vanilla' },
    memory: { minMb: 2048, maxMb: 4096 }, javaArgs: [], env: {}, mods: [], resourcePacks: [], shaderPacks: [], overrides: [],
    options: { keybinds: {} }, modConfigs: {}, optionsPolicy: 'firstInstall',
    performance: { defaultTier: null, playerCanChoose: false, autoLowEnd: true },
    launcherUi: { enabled: true, accentColor: '#e11d48', afterLaunch: 'minimize', login: { style: 'cards', languages: true }, style: { ...DEFAULT_STYLE }, requirements: {}, socials: [], music: { tracks: [], volume: 40, shuffle: false, autoplay: true, login: true, main: true }, bgSound: false, features: { keybinds: true, skin: true, ram: false, options: true, variables: true, ramLocked: false } },
    updateUrl: null, news: [] };
}

/** Sin URL de actualización el .exe nunca se actualiza: con VPS en Ajustes se usa la suya. null = nada que cambiar. */
export const defaultUpdateUrl = (d: Draft, vpsUrl: string | null): Draft | null =>
  !d.updateUrl && vpsUrl ? { ...d, updateUrl: vpsUrl } : null;

export function bumpPatch(v: string): string {
  if (!PACK_VERSION_RE.test(v)) return '1.0.1';
  const p = v.split('.'); p[p.length - 1] = String(Number(p[p.length - 1]) + 1); return p.join('.');
}

/** Rellena campos añadidos después (instancias creadas con versiones anteriores del Builder). */
export function normalizeDraft(d: Draft): Draft {
  const base = newDraft(d.name ?? '');
  return { ...base, ...d, overrides: d.overrides ?? [], env: d.env ?? {}, news: d.news ?? [], performance: { ...base.performance, ...(d.performance ?? {}) },
    launcherUi: { ...base.launcherUi, ...d.launcherUi, features: { ...base.launcherUi.features, ...(d.launcherUi?.features ?? {}) } } };
}

/** Aplica la lista de versiones del loader al borrador ACTUAL. null = nada que cambiar (respuesta obsoleta o versión ya válida). */
export function applyLoaderVersions(d: Draft, type: string, mc: string, list: { version: string; recommended: boolean }[]): Draft | null {
  if (d.loader.type === 'vanilla' || d.loader.type !== type || d.minecraft !== mc) return null;
  if (list.some(v => v.version === (d.loader as { version: string }).version)) return null;
  const rec = list.find(v => v.recommended) ?? list[0];
  return { ...d, loader: { type: d.loader.type, version: rec?.version ?? '' } };
}

/** Pone ids de la otra página (links) y modIds por ruta de archivo. Lo usan el main y la ventana. */
export function applyLinkUpdates(d: Draft, updates: Record<string, { links?: Pack['mods'][number]['links']; modIds?: string[] }>): Draft {
  const fix = <T extends { file: string }>(list: T[]): T[] => list.map(f => updates[f.file] ? { ...f, ...updates[f.file] } : f);
  return { ...d, mods: fix(d.mods), resourcePacks: fix(d.resourcePacks), shaderPacks: fix(d.shaderPacks) };
}

type DepInfo = { file: string; depOf?: string[] };
/** Dependencias que se quedan sin uso al quitar `removing`: solo las pedían mods que se quitan (en cadena).
 *  Las que eligió el creador (sin depOf) o que ya se quedaron sin dueño antes (depOf vacío) no se proponen. */
export function unusedDeps(mods: DepInfo[], removing: string[]): string[] {
  const gone = new Set(removing); const out: string[] = [];
  for (let more = true; more;) {
    more = false;
    for (const m of mods) if (!gone.has(m.file) && m.depOf?.length && m.depOf.every(f => gone.has(f))) { gone.add(m.file); out.push(m.file); more = true; }
  }
  return out;
}
/** Al quitar un mod: deja de contar como dueño de sus dependencias. */
export const forgetDep = <T extends DepInfo>(list: T[], file: string): T[] =>
  list.map(m => m.depOf?.includes(file) ? { ...m, depOf: m.depOf.filter(f => f !== file) } : m);
/** Tras añadir `root`: las dependencias que ya estaban la cuentan como dueña; si el creador eligió a mano una que era
 *  dependencia, deja de serlo (no se propondrá quitarla). */
export function claimDeps<T extends DepInfo>(list: T[], root: string | undefined, reused: { file: string; picked: boolean }[]): T[] {
  return list.map(m => {
    const r = reused.find(x => x.file === m.file); if (!r || !m.depOf) return m;
    if (r.picked) { const { depOf: _, ...rest } = m; return rest as T; }
    return root && !m.depOf.includes(root) ? { ...m, depOf: [...m.depOf, root] } : m;
  });
}

/** Archivos de contenido del pack (mods, resource packs y shaders), ordenados: se comparan con los de la última publicación. */
export const packFiles = (d: Pick<Draft, 'mods' | 'resourcePacks' | 'shaderPacks'>): string[] =>
  [...d.mods, ...d.resourcePacks, ...d.shaderPacks].map(f => f.file).sort();

/** Cuántos archivos se añadieron y cuántos se quitaron desde la lista anterior. */
export function diffFiles(before: string[], now: string[]): { added: number; removed: number } {
  const a = new Set(before), b = new Set(now);
  return { added: now.filter(f => !a.has(f)).length, removed: before.filter(f => !b.has(f)).length };
}
