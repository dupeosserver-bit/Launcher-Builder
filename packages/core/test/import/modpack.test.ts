import { describe, it, expect } from 'vitest';
import { parseCfManifest, parseCfLoader, parseMrIndex, kindOfPath, isCachePath, optionsFromTxt, toPackVersion } from '../../src/import/modpack';

describe('CurseForge manifest', () => {
  const m = { manifestType: 'minecraftModpack', manifestVersion: 1, name: 'Pack Ajeno', version: '2.1', overrides: 'overrides',
    minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.3.0', primary: true }] },
    files: [{ projectID: 238222, fileID: 4712345, required: true }, { projectID: 1, fileID: 2, required: false }] };
  it('lee nombre, versión, MC, loader y archivos', () => {
    expect(parseCfManifest(m)).toEqual({ kind: 'curseforge', name: 'Pack Ajeno', version: '2.1', minecraft: '1.20.1',
      loader: { type: 'forge', version: '47.3.0' }, overrides: 'overrides',
      files: [{ projectId: 238222, fileId: 4712345, required: true }, { projectId: 1, fileId: 2, required: false }] });
  });
  it('loaders', () => {
    expect(parseCfLoader('neoforge-21.1.77')).toEqual({ type: 'neoforge', version: '21.1.77' });
    expect(parseCfLoader('fabric-0.15.11')).toEqual({ type: 'fabric', version: '0.15.11' });
    expect(parseCfLoader(undefined)).toEqual({ type: 'vanilla' });
    expect(() => parseCfLoader('quilt-0.20')).toThrow(/Quilt/);
    expect(parseCfLoader('neoforge-1.20.1-47.1.106')).toEqual({ type: 'neoforge', version: '47.1.106' });
  });
  it('rechaza lo que no es un modpack', () => { expect(() => parseCfManifest({ name: 'x' })).toThrow(/CurseForge/); });
});

describe('.mrpack', () => {
  const idx = { formatVersion: 1, game: 'minecraft', versionId: '5.0.0', name: 'Fabulously',
    dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.11' },
    files: [
      { path: 'mods/sodium.jar', hashes: { sha1: 'a'.repeat(40), sha512: 'x' }, downloads: ['https://cdn.modrinth.com/s.jar'], fileSize: 10, env: { client: 'required', server: 'optional' } },
      { path: 'mods/server-only.jar', hashes: { sha1: 'b'.repeat(40) }, downloads: ['https://cdn.modrinth.com/b.jar'], fileSize: 1, env: { client: 'unsupported', server: 'required' } },
    ] };
  it('lee dependencias y omite archivos solo de servidor', () => {
    expect(parseMrIndex(idx)).toEqual({ kind: 'modrinth', name: 'Fabulously', version: '5.0.0', minecraft: '1.20.1',
      loader: { type: 'fabric', version: '0.15.11' }, files: [{ path: 'mods/sodium.jar', sha1: 'a'.repeat(40), size: 10, urls: ['https://cdn.modrinth.com/s.jar'] }] });
    expect(parseMrIndex({ ...idx, dependencies: { minecraft: '1.21.1', neoforge: '21.1.77' } }).loader).toEqual({ type: 'neoforge', version: '21.1.77' });
  });
  it('rechaza rutas fuera de la carpeta del juego (zip-slip)', () => {
    expect(() => parseMrIndex({ ...idx, files: [{ ...idx.files[0], path: '../../evil.jar' }] })).toThrow(/insegura/);
    expect(() => parseMrIndex({ ...idx, files: [{ ...idx.files[0], path: 'C:/evil.jar' }] })).toThrow(/insegura/);
  });
  it('acepta NeoForge sobre 1.20.1 (artefacto net.neoforged:forge)', () => {
    expect(parseMrIndex({ ...idx, dependencies: { minecraft: '1.20.1', neoforge: '47.1.106' } }).loader).toEqual({ type: 'neoforge', version: '47.1.106' });
  });
  it('rechaza índices no válidos y Quilt', () => {
    expect(() => parseMrIndex({ game: 'minecraft' })).toThrow(/modrinth.index.json/);
    expect(() => parseMrIndex({ ...idx, dependencies: { minecraft: '1.20.1', 'quilt-loader': '0.20' } })).toThrow(/Quilt/);
  });
});

describe('utilidades', () => {
  it('isCachePath: cachés de mapas, logs y descargas fuera; configuración dentro', () => {
    for (const p of ['.map_cache/vertex.mexicanland.org/2147468593', '.bobby/x/y.mca', '.voxy/a', 'journeymap/data/mp/x.png', 'xaero/world-map/a.zip',
      'XaeroWaypoints_BACKUP240807/w.txt', 'downloads/a.bin', 'essential/libs/x.jar', 'logs/latest.log', 'command_history.txt', 'usercache.json', 'SHADER_DUMP.txt'])
      expect([p, isCachePath(p)]).toEqual([p, true]);
    for (const p of ['config/xaerominimap.txt', 'journeymap/config/5.0/core.json', 'kubejs/server_scripts/a.js', 'servers.dat', 'options.txt',
      'fancymenu_data/x.json', 'saves/Lobby/level.dat', 'icon.png'])
      expect([p, isCachePath(p)]).toEqual([p, false]);
  });
  it('kindOfPath', () => {
    expect(['mods/a.jar', 'resourcepacks/r.zip', 'shaderpacks/s.zip', 'options.txt', 'config/a.toml', 'mods/sub/a.jar', 'resourcepacks/carpeta/pack.mcmeta', 'mods/a.jar.disabled']
      .map(kindOfPath)).toEqual(['mods', 'resourcepacks', 'shaderpacks', 'options', 'override', 'override', 'override', 'override']);
  });
  it('optionsFromTxt separa keybinds y omite version', () => {
    expect(optionsFromTxt('version:3465\nrenderDistance:7\nkey_key.jump:key.keyboard.space\nresourcePacks:["vanilla","file/x.zip"]\n'))
      .toEqual({ renderDistance: '7', resourcePacks: '["vanilla","file/x.zip"]', keybinds: { 'key_key.jump': 'key.keyboard.space' } });
  });
  it('toPackVersion', () => {
    expect(['1.2.3', '2.1', 'v3', '1.0.0-beta.2', ''].map(toPackVersion)).toEqual(['1.2.3', '2.1.0', '3.0.0', '1.0.0', '1.0.0']);
  });
});
