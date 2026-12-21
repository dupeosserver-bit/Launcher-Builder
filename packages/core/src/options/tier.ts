import fs from 'node:fs'; import path from 'node:path';
import { tierOptions, TIER_SODIUM, type Tier } from './presets';
import { syncModVideo } from './modSync';
import { sodiumConfig, readSodiumOpts, type OptimizationMod, type SodiumOpts } from './optimization';
import { setOptions } from './applyOptions';

/** player.json: config local del jugador (gama, idioma, RAM, opciones pendientes de aplicar). */
export type PlayerPrefs = { tier?: Tier; applied?: { tier: Tier; packVersion: string }; lang?: string;
  /** Obsoleto: diseño propio del jugador de versiones anteriores; el launcher lo borra al arrancar. */
  layout?: unknown; memoryMb?: number; javaArgs?: string[]; env?: Record<string, string>;
  pendingOptions?: Record<string, string | number | boolean | null>;
  /** Elección del jugador al abrir el juego; sin ella, la del creador (launcherUi.afterLaunch). */
  afterLaunch?: 'keep' | 'minimize' | 'close';
  /** «Mantener conectado»: false = al cerrar el launcher se borra la sesión guardada. */
  keepSignedIn?: boolean;
  /** Bocina del launcher: silencio y volumen (0-100) de la música y de los videos con sonido. */
  soundMuted?: boolean; soundVolume?: number;
  /** Tamaño de la ventana del juego al iniciarse («1280x720», «fullscreen»); sin elegir: el del juego. */
  windowSize?: string;
  /** Ventana del launcher: tamaño y posición normales (sin maximizar) y si quedó maximizada. */
  window?: { x: number; y: number; width: number; height: number; maximized?: boolean };
  /** Modo PC básica (lowEnd.ts): detectado en la primera instalación; el jugador lo apaga o enciende en Ajustes. */
  lowEnd?: { on: boolean; detected: boolean; gpu?: string; applied?: string } };
const prefsFile = (root: string) => path.join(root, 'player.json');
export function loadPrefs(root: string): PlayerPrefs { try { return JSON.parse(fs.readFileSync(prefsFile(root), 'utf8')); } catch { return {}; } }
export function savePrefs(root: string, p: PlayerPrefs): void { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(prefsFile(root), JSON.stringify(p)); }

/** Se reaplica al elegir otra gama o cuando el pack se actualizó (pudo reescribir options.txt). */
export const shouldApplyTier = (p: PlayerPrefs, packVersion: string) =>
  !!p.tier && (p.applied?.tier !== p.tier || p.applied?.packVersion !== packVersion);

export function applyTier(gameDir: string, tier: Tier, opt: OptimizationMod | null, mc = '1.21'): void {
  const values = tierOptions(tier, mc);
  setOptions(gameDir, values); syncModVideo(gameDir, values);   // después, la calidad de hojas/clima propia de la gama
  if (opt) writeSodiumFile(gameDir, opt, TIER_SODIUM[tier]);
}

export function readSodiumFile(gameDir: string, opt: OptimizationMod): SodiumOpts {
  try { return readSodiumOpts(JSON.parse(fs.readFileSync(path.join(gameDir, 'config', `${opt}-options.json`), 'utf8'))); } catch { return readSodiumOpts(undefined); }
}

/** Escribe las opciones del panel sin perder lo demás que tenga el archivo del mod. */
export function writeSodiumFile(gameDir: string, opt: OptimizationMod, opts: SodiumOpts): void {
  const c = sodiumConfig(opt, opts); const file = path.join(gameDir, 'config', c.file);
  let cur: Record<string, any> = {};
  try { cur = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* sin config previa */ }
  for (const [k, v] of Object.entries(c.content)) cur[k] = typeof v === 'object' && v ? { ...(cur[k] ?? {}), ...v } : v;
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(cur, null, 2));
}
