import { it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { GAME_OPTIONS, readOption } from '../../src/options/gameOptions';
import { readOptions, patchOptions, parseOptions } from '../../src/options/applyOptions';
import { readModVideo, syncModVideo } from '../../src/options/modSync';
import { tierOptions } from '../../src/options/presets';
import { applyTier } from '../../src/options/tier';

const FIX = path.join(__dirname, '..', 'fixtures', 'options');
const fx = (f: string) => fs.readFileSync(path.join(FIX, f), 'utf8');
const def = (id: string) => GAME_OPTIONS.find(d => d.id === id)!;
/** Carpeta de juego temporal con los archivos dados (ruta relativa → contenido). */
function game(files: Record<string, string>) {
  const g = fs.mkdtempSync(path.join(os.tmpdir(), 'modsync-'));
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(g, f)), { recursive: true }); fs.writeFileSync(path.join(g, f), c); }
  return g;
}
const json = (g: string, f: string) => JSON.parse(fs.readFileSync(path.join(g, f), 'utf8'));
const video = (values: Record<string, string>, mc: string) =>
  Object.fromEntries(['graphicsMode', 'renderClouds', 'particles', 'enableVsync', 'entityShadows', 'maxFps'].map(id => [id, readOption(def(id), values, mc)]));

it.each([
  ['options-1.12.2.txt', '1.12.2', { graphicsMode: '0', renderClouds: 'fast', particles: '1', enableVsync: true, entityShadows: true, maxFps: 120 }],
  ['options-1.16.5.txt', '1.16.5', { graphicsMode: '2', renderClouds: 'false', particles: '2', enableVsync: false, entityShadows: false, maxFps: 60 }],
  ['options-1.20.1.txt', '1.20.1', { graphicsMode: '0', renderClouds: 'false', particles: '2', enableVsync: true, entityShadows: false, maxFps: 60 }],
  ['options-1.21.8.txt', '1.21.8', { graphicsMode: '1', renderClouds: 'true', particles: '0', enableVsync: true, entityShadows: true, maxFps: 260 }],
])('lee las opciones de video de %s', (file, mc, want) => {
  expect(video(Object.fromEntries(parseOptions(fx(file))), mc)).toEqual(want);
});

it('tierOptions codifica según la versión (sin comillas antes de 1.19, fancyGraphics antes de 1.16)', () => {
  const old = tierOptions('low', '1.12.2');
  expect(old).toMatchObject({ fancyGraphics: false, renderClouds: 'false', particles: 2 });
  expect(old).not.toHaveProperty('graphicsMode'); expect(old).not.toHaveProperty('simulationDistance');
  expect(tierOptions('medium', '1.16.5')).toMatchObject({ graphicsMode: 1, renderClouds: 'fast' });
  expect(tierOptions('high', '1.21.8')).toMatchObject({ graphicsMode: 1, renderClouds: '"true"', simulationDistance: 12 });
});

it('applyTier en 1.12.2 deja un options.txt que el juego entiende', () => {
  const g = game({ 'options.txt': fx('options-1.12.2.txt') });
  applyTier(g, 'low', null, '1.12.2');
  expect(readOptions(g)).toMatchObject({ fancyGraphics: 'false', renderClouds: 'false', particles: '2' });
});

it('readModVideo: Rubidium con nubes desactivadas y OptiFine ganan a options.txt', () => {
  expect(readModVideo(game({ 'config/rubidium-options.json': fx('rubidium-0.2.json') }))).toEqual({ renderClouds: 'false' });
  expect(readModVideo(game({ 'optionsof.txt': fx('optionsof.txt') }))).toEqual({ renderClouds: 'false' });
  expect(readModVideo(game({ 'config/sodium-options.json': fx('sodium-0.5.json') }))).toEqual({});
  expect(readModVideo(game({}))).toEqual({});
});

it('syncModVideo: nubes, gráficos y partículas llegan a los configs de los mods', () => {
  const g = game({ 'options.txt': fx('options-1.21.8.txt'), 'config/rubidium-options.json': fx('rubidium-0.2.json'),
    'config/sodium-options.json': fx('sodium-0.5.json'), 'config/sodium-extra-options.json': fx('sodium-extra.json'), 'optionsof.txt': fx('optionsof.txt') });
  syncModVideo(g, { renderClouds: '"fast"', graphicsMode: 0, particles: 1 });
  expect(json(g, 'config/rubidium-options.json').quality).toMatchObject({ enable_clouds: true, cloud_quality: 'FAST', leaves_quality: 'DEFAULT', weather_quality: 'DEFAULT' });
  expect(json(g, 'config/rubidium-options.json').advanced).toEqual({ use_entity_culling: true });
  expect(json(g, 'config/sodium-options.json').quality).toEqual({ weather_quality: 'DEFAULT', leaves_quality: 'DEFAULT', enable_vignette: true });
  expect(json(g, 'config/sodium-extra-options.json').particle_settings).toEqual({ particles: true, rain_splash: true });
  expect(fs.readFileSync(path.join(g, 'optionsof.txt'), 'utf8')).toContain('ofClouds:0');
  expect(readOptions(g).graphicsPreset).toBe('"custom"');
  expect(readModVideo(g)).toEqual({ renderClouds: 'fast' });
  syncModVideo(g, { renderClouds: '"false"' });
  expect(readModVideo(g)).toEqual({ renderClouds: 'false' });
});

it('syncModVideo no crea archivos que el modpack no tiene ni toca graphicsPreset si no existe', () => {
  const g = game({ 'options.txt': fx('options-1.20.1.txt') });
  syncModVideo(g, { renderClouds: '"true"', particles: 0 });
  expect(fs.existsSync(path.join(g, 'config'))).toBe(false); expect(fs.existsSync(path.join(g, 'optionsof.txt'))).toBe(false);
  expect(readOptions(g)).not.toHaveProperty('graphicsPreset');
});

it('yosbr: sin options.txt se parte de config/yosbr/options.txt', () => {
  const g = game({ 'config/yosbr/options.txt': 'version:3465\nmaxFps:260\nguiScale:3\n' });
  expect(readOptions(g)).toMatchObject({ maxFps: '260', guiScale: '3' });
  patchOptions(g, { renderClouds: '"false"' });
  expect(fs.readFileSync(path.join(g, 'options.txt'), 'utf8')).toContain('guiScale:3');
});
