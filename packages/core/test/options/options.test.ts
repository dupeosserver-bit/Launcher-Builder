import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { parseOptions, serializeOptions, applyOptions, readKeybinds, writeKeybinds } from '../../src/options/applyOptions';
import { parsePack } from '../../src/pack/schema';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'José López opts-'));
const pack = (extra: object = {}) => parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.0.0',
  minecraft: '1.20.1', loader: { type: 'forge', version: '47.3.0' }, memory: { minMb: 1024, maxMb: 2048 },
  options: { renderDistance: 12, fancy: true, keybinds: { 'key_key.inventory': 'key.keyboard.e' } },
  modConfigs: { 'sodium-options.json': { quality: { weather_quality: 'FAST' } } }, ...extra });
const read = (d: string) => parseOptions(fs.readFileSync(path.join(d, 'options.txt'), 'utf8'));

describe('options', () => {
  it('parse/serialize conserva valores con dos puntos', () => {
    const m = parseOptions('lang:es_mx\nlastServer:play.x.net:25565\n');
    expect(m.get('lastServer')).toBe('play.x.net:25565');
    expect(serializeOptions(m)).toBe('lang:es_mx\nlastServer:play.x.net:25565\n');
  });
  it('firstInstall escribe opciones, teclas y config de mods', () => {
    const d = dir(); applyOptions(pack(), d, 'firstInstall');
    const m = read(d);
    expect(m.get('renderDistance')).toBe('12'); expect(m.get('fancy')).toBe('true');
    expect(m.get('key_key.inventory')).toBe('key.keyboard.e');
    const cfg = JSON.parse(fs.readFileSync(path.join(d, 'config', 'sodium-options.json'), 'utf8'));
    expect(cfg.quality.weather_quality).toBe('FAST');
  });
  it('update con policy firstInstall no toca nada (solo agrega la version si falta)', () => {
    const d = dir(); fs.writeFileSync(path.join(d, 'options.txt'), 'renderDistance:4\n');
    applyOptions(pack(), d, 'update');
    expect(fs.readFileSync(path.join(d, 'options.txt'), 'utf8')).toBe('version:3465\nrenderDistance:4\n');
    applyOptions(pack(), d, 'update');
    expect(fs.readFileSync(path.join(d, 'options.txt'), 'utf8')).toBe('version:3465\nrenderDistance:4\n');
  });
  it('update con everyUpdate respeta las teclas del jugador', () => {
    const d = dir(); fs.writeFileSync(path.join(d, 'options.txt'), 'renderDistance:4\nkey_key.inventory:key.keyboard.i\n');
    applyOptions(pack({ optionsPolicy: 'everyUpdate' }), d, 'update');
    expect(read(d).get('renderDistance')).toBe('12');
    expect(read(d).get('key_key.inventory')).toBe('key.keyboard.i');
  });
  it('readKeybinds/writeKeybinds conservan el resto', () => {
    const d = dir(); fs.writeFileSync(path.join(d, 'options.txt'), 'fov:0.5\nkey_key.jump:key.keyboard.space\n');
    writeKeybinds(d, { 'key_key.jump': 'key.keyboard.j' });
    expect(readKeybinds(d)).toEqual({ 'key_key.jump': 'key.keyboard.j' });
    expect(read(d).get('fov')).toBe('0.5');
  });
  it('rechaza modConfigs con ruta insegura', () => {
    expect(() => applyOptions(pack({ modConfigs: { '../x.json': {} } }), dir(), 'firstInstall')).toThrow(/insegura/);
  });
});
