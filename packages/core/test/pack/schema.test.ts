import { describe, it, expect } from 'vitest';
import { parsePack } from '../../src/pack/schema';

const base = {
  schema: 1, id: 'mi-serie', name: 'Mi Serie', packVersion: '1.0.0',
  minecraft: '1.20.1', loader: { type: 'forge', version: '47.3.0' },
  memory: { minMb: 2048, maxMb: 8192 },
};

describe('parsePack', () => {
  it('acepta un pack mínimo y rellena defaults', () => {
    const p = parsePack(base);
    expect(p.mods).toEqual([]);
    expect(p.optionsPolicy).toBe('firstInstall');
    expect(p.launcherUi.enabled).toBe(true);
    expect(p.updateUrl).toBeNull();
  });
  it('versión del pack con más o menos segmentos', () => {
    for (const v of ['2', '2.0', '0.1.0', '1.0.1.2']) expect(parsePack({ ...base, packVersion: v }).packVersion).toBe(v);
    for (const v of ['1.', 'a.b', '1..2', '', '1.2.3.4.5.6.7']) expect(() => parsePack({ ...base, packVersion: v })).toThrow();
  });
  it('rechaza mods en vanilla', () => {
    expect(() => parsePack({ ...base, loader: { type: 'vanilla' },
      mods: [{ source: 'embedded', file: 'mods/a.jar', sha1: 'a'.repeat(40) }] })).toThrow(/vanilla/i);
  });
  it('rechaza id con caracteres inválidos', () => {
    expect(() => parsePack({ ...base, id: 'Mi Serie!' })).toThrow();
  });
  it('rechaza maxMb < minMb', () => {
    expect(() => parsePack({ ...base, memory: { minMb: 8192, maxMb: 2048 } })).toThrow(/memoria/i);
  });
  it('acepta url null en curseforge', () => {
    const p = parsePack({ ...base, mods: [{ source: 'curseforge', projectId: 1, fileId: 2,
      file: 'mods/jei.jar', url: null, sha1: 'b'.repeat(40) }] });
    expect(p.mods[0].source).toBe('curseforge');
  });
  it('defaults de overrides, performance e icono', () => {
    const p = parsePack(base);
    expect(p.overrides).toEqual([]);
    expect(p.performance).toEqual({ defaultTier: null, playerCanChoose: false, autoLowEnd: true });
    expect(p.launcherUi.icon).toBeUndefined();
    const q = parsePack({ ...base, overrides: [{ path: 'config/a.toml', sha1: 'c'.repeat(40) }],
      performance: { defaultTier: 'low', playerCanChoose: true }, launcherUi: { icon: 'branding/icon.png' } });
    expect(q.overrides[0].path).toBe('config/a.toml'); expect(q.performance.defaultTier).toBe('low');
    expect(q.launcherUi.icon).toBe('branding/icon.png');
  });
  it('rechaza una gama desconocida', () => {
    expect(() => parsePack({ ...base, performance: { defaultTier: 'ultra' } })).toThrow();
  });
});
