import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { InstanceStore } from '../src/main/instances';
import { importModpack, importFolder, detectInstanceMeta, type ImportDeps } from '../src/main/importer';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const zipOf = (files: Record<string, string>, name: string) => {
  const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v));
  const f = path.join(tmp('lp-zip-'), name); z.writeZip(f); return f;
};
const noMr: ImportDeps['modrinth'] = { byHashes: async () => ({}) };

describe('importModpack', () => {
  it('CurseForge: loader, versión, mods/packs por API, overrides, options y avisos', async () => {
    const file = zipOf({
      'manifest.json': JSON.stringify({ manifestType: 'minecraftModpack', manifestVersion: 1, name: 'Pack Ajeno', version: '2.1', overrides: 'overrides',
        minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.3.0', primary: true }] },
        files: [{ projectID: 1, fileID: 10, required: true }, { projectID: 2, fileID: 20, required: true }, { projectID: 3, fileID: 30, required: false }, { projectID: 4, fileID: 40, required: true }] }),
      'overrides/config/a.toml': 'a=1', 'overrides/mods/local.jar': 'JAR', 'overrides/kubejs/s.js': '//',
      'overrides/options.txt': 'renderDistance:7\nkey_key.jump:key.keyboard.space\n',
    }, 'ajeno.zip');
    const cf = { filesByIds: async (ids: number[]) => [
        { id: 10, modId: 1, fileName: 'jei.jar', downloadUrl: 'https://edge.forgecdn.net/files/10/jei.jar', fileDate: '', releaseType: 1, hashes: [{ algo: 1, value: 'a'.repeat(40) }] },
        { id: 20, modId: 2, fileName: 'faithful.zip', downloadUrl: null, fileDate: '', releaseType: 1, hashes: [{ algo: 1, value: 'b'.repeat(40) }] },
      ].filter(f => ids.includes(f.id)),
      modsByIds: async () => [{ id: 1, classId: 6 }, { id: 2, classId: 12 }] } as any;
    const s = new InstanceStore(tmp('lp-imp-'));
    const r = await importModpack(s, file, { modrinth: noMr, curseforge: () => cf });
    const { draft } = s.load(r.id);
    expect([draft.name, draft.minecraft, draft.packVersion]).toEqual(['Pack Ajeno', '1.20.1', '2.1.0']);
    expect(draft.loader).toEqual({ type: 'forge', version: '47.3.0' });
    expect(draft.mods.map(m => [m.source, m.file])).toEqual([['curseforge', 'mods/jei.jar'], ['embedded', 'mods/local.jar']]);
    expect(draft.resourcePacks).toEqual([{ source: 'curseforge', projectId: 2, fileId: 20, file: 'resourcepacks/faithful.zip', url: null, sha1: 'b'.repeat(40) }]);
    expect(draft.overrides.map(o => o.path)).toEqual(['config/a.toml', 'kubejs/s.js']);
    expect(draft.options).toMatchObject({ renderDistance: '7', keybinds: { 'key_key.jump': 'key.keyboard.space' } });
    expect(draft.memory.maxMb).toBe(4096);
    expect(r.warnings.join('\n')).toMatch(/faithful.zip.*a mano/);
    expect(r.warnings.join('\n')).toMatch(/archivo 40/);
  });

  it('.mrpack: Modrinth por hash, el resto se descarga a overrides; client-overrides gana', async () => {
    const file = zipOf({
      'modrinth.index.json': JSON.stringify({ formatVersion: 1, game: 'minecraft', versionId: '5.0.0', name: 'Fabu',
        dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.11' },
        files: [{ path: 'mods/sodium.jar', hashes: { sha1: 'a'.repeat(40) }, downloads: ['https://cdn.modrinth.com/sodium.jar'], fileSize: 1 },
          { path: 'config/extra.json', hashes: { sha1: 'c'.repeat(40) }, downloads: ['https://github.com/x/extra.json'], fileSize: 1 }] }),
      'overrides/config/b.toml': 'base', 'client-overrides/config/b.toml': 'cliente',
    }, 'fabu.mrpack');
    const deps: ImportDeps = {
      modrinth: { byHashes: async () => ({ ['a'.repeat(40)]: { projectId: 'AANobbMI', versionId: 'V1', url: 'https://cdn.modrinth.com/sodium.jar' } }) },
      curseforge: () => { throw new Error('no debería usarse'); },
      download: async (_u, dest) => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, '{}'); } };
    const s = new InstanceStore(tmp('lp-imp-'));
    const { id } = await importModpack(s, file, deps);
    const { draft } = s.load(id);
    expect(draft.mods).toEqual([{ source: 'modrinth', projectId: 'AANobbMI', versionId: 'V1', file: 'mods/sodium.jar', url: 'https://cdn.modrinth.com/sodium.jar', sha1: 'a'.repeat(40) }]);
    expect(draft.overrides.map(o => o.path)).toEqual(['config/b.toml', 'config/extra.json']);
    expect(fs.readFileSync(path.join(s.packDir(id), 'overrides', 'config', 'b.toml'), 'utf8')).toBe('cliente');
  });

  it('archivo que no es modpack o falta la key → error y no deja instancia a medias', async () => {
    const s = new InstanceStore(tmp('lp-imp-'));
    await expect(importModpack(s, zipOf({ 'hola.txt': 'x' }, 'x.zip'), { modrinth: noMr, curseforge: () => ({}) as any })).rejects.toThrow(/No es un modpack/);
    const cfZip = zipOf({ 'manifest.json': JSON.stringify({ manifestType: 'minecraftModpack', name: 'Y', minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.3.0' }] }, files: [{ projectID: 1, fileID: 1 }] }) }, 'y.zip');
    await expect(importModpack(s, cfZip, { modrinth: noMr, curseforge: () => { throw new Error('Falta la key de CurseForge: añádela en Ajustes.'); } })).rejects.toThrow(/key/);
    expect(s.list()).toEqual([]);
  });
});

describe('importFolder (modpack propio en una carpeta)', () => {
  const put = (root: string, files: Record<string, string>) => { for (const [k, v] of Object.entries(files)) { const p = path.join(root, k); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } };
  it('instancia de Prism: usa minecraft/, detecta versión y loader y no copia mundos ni logs', async () => {
    const inst = tmp('lp-prism-');
    put(inst, { 'mmc-pack.json': JSON.stringify({ components: [{ uid: 'net.minecraft', version: '1.20.1' }, { uid: 'net.fabricmc.fabric-loader', version: '0.15.11' }] }),
      'minecraft/mods/a.jar': 'A', 'minecraft/resourcepacks/r.zip': 'R', 'minecraft/config/x.json': '{}', 'minecraft/options.txt': 'fov:0.5',
      'minecraft/saves/mundo/level.dat': 'L', 'minecraft/logs/latest.log': 'log', 'minecraft/screenshots/s.png': 'P' });
    const store = new InstanceStore(tmp('lp-root-')); const id = store.create('Mio');
    const r = await importFolder(store, id, inst);
    expect(r.meta).toEqual({ minecraft: '1.20.1', loader: { type: 'fabric', version: '0.15.11' } });
    const d = store.load(id).draft;
    expect(d.minecraft).toBe('1.20.1'); expect(d.loader).toEqual({ type: 'fabric', version: '0.15.11' });
    expect(d.mods.map(m => m.file)).toEqual(['mods/a.jar']); expect(d.resourcePacks.map(m => m.file)).toEqual(['resourcepacks/r.zip']);
    expect(d.overrides.map(o => o.path)).toEqual(['config/x.json']);
  });
  it('CurseForge (minecraftinstance.json) y carpeta sin contenido', async () => {
    const cf = tmp('lp-cfi-'); put(cf, { 'minecraftinstance.json': JSON.stringify({ gameVersion: '1.20.1', baseModLoader: { name: 'fabric-0.15.0-1.20.1' } }) });
    expect(detectInstanceMeta(cf)).toEqual({ minecraft: '1.20.1', loader: { type: 'fabric', version: '0.15.0' } });
    const store = new InstanceStore(tmp('lp-root-')); const id = store.create('X');
    await expect(importFolder(store, id, cf)).rejects.toThrow(/no tiene mods/);
  });
});
