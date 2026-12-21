import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { safeFileName, installPaths, uninstallRegArgs, icoFromPng, needsInstall } from '../../src/install/selfInstall';

const dirs = { localAppData: 'C:/Users/José/AppData/Local', desktop: 'C:/Users/José/Desktop', startMenu: 'C:/Users/José/AppData/Roaming/Microsoft/Windows/Start Menu/Programs' };

describe('auto-instalación', () => {
  it('nombres seguros para Windows', () => {
    expect(safeFileName('Mexicanland: 1.21?')).toBe('Mexicanland 1.21');
    expect(safeFileName('CON')).toBe('Launcher'); expect(safeFileName('  ')).toBe('Launcher'); expect(safeFileName('Serie.')).toBe('Serie');
  });
  it('todo queda dentro del perfil del usuario', () => {
    const p = installPaths({ id: 'mexicanland', name: 'Mexicanland' }, dirs);
    expect(p.dir).toBe(path.join(dirs.localAppData, 'Programs', 'mexicanland'));
    expect(p.exe).toBe(path.join(p.dir, 'Mexicanland.exe'));
    expect(p.desktopLink).toBe(path.join(dirs.desktop, 'Mexicanland.lnk'));
    expect(p.regKey.startsWith('HKCU\\')).toBe(true);
  });
  it('registro con desinstalador y sin pedir administrador', () => {
    const p = installPaths({ id: 'x', name: 'X' }, dirs);
    const args = uninstallRegArgs(p, { name: 'X', version: '1.0', sizeKb: 1234.6 });
    expect(args.every(a => a[1].startsWith('HKCU\\'))).toBe(true);
    expect(args.find(a => a[3] === 'UninstallString')![7]).toBe(`"${p.exe}" --uninstall`);
    expect(args.find(a => a[3] === 'EstimatedSize')![7]).toBe('1235');
  });
  it('.ico válido con el PNG dentro', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]); const ico = icoFromPng(png);
    expect(ico.readUInt16LE(2)).toBe(1); expect(ico.readUInt16LE(4)).toBe(1);
    expect(ico.readUInt32LE(14)).toBe(png.length); expect(ico.readUInt32LE(18)).toBe(22);
    expect(ico.subarray(22).equals(png)).toBe(true);
  });
  it('solo reinstala si falta o cambió algo', () => {
    const now = { template: '0.2.0:1', payload: 'h1' };
    expect(needsInstall(now, now, true)).toBe(false);
    expect(needsInstall(now, now, false)).toBe(true);
    expect(needsInstall(null, now, true)).toBe(true);
    expect(needsInstall({ ...now, payload: 'h0' }, now, true)).toBe(true);
  });
});
