import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { applyOptions, ensureOptionsVersion, parseOptions } from '../../src/options/applyOptions';
import { knownDataVersion, minecraftDataVersion } from '../../src/options/dataVersion';
import { parsePack } from '../../src/pack/schema';

// Sin «version:», Minecraft cree que options.txt es de antes de 1.13: OptionsKeyLwjgl3Fix hace parseInt de
// «key.keyboard.h», truena y el juego descarta TODO el archivo (teclas, resource packs, guiScale…).
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'José opts-ver-'));
const pack = (extra: object = {}) => parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.0.0',
  minecraft: '1.20.1', loader: { type: 'forge', version: '47.4.10' }, memory: { minMb: 1024, maxMb: 2048 },
  options: { guiScale: 3, resourcePacks: '["vanilla","file/xali\\u0027s Pack.zip"]', keybinds: { 'key_key.casinomx.ayuda': 'key.keyboard.j' } },
  ...extra });
const read = (d: string) => fs.readFileSync(path.join(d, 'options.txt'), 'utf8');

describe('version de options.txt', () => {
  it('instalación nueva: escribe version (DataVersion de 1.20.1 = 3465) en la primera línea', () => {
    const d = dir(); applyOptions(pack(), d, 'firstInstall');
    expect(read(d).split('\n')[0]).toBe('version:3465');
    expect(parseOptions(read(d)).get('key_key.casinomx.ayuda')).toBe('key.keyboard.j');
  });
  it('actualización (everyUpdate) de un options.txt sin version: la agrega', () => {
    const d = dir(); fs.writeFileSync(path.join(d, 'options.txt'), 'guiScale:2\nkey_key.drop:key.keyboard.q\n');
    applyOptions(pack({ optionsPolicy: 'everyUpdate' }), d, 'update');
    expect(parseOptions(read(d)).get('version')).toBe('3465');
  });
  it('conserva la version que ya trae el archivo del jugador', () => {
    const d = dir(); fs.writeFileSync(path.join(d, 'options.txt'), 'version:3463\nguiScale:2\n');
    applyOptions(pack(), d, 'firstInstall');
    expect(parseOptions(read(d)).get('version')).toBe('3463');
  });
  it('usa la del client.jar instalado (version.json → world_version) antes que la tabla', () => {
    const d = dir(); const jar = path.join(d, 'versions', '1.20.1', '1.20.1.jar'); fs.mkdirSync(path.dirname(jar), { recursive: true });
    const z = new AdmZip(); z.addFile('version.json', Buffer.from(JSON.stringify({ id: '1.20.1', world_version: 3999 }))); z.writeZip(jar);
    expect(minecraftDataVersion(d, '1.20.1')).toBe(3999);
    applyOptions(pack(), d, 'firstInstall');
    expect(parseOptions(read(d)).get('version')).toBe('3999');
  });
  it('tabla: versiones conocidas exactas, otras toman la conocida anterior, antes de 1.13 nada', () => {
    expect(knownDataVersion('1.20.1')).toBe(3465);
    expect(knownDataVersion('1.21.1')).toBe(3955);
    expect(knownDataVersion('1.20.2')).toBe(3465);   // entre 1.20.1 y 1.20.4: la de 1.20.1 (menor = seguro)
    expect(knownDataVersion('26.1')).toBe(4786);
    expect(knownDataVersion('1.12.2')).toBeUndefined();
    expect(knownDataVersion('25w14a')).toBeUndefined();
  });
  it('ensureOptionsVersion repara una instalación vieja sin tocar nada más (y sin crear el archivo)', () => {
    const d = dir(); ensureOptionsVersion(d, '1.20.1'); expect(fs.existsSync(path.join(d, 'options.txt'))).toBe(false);
    fs.writeFileSync(path.join(d, 'options.txt'), 'guiScale:2\nkey_key.drop:key.keyboard.k\n');
    ensureOptionsVersion(d, '1.20.1');
    expect(read(d)).toBe('version:3465\nguiScale:2\nkey_key.drop:key.keyboard.k\n');
  });
  it('Minecraft sin version conocida (1.12.2): no inventa una', () => {
    const d = dir(); applyOptions(pack({ minecraft: '1.12.2' }), d, 'firstInstall');
    expect(parseOptions(read(d)).has('version')).toBe(false);
  });
});
