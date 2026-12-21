// 0.2.37: conexión con Mexicanland Launcher (archivo puente, instancias, enlace launcherbuilder:// y su seguridad).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { readBridge, listInstances, parseLbUrl, lbFromArgv, safeInstanceDir, cfgName, instanceInfo } from '../src/main/mexicanland';

const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lb-mxl-')));
/** %APPDATA% falso con el launcher «instalado», una carpeta de instancias y dos instancias. */
function setup(extra: Record<string, unknown> = {}) {
  const app = tmp(); const exeDir = path.join(app, 'Programs', 'MexicanlandLauncher'); fs.mkdirSync(exeDir, { recursive: true });
  const exe = path.join(exeDir, 'mexicanlandlauncher.exe'); fs.writeFileSync(exe, 'MZ');
  const inst = path.join(app, 'MexicanlandLauncher', 'instances'); fs.mkdirSync(inst, { recursive: true });
  const fab = path.join(inst, 'Panas'); fs.mkdirSync(path.join(fab, 'minecraft', 'mods'), { recursive: true });
  fs.writeFileSync(path.join(fab, 'instance.cfg'), '[General]\nInstanceType=OneSix\nname=Los panas 1.20.1\n');
  fs.writeFileSync(path.join(fab, 'mmc-pack.json'), JSON.stringify({ components: [{ uid: 'net.minecraft', version: '1.20.1' }, { uid: 'net.fabricmc.fabric-loader', version: '0.16.9' }] }));
  fs.writeFileSync(path.join(fab, 'minecraft', 'mods', 'a.jar'), ''); fs.writeFileSync(path.join(fab, 'minecraft', 'mods', 'b.jar'), ''); fs.writeFileSync(path.join(fab, 'minecraft', 'mods', 'nota.txt'), '');
  fs.mkdirSync(path.join(inst, 'SinCfg')); fs.mkdirSync(path.join(inst, '_TMP')); fs.writeFileSync(path.join(inst, '_TMP', 'instance.cfg'), 'name=x');
  fs.writeFileSync(path.join(app, 'MexicanlandLauncher', 'mexicanland.json'), JSON.stringify({ formato: 1, app: 'Mexicanland Launcher', version: '12.0.0', exe,
    carpetaDatos: path.join(app, 'MexicanlandLauncher'), carpetasInstancias: [inst, 'relativa', 42, path.join(app, 'no-existe')], ...extra }));
  return { app, exe, inst, fab };
}

describe('archivo puente', () => {
  it('lo lee si cumple el contrato y quita carpetas malas', () => {
    const { app, exe, inst } = setup(); const b = readBridge(app)!;
    expect(b.exe).toBe(exe); expect(b.version).toBe('12.0.0'); expect(b.folders).toEqual([inst]);
  });
  it('rechaza formato distinto, exe con otro nombre, exe que no existe, json dañado o sin APPDATA', () => {
    expect(readBridge(setup({ formato: 2 }).app)).toBeNull();
    const a = setup(); const other = path.join(a.app, 'calc.exe'); fs.writeFileSync(other, 'MZ');
    fs.writeFileSync(path.join(a.app, 'MexicanlandLauncher', 'mexicanland.json'), JSON.stringify({ formato: 1, exe: other, carpetasInstancias: [] }));
    expect(readBridge(a.app)).toBeNull();
    expect(readBridge(setup({ exe: 'C:\\no\\existe\\mexicanlandlauncher.exe' }).app)).toBeNull();
    expect(readBridge(setup({ exe: 'mexicanlandlauncher.exe' }).app)).toBeNull();   // relativa
    const c = setup(); fs.writeFileSync(path.join(c.app, 'MexicanlandLauncher', 'mexicanland.json'), '{roto');
    expect(readBridge(c.app)).toBeNull(); expect(readBridge('')).toBeNull(); expect(readBridge(tmp())).toBeNull();
  });
});

