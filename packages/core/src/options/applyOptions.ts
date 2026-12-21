import fs from 'node:fs'; import path from 'node:path';
import type { Pack } from '../pack/schema';
import { safeJoin } from '../fsutil/safePath';
import { parseOptions, serializeOptions } from './optionsTxt';
import { KEY_VALUE } from './keyNames';
import { minecraftDataVersion } from './dataVersion';
export { knownDataVersion, minecraftDataVersion } from './dataVersion';
export { parseOptions, serializeOptions };

const file = (d: string) => path.join(d, 'options.txt');
// yosbr ("Your Options Shall Be Respected") usa config/yosbr/options.txt mientras no exista options.txt: es la base real.
const yosbr = (d: string) => path.join(d, 'config', 'yosbr', 'options.txt');
const load = (d: string) => { const f = [file(d), yosbr(d)].find(x => fs.existsSync(x));
  return f ? parseOptions(fs.readFileSync(f, 'utf8')) : new Map<string, string>(); };
const save = (d: string, m: Map<string, string>) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(file(d), serializeOptions(m)); };

// Sin «version:» Minecraft descarta todo options.txt (ver dataVersion.ts). La que ya trae el archivo se respeta.
const withVersion = (m: Map<string, string>, gameDir: string, mc: string) => {
  const dv = m.get('version') || minecraftDataVersion(gameDir, mc);
  return dv ? new Map([['version', String(dv)], ...[...m].filter(([k]) => k !== 'version')]) : m;
};

/** Repara un options.txt sin «version:» (instalaciones hechas antes de 0.2.27) sin tocar nada más. */
export function ensureOptionsVersion(gameDir: string, mc: string): void {
  if (!fs.existsSync(file(gameDir))) return;
  const m = load(gameDir); if (m.get('version')) return;
  const fixed = withVersion(m, gameDir, mc); if (fixed.has('version')) save(gameDir, fixed);
}

export function applyOptions(pack: Pack, gameDir: string, reason: 'firstInstall' | 'update'): void {
  if (reason === 'update' && pack.optionsPolicy !== 'everyUpdate') { ensureOptionsVersion(gameDir, pack.minecraft); return; }
  const m = load(gameDir);
  const { keybinds, ...rest } = pack.options;
  for (const [k, v] of Object.entries(rest)) m.set(k, String(v));
  for (const [k, v] of Object.entries(keybinds)) if (reason === 'firstInstall' || !m.has(k)) m.set(k, v);
  save(gameDir, withVersion(m, gameDir, pack.minecraft));
  for (const [name, content] of Object.entries(pack.modConfigs)) {
    const target = safeJoin(path.join(gameDir, 'config'), name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  }
}

export function setOptions(gameDir: string, values: Record<string, string | number | boolean>): void {
  const m = load(gameDir); for (const [k, v] of Object.entries(values)) m.set(k, String(v)); save(gameDir, m);
}

export function readOptions(gameDir: string): Record<string, string> { return Object.fromEntries(load(gameDir)); }

/** Cambia solo las claves dadas (null/undefined = quitarla: el juego usa su valor por defecto); el resto se conserva. */
export function patchOptions(gameDir: string, patch: Record<string, string | number | boolean | null | undefined>): void {
  for (const [k, v] of Object.entries(patch))
    if (!/^[\w.]+$/.test(k) || /[\r\n]/.test(String(v ?? '')) || (k.startsWith('key_') && v != null && !KEY_VALUE.test(String(v))))
      throw new Error(`Opción inválida: ${k}=${v}`);
  const m = load(gameDir);
  for (const [k, v] of Object.entries(patch)) if (v == null) m.delete(k); else m.set(k, String(v));
  save(gameDir, m);
}

export function readKeybinds(gameDir: string): Record<string, string> {
  return Object.fromEntries([...load(gameDir)].filter(([k]) => k.startsWith('key_')));
}

export function writeKeybinds(gameDir: string, keys: Record<string, string>): void {
  for (const [k, v] of Object.entries(keys))
    if (!/^key_[\w.]+$/.test(k) || !KEY_VALUE.test(v)) throw new Error(`Tecla inválida: ${k}=${v}`);
  const m = load(gameDir);
  for (const [k, v] of Object.entries(keys)) if (k.startsWith('key_')) m.set(k, v);
  save(gameDir, m);
}
