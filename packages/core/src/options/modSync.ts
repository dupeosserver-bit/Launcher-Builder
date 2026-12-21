import fs from 'node:fs'; import path from 'node:path';
import { GAME_OPTIONS, type Raw } from './gameOptions';
import { parseOptions, serializeOptions } from './optionsTxt';
import { readOptions, patchOptions } from './applyOptions';

// Algunos mods guardan sus propias versiones de las opciones de video y ganan a options.txt:
// - Sodium 0.2-0.3 / Rubidium: quality.enable_clouds y quality.cloud_quality (nubes propias).
// - Sodium/Embeddium/Rubidium: quality.leaves_quality / weather_quality fijos no siguen a "Gráficos" (DEFAULT sí).
// - Sodium Extra: particle_settings.particles=false oculta todas las partículas.
// - OptiFine: ofClouds en optionsof.txt (0 = como el juego, 1 rápidas, 2 detalladas, 3 desactivadas).
// - 1.21.11+: graphicsPreset distinto de "custom" puede reaplicar su preset.
// Solo se tocan archivos y claves que ya existen: nunca se crean configs de mods que el modpack no tiene.
const SODIUM = ['sodium', 'embeddium', 'rubidium'].map(m => path.join('config', `${m}-options.json`));
const EXTRA = path.join('config', 'sodium-extra-options.json');
const OPTIFINE = 'optionsof.txt';
const VIDEO = new Set([...GAME_OPTIONS.filter(d => d.group === 'video').map(d => d.key('99.0')), 'fancyGraphics']);

const readJson = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const writeJson = (f: string, j: unknown) => fs.writeFileSync(f, JSON.stringify(j, null, 2));
const unq = (v: Raw | null | undefined) => v == null ? null : String(v).replace(/^"|"$/g, '');
const ofClouds = (v: string | undefined) => ({ '1': 'fast', '2': 'true', '3': 'false' } as Record<string, string>)[v ?? ''];

/** Valores de options.txt (sin comillas) que en realidad imponen los mods; ganan a los de options.txt al mostrarlos. */
export function readModVideo(gameDir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of SODIUM) {
    const q = readJson(path.join(gameDir, f))?.quality; if (!q) continue;
    if (q.enable_clouds === false) out.renderClouds = 'false';
    else if (q.cloud_quality === 'FAST') out.renderClouds = 'fast';
    else if (q.cloud_quality === 'FANCY') out.renderClouds = 'true';
  }
  const of = path.join(gameDir, OPTIFINE);
  if (fs.existsSync(of)) { const c = ofClouds(parseOptions(fs.readFileSync(of, 'utf8')).get('ofClouds')); if (c) out.renderClouds = c; }
  return out;
}

/** Lleva a los configs de los mods lo que se acaba de escribir en options.txt (null = valor por defecto del juego). */
export function syncModVideo(gameDir: string, patch: Record<string, Raw | null | undefined>): void {
  const clouds = 'renderClouds' in patch ? unq(patch.renderClouds) : undefined;
  const graphics = 'graphicsMode' in patch || 'fancyGraphics' in patch;
  for (const f of SODIUM.map(x => path.join(gameDir, x))) {
    const j = readJson(f); const q = j?.quality; if (!q || typeof q !== 'object') continue;
    if (clouds !== undefined) {
      if ('enable_clouds' in q) q.enable_clouds = clouds !== 'false';
      if ('cloud_quality' in q && clouds !== 'false') q.cloud_quality = clouds === 'fast' ? 'FAST' : clouds === 'true' ? 'FANCY' : 'DEFAULT';
    }
    if (graphics) for (const k of ['leaves_quality', 'weather_quality', 'graphics_quality']) if (k in q) q[k] = 'DEFAULT';
    writeJson(f, j);
  }
  if ('particles' in patch) {
    const f = path.join(gameDir, EXTRA); const j = readJson(f);
    if (j?.particle_settings && 'particles' in j.particle_settings) { j.particle_settings.particles = true; writeJson(f, j); }
  }
  const of = path.join(gameDir, OPTIFINE);
  if (clouds !== undefined && fs.existsSync(of)) {
    const m = parseOptions(fs.readFileSync(of, 'utf8'));
    if (m.has('ofClouds')) { m.set('ofClouds', '0'); fs.writeFileSync(of, serializeOptions(m)); }
  }
  const preset = readOptions(gameDir).graphicsPreset;
  if (preset !== undefined && preset !== '"custom"' && Object.keys(patch).some(k => VIDEO.has(k))) patchOptions(gameDir, { graphicsPreset: '"custom"' });
}
