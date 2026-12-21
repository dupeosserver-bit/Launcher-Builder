import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { syncRuntime, claimInstallDir, renamedLinks, isInside, retryLocked, RUNTIME_REQUIRED } from '../../src/install/selfInstall';

// Falla real (14 nov): la carpeta temporal del portable quedó a medias y la copia encima dejó icudtl.dat,
// resources.pak, etc. de la versión vieja de Electron → el launcher se cerraba con U_FILE_ACCESS_ERROR.
let tmp: string;
const put = (f: string, data: string, mtime?: Date) => {
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data);
  if (mtime) fs.utimesSync(f, mtime, mtime);
};
const runtime = (dir: string, tag: string, mtime?: Date) => {
  for (const f of [...RUNTIME_REQUIRED, 'ffmpeg.dll', 'locales/es.pak']) put(path.join(dir, f), `${tag}:${f}`, mtime);
  put(path.join(dir, 'Launcher.exe'), `${tag}:exe`, mtime);
};
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-sync-')); });
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('actualizar el runtime instalado', () => {
  it('reemplaza todo aunque lo viejo tenga fecha más nueva y quita lo que ya no viene', () => {
    const src = path.join(tmp, 'src'), dest = path.join(tmp, 'Programs', 'serie');
    runtime(src, 'nuevo', new Date('2026-01-01'));
    runtime(dest, 'viejo', new Date('2026-12-31'));
    fs.renameSync(path.join(dest, 'Launcher.exe'), path.join(dest, 'Serie.exe'));
    put(path.join(dest, 'libEGL.dll'), 'viejo'); put(path.join(dest, 'locales', 'xx.pak'), 'viejo');
    for (const f of ['pack.lpk', 'icon.ico', '.lp-install.json']) put(path.join(dest, f), 'datos');
    put(path.join(dest, 'pack.json'), JSON.stringify({ id: 'serie' }));
    syncRuntime(src, dest, { packId: 'serie', exeFrom: 'Launcher.exe', exeTo: 'Serie.exe', keep: ['pack.lpk', 'pack.json', 'icon.ico', '.lp-install.json'] });
    for (const f of [...RUNTIME_REQUIRED, 'ffmpeg.dll', 'locales/es.pak']) expect(fs.readFileSync(path.join(dest, f), 'utf8')).toBe(`nuevo:${f}`);
    expect(fs.readFileSync(path.join(dest, 'Serie.exe'), 'utf8')).toBe('nuevo:exe');
    expect(fs.existsSync(path.join(dest, 'Launcher.exe'))).toBe(false);
    expect(fs.existsSync(path.join(dest, 'libEGL.dll'))).toBe(false);
    expect(fs.existsSync(path.join(dest, 'locales', 'xx.pak'))).toBe(false);
    for (const f of ['pack.lpk', 'icon.ico', '.lp-install.json']) expect(fs.readFileSync(path.join(dest, f), 'utf8')).toBe('datos');
    expect(JSON.parse(fs.readFileSync(path.join(dest, 'pack.json'), 'utf8')).id).toBe('serie');
  });
  it('no copia nada si la carpeta de origen está incompleta (otra copia del portable la borró)', () => {
    const src = path.join(tmp, 'src'), dest = path.join(tmp, 'dest');
    runtime(src, 'nuevo'); fs.rmSync(path.join(src, 'icudtl.dat'));
    runtime(dest, 'viejo');
    expect(() => syncRuntime(src, dest, { packId: 'serie', exeFrom: 'Launcher.exe', exeTo: 'Launcher.exe', keep: [] })).toThrow(/icudtl\.dat/);
    expect(fs.readFileSync(path.join(dest, 'resources.pak'), 'utf8')).toBe('viejo:resources.pak');
  });
});

