import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { builderDirs, ensureDirs, legacyUserDataDirs, migrateUserData } from '../src/main/dirs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lp-dirs-'));

describe('carpetas del Builder', () => {
  it('todas cuelgan de la raíz LauncherBuilder', () => {
    const root = path.join(tmp(), 'LauncherBuilder'); const d = builderDirs(root);
    for (const p of Object.values(d)) expect(p.startsWith(root)).toBe(true);
    ensureDirs(d); expect(fs.existsSync(d.drafts) && fs.existsSync(d.exports) && fs.existsSync(d.cache)).toBe(true);
  });
  it('migra Local Storage de la primera carpeta antigua y no pisa la nueva', () => {
    const a = tmp(), b = tmp(), nu = path.join(tmp(), 'app');
    fs.mkdirSync(path.join(b, 'Local Storage')); fs.writeFileSync(path.join(b, 'Local Storage', 'x.log'), 'tema');
    expect(migrateUserData([a, b], nu)).toBe(b);
    expect(fs.readFileSync(path.join(nu, 'Local Storage', 'x.log'), 'utf8')).toBe('tema');
    fs.writeFileSync(path.join(b, 'Local Storage', 'x.log'), 'otro');
    expect(migrateUserData([b], nu)).toBeNull();
    expect(fs.readFileSync(path.join(nu, 'Local Storage', 'x.log'), 'utf8')).toBe('tema');
  });
  it('con LB_DATA_DIR no copia el Local Storage del Chromium real', () => {
    const real = tmp(); fs.mkdirSync(path.join(real, 'Local Storage')); const nu = path.join(tmp(), 'app');
    expect(legacyUserDataDirs('C:/pruebas', real, tmp())).toEqual([]);
    expect(migrateUserData(legacyUserDataDirs('C:/pruebas', real, tmp()), nu)).toBeNull();
    expect(fs.existsSync(path.join(nu, 'Local Storage'))).toBe(false);
    expect(legacyUserDataDirs(undefined, real, 'C:/AppData')).toEqual([real, path.join('C:/AppData', 'Launcher Builder')]);
  });
});
