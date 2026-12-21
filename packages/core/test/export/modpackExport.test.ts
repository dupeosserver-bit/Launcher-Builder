import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { exportModpack } from '../../src/export/modpackExport';
import { parseCfManifest, parseMrIndex } from '../../src/import/modpack';

const sha1 = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

function makePack() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-mp-'));
  fs.mkdirSync(path.join(dir, 'mods')); fs.writeFileSync(path.join(dir, 'mods/own.jar'), 'OWN');
  fs.mkdirSync(path.join(dir, 'overrides/config/jei'), { recursive: true }); fs.writeFileSync(path.join(dir, 'overrides/config/jei/jei.toml'), 'a=1');
  fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify({
    schema: 1, id: 'serie', name: 'Serie', packVersion: '1.2.3', minecraft: '1.20.1', loader: { type: 'fabric', version: '0.15.11' },
    memory: { minMb: 2048, maxMb: 4096 },
    mods: [
      { source: 'embedded', file: 'mods/own.jar', sha1: sha1('OWN') },
      { source: 'modrinth', projectId: 'P', versionId: 'V', file: 'mods/sodium.jar', url: 'https://cdn.modrinth.com/sodium.jar', sha1: sha1('SODIUM') },
      { source: 'curseforge', projectId: 10, fileId: 20, file: 'mods/cf.jar', url: 'https://edge.forgecdn.net/cf.jar', sha1: sha1('CF') },
      { source: 'curseforge', projectId: 11, fileId: 21, file: 'mods/locked.jar', url: null, sha1: sha1('LOCKED') },
    ],
    shaderPacks: [{ source: 'modrinth', projectId: 'S', versionId: 'SV', file: 'shaderpacks/bsl.zip', url: 'https://cdn.modrinth.com/bsl.zip', sha1: sha1('BSL') }],
    overrides: [{ path: 'config/jei/jei.toml', sha1: sha1('a=1') }],
    options: { keybinds: { 'key_key.jump': 'key.keyboard.j' }, maxFps: 144 },
    modConfigs: { 'sodium-options.json': { quality: {} } },
  }));
  return dir;
}
const BODY: Record<string, string> = { 'sodium.jar': 'SODIUM', 'cf.jar': 'CF', 'bsl.zip': 'BSL' };
const fetchFile = async (url: string, dest: string) => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, BODY[url.split('/').pop()!]); };

describe('exportModpack', () => {
  it('.mrpack: descargables en el índice, el resto en overrides/', async () => {
    const dir = makePack(); const out = path.join(dir, 'out.mrpack');
    const r = await exportModpack('mrpack', dir, out, { fetchFile });
    const zip = new AdmZip(out); const raw = JSON.parse(zip.readAsText('modrinth.index.json'));
    const idx = parseMrIndex(raw);   // lo que lee nuestro propio importador
    expect(idx.loader).toEqual({ type: 'fabric', version: '0.15.11' });
    expect(idx.files.map(f => f.path).sort()).toEqual(['mods/cf.jar', 'mods/sodium.jar', 'shaderpacks/bsl.zip']);
    expect(raw.files[0].hashes.sha512).toMatch(/^[a-f0-9]{128}$/);
    expect(raw.files.find((f: any) => f.path === 'shaderpacks/bsl.zip').env.server).toBe('unsupported');
    expect(zip.readAsText('overrides/mods/own.jar')).toBe('OWN');
    expect(zip.readAsText('overrides/config/jei/jei.toml')).toBe('a=1');
    expect(zip.readAsText('overrides/config/sodium-options.json')).toContain('quality');
    expect(zip.readAsText('overrides/options.txt')).toBe('maxFps:144\nkey_key.jump:key.keyboard.j\n');
    expect(r.warnings).toHaveLength(1); expect(r.warnings[0]).toContain('locked.jar');
  });

  it('.zip de CurseForge: manifest + overrides/', async () => {
    const dir = makePack(); const out = path.join(dir, 'out.zip');
    await exportModpack('curseforge', dir, out, { fetchFile });
    const zip = new AdmZip(out); const m = parseCfManifest(JSON.parse(zip.readAsText('manifest.json')));
    expect(m.loader).toEqual({ type: 'fabric', version: '0.15.11' }); expect(m.minecraft).toBe('1.20.1');
    expect(m.files).toEqual([{ projectId: 10, fileId: 20, required: true }, { projectId: 11, fileId: 21, required: true }]);
    expect(zip.readAsText('overrides/mods/sodium.jar')).toBe('SODIUM');
    expect(zip.readAsText('overrides/mods/own.jar')).toBe('OWN');
    expect(zip.readAsText('overrides/shaderpacks/bsl.zip')).toBe('BSL');
    expect(zip.readAsText('overrides/options.txt')).toContain('maxFps:144');
    expect(zip.getEntry('overrides/mods/cf.jar')).toBeNull();
  });
});