describe('instancias', () => {
  it('lista solo carpetas con instance.cfg, con nombre, versión, loader y mods', () => {
    const { app, fab } = setup(); const l = listInstances(readBridge(app)!);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ dir: fab, name: 'Los panas 1.20.1', minecraft: '1.20.1', loader: { type: 'fabric', version: '0.16.9' }, mods: 2 });
    expect(cfgName('[General]\nname=  Hola  \n')).toBe('Hola'); expect(cfgName('sin nombre')).toBe('');
    expect(instanceInfo(fab).name).toBe('Los panas 1.20.1');
  });
});

describe('enlace launcherbuilder://', () => {
  it('lee importar-instancia con ruta y nombre', () => {
    const r = parseLbUrl('launcherbuilder://importar-instancia?ruta=C%3A%5CUsers%5Cx%5Cinstances%5CPanas&nombre=Los%20panas');
    expect(r).toEqual({ ruta: 'C:\\Users\\x\\instances\\Panas', nombre: 'Los panas' });
    expect(parseLbUrl('launcherbuilder://importar-instancia/?ruta=C%3A%5Cx')?.ruta).toBe('C:\\x');
  });
  it('rechaza otras acciones, otros esquemas, sin ruta o basura', () => {
    expect(parseLbUrl('launcherbuilder://borrar?ruta=C%3A%5Cx')).toBeNull();
    expect(parseLbUrl('nxm://importar-instancia?ruta=C%3A%5Cx')).toBeNull();
    expect(parseLbUrl('launcherbuilder://importar-instancia')).toBeNull();
    expect(parseLbUrl('no es url')).toBeNull(); expect(parseLbUrl(`launcherbuilder://importar-instancia?ruta=${'a'.repeat(5000)}`)).toBeNull();
    expect(parseLbUrl('launcherbuilder://importar-instancia?ruta=C%3A%5Cx&nombre=a%00b%0Ac')?.nombre).toBe('abc');
  });
  it('lo encuentra en los argumentos de Windows', () => {
    expect(lbFromArgv(['app.exe', '--x', 'LauncherBuilder://importar-instancia?ruta=a'])).toBe('LauncherBuilder://importar-instancia?ruta=a');
    expect(lbFromArgv(['app.exe', 'nxm://x'])).toBeNull();
  });
});

describe('seguridad de la ruta', () => {
  it('acepta una instancia dentro de las carpetas del launcher', () => {
    const { fab, inst } = setup(); expect(safeInstanceDir(fab, [inst])).toBe(fab);
  });
  it('rechaza fuera, con «..», relativa, la carpeta base misma, sin instance.cfg o que no existe', () => {
    const { app, inst, fab } = setup();
    const out = path.join(app, 'Fuera'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'instance.cfg'), 'name=x');
    expect(() => safeInstanceDir(out, [inst])).toThrow('mxl.outside');
    expect(() => safeInstanceDir(`${inst}\\..\\Fuera`, [inst])).toThrow('mxl.badPath');
    expect(() => safeInstanceDir(`${fab}\\..\\..\\Fuera`, [inst])).toThrow('mxl.badPath');
    expect(() => safeInstanceDir('instances\\Panas', [inst])).toThrow('mxl.badPath');
    expect(() => safeInstanceDir(inst, [inst])).toThrow('mxl.outside');
    expect(() => safeInstanceDir(path.join(inst, 'SinCfg'), [inst])).toThrow('mxl.notInstance');
    expect(() => safeInstanceDir(path.join(inst, 'NoExiste'), [inst])).toThrow('mxl.notFound');
    expect(() => safeInstanceDir('', [inst])).toThrow('mxl.badPath');
    expect(() => safeInstanceDir(fab, [])).toThrow('mxl.outside');
    expect(() => safeInstanceDir(`${inst}x\\Panas`, [inst])).toThrow();   // «instancesx» no es «instances»
  });
  it('un enlace (junction) dentro de la carpeta que apunta afuera se rechaza', () => {
    const { app, inst } = setup();
    const out = path.join(app, 'Secreto'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'instance.cfg'), 'name=x');
    const link = path.join(inst, 'Trampa');
    try { fs.symlinkSync(out, link, 'junction'); } catch { return; }   // sin permiso para crear el enlace: no se puede probar aquí
    expect(() => safeInstanceDir(link, [inst])).toThrow('mxl.outside');
  });
});