describe('el borrado nunca sale de la carpeta del pack', () => {
  const opts = { packId: 'serie', exeFrom: 'Launcher.exe', exeTo: 'Serie.exe', keep: ['pack.lpk', 'pack.json'] };
  it('no toca la carpeta de otro programa que se llame igual (sin pack.json del pack)', () => {
    const src = path.join(tmp, 'src'), dest = path.join(tmp, 'Programs', 'serie');
    runtime(src, 'nuevo'); put(path.join(dest, 'Notion.exe'), 'otro'); put(path.join(dest, 'resources', 'app.asar'), 'otro');
    expect(() => syncRuntime(src, dest, opts)).toThrow(/otro programa/);
    expect(fs.readFileSync(path.join(dest, 'Notion.exe'), 'utf8')).toBe('otro');
    put(path.join(dest, 'pack.json'), JSON.stringify({ id: 'otra-serie' }));
    expect(() => syncRuntime(src, dest, opts)).toThrow(/otro programa/);
    expect(fs.existsSync(path.join(dest, 'Notion.exe'))).toBe(true);
  });
  it('no acepta un disco ni una carpeta que sea un enlace', () => {
    expect(() => claimInstallDir(path.parse(tmp).root, 'serie')).toThrow(/no válida/);
    const real = path.join(tmp, 'datos'); put(path.join(real, 'mundo.dat'), 'mundo');
    const link = path.join(tmp, 'Programs', 'serie'); fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(real, link, 'junction');
    expect(() => claimInstallDir(link, 'serie')).toThrow(/enlace/);
    expect(fs.readFileSync(path.join(real, 'mundo.dat'), 'utf8')).toBe('mundo');
  });
  it('una carpeta nueva o vacía se marca como del pack antes de copiar', () => {
    const dest = path.join(tmp, 'Programs', 'serie');
    claimInstallDir(dest, 'serie');
    expect(JSON.parse(fs.readFileSync(path.join(dest, 'pack.json'), 'utf8'))).toEqual({ id: 'serie' });
    expect(() => claimInstallDir(dest, 'serie')).not.toThrow();
  });
  it('quita las uniones de dentro sin seguirlas: lo de afuera (p. ej. %APPDATA%) sigue igual', () => {
    const src = path.join(tmp, 'src'), dest = path.join(tmp, 'Programs', 'serie'), fuera = path.join(tmp, 'AppData', 'serie');
    runtime(src, 'nuevo'); put(path.join(dest, 'pack.json'), JSON.stringify({ id: 'serie' }));
    put(path.join(fuera, 'saves', 'mundo.dat'), 'mundo'); put(path.join(fuera, 'es.pak'), 'mio');
    fs.symlinkSync(fuera, path.join(dest, 'locales'), 'junction');
    syncRuntime(src, dest, opts);
    expect(fs.readFileSync(path.join(fuera, 'saves', 'mundo.dat'), 'utf8')).toBe('mundo');
    expect(fs.readFileSync(path.join(fuera, 'es.pak'), 'utf8')).toBe('mio');
    expect(fs.lstatSync(path.join(dest, 'locales')).isSymbolicLink()).toBe(false);
    expect(fs.readFileSync(path.join(dest, 'locales', 'es.pak'), 'utf8')).toBe('nuevo:locales/es.pak');
  });
});

describe('cambio de nombre del pack', () => {
  const dirs = { localAppData: 'C:\\L', desktop: 'C:\\D', startMenu: 'C:\\S' };
  it('quita los accesos con el nombre viejo, pero no si solo cambian mayúsculas', () => {
    expect(renamedLinks({ id: 'serie', name: 'Nuevo' }, 'Viejo', dirs)).toEqual([path.join('C:\\D', 'Viejo.lnk'), path.join('C:\\S', 'Viejo.lnk')]);
    expect(renamedLinks({ id: 'serie', name: 'Los Panas' }, 'los panas', dirs)).toEqual([]);
    expect(renamedLinks({ id: 'serie', name: 'Nuevo' }, undefined, dirs)).toEqual([]);
  });
  it('isInside no confunde carpetas con el mismo comienzo', () => {
    expect(isInside('C:\\L\\Programs\\los-panas', 'C:\\l\\programs\\LOS-PANAS\\Los panas.exe')).toBe(true);
    expect(isInside('C:\\L\\Programs\\los-panas', 'C:\\L\\Programs\\los-panas-viejo-1\\Los panas.exe')).toBe(false);
  });
});

describe('archivo todavía bloqueado tras cerrar el launcher', () => {
  const err = (code: string) => Object.assign(new Error(code), { code });
  it('reintenta con EPERM/EBUSY hasta que Windows lo suelta', () => {
    let n = 0;
    expect(retryLocked(() => { if (++n < 3) throw err('EPERM'); return 'ok'; }, 5, 1)).toBe('ok');
    expect(n).toBe(3);
  });
  it('otros errores (o demasiados intentos) salen enseguida', () => {
    let n = 0;
    expect(() => retryLocked(() => { n++; throw err('ENOENT'); }, 5, 1)).toThrow('ENOENT'); expect(n).toBe(1);
    expect(() => retryLocked(() => { throw err('EBUSY'); }, 3, 1)).toThrow('EBUSY');
  });
});

describe('plantilla portable', () => {
  // electron-builder 24: sin unpackDirName (o con false) todos los launchers comparten %TEMP%\<ksuid> y un segundo
  // arranque borra la carpeta del primero. Con true usa $PLUGINSDIR, único por arranque.
  it('cada arranque se desempaca en su propia carpeta', () => {
    const yml = fs.readFileSync(path.join(__dirname, '../../../../apps/launcher/electron-builder.yml'), 'utf8');
    expect(yml).toMatch(/unpackDirName:\s*true/);
  });
});
