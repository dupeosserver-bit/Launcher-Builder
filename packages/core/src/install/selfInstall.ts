// Auto-instalación del .exe del jugador (por usuario, sin administrador): partes puras y probables sin Electron.
import fs from 'node:fs'; import path from 'node:path';

/** Nombre de archivo seguro para Windows (accesos directos y .exe instalado). */
export function safeFileName(name: string, fallback = 'Launcher'): string {
  const s = String(name ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60);
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) || !s ? fallback : s;
}

/** Rutas de la instalación de un pack: todo dentro del perfil del usuario. */
export function installPaths(pack: { id: string; name: string }, dirs: { localAppData: string; desktop: string; startMenu: string }) {
  const name = safeFileName(pack.name); const dir = path.join(dirs.localAppData, 'Programs', pack.id);
  return { dir, exe: path.join(dir, `${name}.exe`), lpk: path.join(dir, 'pack.lpk'), packJson: path.join(dir, 'pack.json'),
    icon: path.join(dir, 'icon.ico'), stamp: path.join(dir, '.lp-install.json'),
    desktopLink: path.join(dirs.desktop, `${name}.lnk`), startLink: path.join(dirs.startMenu, `${name}.lnk`),
    regKey: `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\lp-${pack.id}` };
}
export type InstallPaths = ReturnType<typeof installPaths>;

/** ¿`file` está dentro de `dir`? (sin distinguir mayúsculas, como Windows). */
export function isInside(dir: string, file: string): boolean {
  const d = path.resolve(dir).toLowerCase() + path.sep, f = path.resolve(file).toLowerCase();
  return f.startsWith(d);
}

/** Accesos directos con el nombre anterior del pack, que hay que quitar si cambió de nombre (no si solo cambian mayúsculas). */
export function renamedLinks(pack: { id: string; name: string }, oldName: string | undefined, dirs: Parameters<typeof installPaths>[1]): string[] {
  if (!oldName || safeFileName(oldName).toLowerCase() === safeFileName(pack.name).toLowerCase()) return [];
  const old = installPaths({ id: pack.id, name: oldName }, dirs);
  return [old.desktopLink, old.startLink];
}

/** Argumentos de `reg add` para que aparezca en «Aplicaciones instaladas» con su desinstalador. */
export function uninstallRegArgs(p: InstallPaths, info: { name: string; version: string; sizeKb: number }): string[][] {
  const v = (name: string, type: string, data: string) => ['add', p.regKey, '/v', name, '/t', type, '/d', data, '/f'];
  return [
    v('DisplayName', 'REG_SZ', info.name), v('DisplayVersion', 'REG_SZ', info.version), v('Publisher', 'REG_SZ', 'Launcher Builder'),
    v('DisplayIcon', 'REG_SZ', p.icon), v('InstallLocation', 'REG_SZ', p.dir),
    v('UninstallString', 'REG_SZ', `"${p.exe}" --uninstall`), v('QuietUninstallString', 'REG_SZ', `"${p.exe}" --uninstall --quiet`),
    v('NoModify', 'REG_DWORD', '1'), v('NoRepair', 'REG_DWORD', '1'), v('EstimatedSize', 'REG_DWORD', String(Math.max(0, Math.round(info.sizeKb)))),
  ];
}

/** .ico de una sola imagen PNG (Windows Vista+ acepta PNG dentro del .ico). Hasta 256 px. */
export function icoFromPng(png: Buffer, size = 256): Buffer {
  const h = Buffer.alloc(22); h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  const b = size >= 256 ? 0 : size; h.writeUInt8(b, 6); h.writeUInt8(b, 7); h.writeUInt8(0, 8); h.writeUInt8(0, 9);
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}

/** Archivos sin los que Electron no arranca: si falta alguno en el origen, la carpeta del portable quedó a medias. */
export const RUNTIME_REQUIRED = ['icudtl.dat', 'resources.pak', 'v8_context_snapshot.bin', 'snapshot_blob.bin', 'resources/app.asar'];

/** Archivos (y aparte enlaces/uniones, que nunca se siguen) bajo `root`, con rutas relativas `a/b`. */
function listEntries(root: string, rel = '', out = { files: [] as string[], links: [] as string[] }) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isSymbolicLink()) out.links.push(r);
    else if (e.isDirectory()) listEntries(root, r, out);
    else if (e.isFile()) out.files.push(r);
  }
  return out;
}

