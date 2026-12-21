import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { readModMeta, versionInRange, checkModCompat } from '../../src/mods/modCompat';

const jar = (files: Record<string, string>) => {
  const z = new AdmZip(); for (const [n, c] of Object.entries(files)) z.addFile(n, Buffer.from(c));
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-jar-')), 'm.jar'); z.writeZip(p); return p;
};

describe('compatibilidad de mods sueltos', () => {
  it('rangos de Fabric', () => {
    expect(versionInRange('1.20.1', '>=1.20 <1.21')).toBe(true); expect(versionInRange('1.21', '>=1.20 <1.21')).toBe(false);
    expect(versionInRange('1.20.4', '1.20.x')).toBe(true); expect(versionInRange('1.19.2', '1.20.x')).toBe(false);
    expect(versionInRange('1.20.3', '~1.20.1')).toBe(true); expect(versionInRange('1.21', '~1.20.1')).toBe(false);
    expect(versionInRange('1.18.2', '1.18.2 || 1.19')).toBe(true); expect(versionInRange('1.20.1', '*')).toBe(true);
    expect(versionInRange('1.20.1', '1.20.2')).toBe(false); expect(versionInRange('1.20.1', '>=1.20-alpha.1')).toBe(true);
  });
  it('rangos de Forge/NeoForge', () => {
    expect(versionInRange('1.20.1', '[1.20.1,1.21)')).toBe(true); expect(versionInRange('1.21', '[1.20.1,1.21)')).toBe(false);
    expect(versionInRange('1.20', '(1.20,)')).toBe(false); expect(versionInRange('1.21.4', '[1.20,)')).toBe(true);
    expect(versionInRange('1.20.1', '[1.20.1]')).toBe(true); expect(versionInRange('1.19', '[1.18,1.18.2],[1.20,)')).toBe(false);
    expect(versionInRange('1.20.1', 'algo raro')).toBe(true);
  });
  it('lee el jar y decide', () => {
    const fab = readModMeta(jar({ 'fabric.mod.json': JSON.stringify({ id: 'x', depends: { minecraft: '~1.20' } }) }));
    expect(fab).toEqual({ loaders: ['fabric'], minecraft: '~1.20' });
    expect(checkModCompat(fab, '1.20.1', 'forge')).toBe('loader');
    expect(checkModCompat(fab, '1.19.2', 'fabric')).toBe('version');
    expect(checkModCompat(fab, '1.20.1', 'fabric')).toBeNull();
    const forge = readModMeta(jar({ 'META-INF/mods.toml': 'modLoader="javafml"\n[[dependencies.x]]\nmodId="forge"\nversionRange="[47,)"\n[[dependencies.x]]\nmodId="minecraft"\nmandatory=true\nversionRange="[1.20.1,1.21)"\n' }));
    expect(forge).toEqual({ loaders: ['forge'], minecraft: '[1.20.1,1.21)' });
    expect(checkModCompat(forge, '1.20.1', 'neoforge')).toBeNull();   // NeoForge 1.20.1 carga mods de Forge
    expect(checkModCompat(forge, '1.21.1', 'neoforge')).toBe('loader');
    expect(checkModCompat(readModMeta(jar({ 'a.txt': 'x' })), '1.20.1', 'forge')).toBeNull();   // sin datos: no se avisa
  });
});
