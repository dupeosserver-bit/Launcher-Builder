import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { planPackFiles, isConfigPath, shouldCopyOverride, filesToRemove } from '../../src/install/packFiles';
import { withRetries } from '../../src/install/installPack';

describe('withRetries', () => {
  it('reintenta hasta tener éxito', async () => {
    let n = 0;
    expect(await withRetries(async () => { if (++n < 3) throw new Error('corte'); return 'ok'; })).toBe('ok');
    expect(n).toBe(3);
  });
  it('propaga el último error tras agotar intentos', async () => {
    let n = 0;
    await expect(withRetries(async () => { n++; throw new Error(`fallo ${n}`); }, 2)).rejects.toThrow('fallo 2');
  });
});
import { parsePack } from '../../src/pack/schema';

const s = (c: string) => c.repeat(40);
const pack = parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.0.0', minecraft: '1.20.1',
  loader: { type: 'forge', version: '47.3.0' }, memory: { minMb: 1024, maxMb: 2048 },
  mods: [
    { source: 'embedded', file: 'mods/mio.jar', sha1: s('a') },
    { source: 'modrinth', projectId: 'p', versionId: 'v', file: 'sodium.jar', url: 'https://cdn.modrinth.com/x/sodium.jar', sha1: s('b') },
    { source: 'curseforge', projectId: 238222, fileId: 99, file: 'jei.jar', url: null, sha1: s('c') },
  ],
  resourcePacks: [{ source: 'embedded', file: 'resourcepacks/rp.zip', sha1: s('d') }],
  overrides: [{ path: 'config/jei/jei-client.ini', sha1: s('e') }, { path: 'kubejs/startup.js', sha1: s('f') }] });

describe('planPackFiles', () => {
  const g = path.resolve('C:/Users/José López/AppData/Roaming/x1/game');
  const p = path.resolve('C:/Users/José López/AppData/Roaming/x1/.payload');
  const plan = planPackFiles(pack, g, p);
  it('copia embebidos a su carpeta', () => {
    expect(plan.copy).toContainEqual({ from: path.join(p, 'mods', 'mio.jar'), to: path.join(g, 'mods', 'mio.jar') });
    expect(plan.copy).toContainEqual({ from: path.join(p, 'resourcepacks', 'rp.zip'), to: path.join(g, 'resourcepacks', 'rp.zip') });
  });
  it('descarga los que tienen url', () => {
    expect(plan.download).toEqual([{ url: 'https://cdn.modrinth.com/x/sodium.jar', to: path.join(g, 'mods', 'sodium.jar'), sha1: s('b') }]);
  });
  it('curseforge sin url va a manual con enlace y carpeta', () => {
    expect(plan.manual).toEqual([{ file: 'jei.jar', folder: 'mods', projectId: 238222, fileId: 99,
      pageUrl: 'https://www.curseforge.com/projects/238222' }]);
  });
  it('overrides se copian desde overrides/ a la raíz del juego', () => {
    expect(plan.overrides).toEqual([
      { from: path.join(p, 'overrides', 'config', 'jei', 'jei-client.ini'), to: path.join(g, 'config', 'jei', 'jei-client.ini'), config: true },
      { from: path.join(p, 'overrides', 'kubejs', 'startup.js'), to: path.join(g, 'kubejs', 'startup.js'), config: false },
    ]);
  });
  it('override con ruta insegura se rechaza', () => {
    expect(() => planPackFiles({ ...pack, overrides: [{ path: '../evil.txt', sha1: s('a') }] }, g, p)).toThrow(/insegura/);
  });
  it('filesToRemove no borra configs del jugador con firstInstall', () => {
    const prevFiles = [path.join(g, 'mods', 'viejo.jar'), path.join(g, 'config', 'quitada.toml'), path.join(g, 'kubejs', 'x.js'), path.join(g, 'mods', 'sigue.jar')];
    const wanted = [path.join(g, 'mods', 'sigue.jar')];
    expect(filesToRemove(prevFiles, wanted, g, 'firstInstall')).toEqual([path.join(g, 'mods', 'viejo.jar'), path.join(g, 'kubejs', 'x.js')]);
    expect(filesToRemove(prevFiles, wanted, g, 'everyUpdate')).toEqual([path.join(g, 'mods', 'viejo.jar'), path.join(g, 'config', 'quitada.toml'), path.join(g, 'kubejs', 'x.js')]);
  });
  it('isConfigPath y política de copia', () => {
    expect([isConfigPath('config/a.toml'), isConfigPath('defaultconfigs/b.toml'), isConfigPath('kubejs/x.js')]).toEqual([true, true, false]);
    const cfg = { config: true }, other = { config: false };
    expect(shouldCopyOverride(other, 'update', 'firstInstall', true)).toBe(true);
    expect(shouldCopyOverride(cfg, 'firstInstall', 'firstInstall', true)).toBe(true);
    expect(shouldCopyOverride(cfg, 'update', 'firstInstall', true)).toBe(false);
    expect(shouldCopyOverride(cfg, 'update', 'firstInstall', false)).toBe(true);
    expect(shouldCopyOverride(cfg, 'update', 'everyUpdate', true)).toBe(true);
  });
  it('rechaza embebido con ruta insegura', () => {
    const bad = { ...pack, mods: [{ source: 'embedded' as const, file: '../../x.jar', sha1: s('a') }] };
    expect(() => planPackFiles(bad, g, p)).toThrow(/insegura/);
  });
});
