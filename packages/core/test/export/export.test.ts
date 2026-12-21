import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { exportLauncher, fillEmbeddedSha1 } from '../../src/export/exportLauncher';
import { readPayload } from '../../src/payload/payload';

function setup(sha?: string) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'exp-')); const pack = path.join(d, 'pack');
  fs.mkdirSync(path.join(pack, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(pack, 'mods', 'a.jar'), 'jar');
  const real = crypto.createHash('sha1').update('jar').digest('hex');
  fs.writeFileSync(path.join(pack, 'pack.json'), JSON.stringify({ schema: 1, id: 'mi-serie', name: 'Mi Serie',
    packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'forge', version: '47.3.0' },
    memory: { minMb: 1024, maxMb: 4096 }, mods: [{ source: 'embedded', file: 'mods/a.jar', sha1: sha ?? real }] }));
  fs.writeFileSync(path.join(d, 'template.exe'), 'MZtemplate');
  return { d, pack, real };
}

describe('exportLauncher', () => {
  it('genera exe con payload', async () => {
    const { d, pack } = setup(); const out = path.join(d, 'MiSerie.exe');
    const p = await exportLauncher(path.join(d, 'template.exe'), pack, out);
    expect(p.id).toBe('mi-serie'); expect(readPayload(out)).not.toBeNull();
  });
  it('falla si el sha1 de un embebido no coincide', async () => {
    const { d, pack } = setup('0'.repeat(40));
    await expect(exportLauncher(path.join(d, 'template.exe'), pack, path.join(d, 'o.exe'))).rejects.toThrow(/a\.jar/);
  });
  it('fillEmbeddedSha1 corrige los sha1', async () => {
    const { pack, real } = setup('0'.repeat(40)); await fillEmbeddedSha1(pack);
    expect(JSON.parse(fs.readFileSync(path.join(pack, 'pack.json'), 'utf8')).mods[0].sha1).toBe(real);
  });
  it('falla si falta un embebido', async () => {
    const { d, pack } = setup(); fs.rmSync(path.join(pack, 'mods', 'a.jar'));
    await expect(exportLauncher(path.join(d, 'template.exe'), pack, path.join(d, 'o.exe'))).rejects.toThrow(/no existe/);
  });
  it('fillEmbeddedSha1 rellena el sha1 de los overrides y exportLauncher exige que existan', async () => {
    const { d, pack } = setup();
    fs.mkdirSync(path.join(pack, 'overrides', 'config'), { recursive: true });
    fs.writeFileSync(path.join(pack, 'overrides', 'config', 'a.toml'), 'x=1');
    const pj = path.join(pack, 'pack.json'); const j = JSON.parse(fs.readFileSync(pj, 'utf8'));
    j.overrides = [{ path: 'config/a.toml', sha1: '0'.repeat(40) }]; fs.writeFileSync(pj, JSON.stringify(j));
    await fillEmbeddedSha1(pack);
    expect(JSON.parse(fs.readFileSync(pj, 'utf8')).overrides[0].sha1).toBe(crypto.createHash('sha1').update('x=1').digest('hex'));
    fs.rmSync(path.join(pack, 'overrides', 'config', 'a.toml'));
    await expect(exportLauncher(path.join(d, 'template.exe'), pack, path.join(d, 'o.exe'))).rejects.toThrow(/overrides\/config\/a.toml/);
  });
});