/**
 * Antes de cerrar o borrar nada: `dir` tiene que ser la carpeta de este pack. Sirve si no existe o está vacía (entonces
 * se crea y se marca con un pack.json mínimo, por si la copia se corta) o si su pack.json es del mismo pack. Así nunca se
 * vacía la carpeta de otro programa que se llame igual (p. ej. %LOCALAPPDATA%\Programs\notion), ni un disco, ni una
 * carpeta que sea un enlace.
 */
export function claimInstallDir(dir: string, packId: string): void {
  const abs = path.resolve(dir);
  if (!packId || path.parse(abs).root.toLowerCase() === abs.toLowerCase()) throw new Error(`carpeta de instalación no válida: ${abs}`);
  let st: fs.Stats | null = null;
  try { st = fs.lstatSync(abs); } catch { /* no existe */ }
  if (st && (st.isSymbolicLink() || !st.isDirectory())) throw new Error(`la carpeta de instalación es un enlace o un archivo: ${abs}`);
  if (st && fs.readdirSync(abs).length) {
    let id: unknown;
    try { id = JSON.parse(fs.readFileSync(path.join(abs, 'pack.json'), 'utf8'))?.id; } catch { /* no es nuestra */ }
    if (id !== packId) throw new Error(`la carpeta ${abs} es de otro programa; no se toca`);
    return;
  }
  fs.mkdirSync(abs, { recursive: true });
  fs.writeFileSync(path.join(abs, 'pack.json'), JSON.stringify({ id: packId }));
}

/**
 * Reintenta mientras Windows siga soltando el archivo: justo después de cerrar el launcher instalado (taskkill), el .exe
 * y las DLL siguen bloqueados unos instantes y borrar/copiar da EPERM/EBUSY.
 */
export function retryLocked<T>(fn: () => T, tries = 40, waitMs = 250): T {
  for (let i = 1; ; i++) {
    try { return fn(); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= tries || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '')) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
    }
  }
}

/**
 * Deja en `dest` exactamente el runtime de `src`: copia todos los archivos (siempre, sin mirar fechas), quita los que
 * la versión nueva ya no trae y conserva solo `keep` (pack.lpk, pack.json…). Nunca sale de `dest`: solo trabaja en la
 * carpeta del pack (`claimInstallDir`) y quita los enlaces/uniones (el enlace, no lo que apunta) en vez de seguirlos.
 * Con Electron hay que llamarla con process.noAsar = true.
 */
export function syncRuntime(src: string, dest: string, o: { packId: string; exeFrom: string; exeTo: string; keep: string[] }): void {
  const srcFiles = listEntries(src).files;
  const missing = RUNTIME_REQUIRED.filter(f => !srcFiles.includes(f));
  if (missing.length) throw new Error(`faltan archivos del launcher: ${missing.join(', ')}`);
  claimInstallDir(dest, o.packId);
  const target = (f: string) => f.toLowerCase() === o.exeFrom.toLowerCase() ? o.exeTo : f;
  const wanted = new Set([...srcFiles.map(target), ...o.keep].map(f => f.toLowerCase()));
  const old = listEntries(dest);
  for (const l of old.links) fs.rmSync(path.join(dest, l), { force: true });
  for (const f of old.files) if (!wanted.has(f.toLowerCase())) retryLocked(() => fs.rmSync(path.join(dest, f), { force: true }));
  for (const f of srcFiles) {
    const to = path.join(dest, target(f)); fs.mkdirSync(path.dirname(to), { recursive: true });
    retryLocked(() => fs.copyFileSync(path.join(src, f), to));
    if (fs.statSync(to).size !== fs.statSync(path.join(src, f)).size) throw new Error(`no se copió bien ${f}`);
  }
}

/** ¿Hay que (re)copiar la app? Sí si falta el .exe instalado o cambió la plantilla o el pack. */
export function needsInstall(stamp: { template?: string; payload?: string } | null, now: { template: string; payload: string }, exeExists: boolean): boolean {
  return !exeExists || !stamp || stamp.template !== now.template || stamp.payload !== now.payload;
}
