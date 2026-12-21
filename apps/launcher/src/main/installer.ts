// El .exe que entrega el creador es «portable»: cada vez que se abre se desempaca solo (~150 MB, 10-20 s).
// La primera vez se instala en %LOCALAPPDATA%\Programs\<pack> (por usuario, sin administrador) con accesos directos
// y desinstalador, y desde entonces se abre directo. Las partidas, la cuenta y los ajustes siguen en %APPDATA%\<pack>,
// así que quien ya usaba el portable no pierde nada.
import { app, dialog, nativeImage, shell } from 'electron';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import * as core from '@lp/core';

// El portable de electron-builder avisa con PORTABLE_EXECUTABLE_FILE. La copia instalada se abre sin esa variable
// (si la heredara, creería ser el portable e intentaría instalarse encima de sí misma).
const PORTABLE_VARS = ['PORTABLE_EXECUTABLE_FILE', 'PORTABLE_EXECUTABLE_DIR', 'PORTABLE_EXECUTABLE_APP_FILENAME'];
const isPortable = () => app.isPackaged && !!process.env.PORTABLE_EXECUTABLE_FILE;
const dirs = () => ({ localAppData: process.env.LOCALAPPDATA || path.join(app.getPath('appData'), '..', 'Local'),
  desktop: app.getPath('desktop'), startMenu: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs') });

/** Pack guardado junto al .exe instalado (el instalado no lleva el zip pegado al final). */
export function installedPayload(): { lpk: string; packJson: string } | null {
  if (isPortable() || !app.isPackaged) return null;
  const dir = path.dirname(process.execPath);
  const lpk = path.join(dir, 'pack.lpk'), packJson = path.join(dir, 'pack.json');
  return fs.existsSync(lpk) && fs.existsSync(packJson) ? { lpk, packJson } : null;
}

// Sin que Electron trate app.asar como carpeta (si no, su tamaño sale 0 y la copia no es la del archivo).
function noAsar<T>(fn: () => T): T {
  const prev = process.noAsar; process.noAsar = true;
  try { return fn(); } finally { process.noAsar = prev; }
}
const KEEP = ['pack.lpk', 'pack.json', 'icon.ico', '.lp-install.json'];
/** ¿Al runtime instalado le falta algo o tiene archivos de otra versión de Electron? */
const runtimeDiffers = (src: string, dest: string) => noAsar(() => core.RUNTIME_REQUIRED.some(f => {
  try { return fs.statSync(path.join(src, f)).size !== fs.statSync(path.join(dest, f)).size; } catch { return true; }
}));

/** Procesos que corren desde la carpeta instalada (el launcher instalado abierto). */
function runningIn(dir: string): number[] {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:LP_DIR, "OrdinalIgnoreCase") } | ForEach-Object { $_.ProcessId }'],
      { windowsHide: true, encoding: 'utf8', timeout: 20000, env: { ...process.env, LP_DIR: path.resolve(dir) + path.sep } });
    return out.split(/\s+/).filter(Boolean).map(Number).filter(n => n > 0 && n !== process.pid);
  } catch { return []; }
}
/** Si el launcher instalado está abierto, pide cerrarlo y lo cierra. false = el jugador dijo que no. */
function closeInstalled(dir: string, name: string): boolean {
  let pids = runningIn(dir);
  if (!pids.length) return true;
  const r = dialog.showMessageBoxSync({ type: 'warning', title: name, buttons: ['Cerrar y actualizar', 'Ahora no'], defaultId: 0, cancelId: 1,
    message: `${name} está abierto`, detail: 'Hay que cerrarlo para instalar la versión nueva. Tus mundos y ajustes no se tocan.' });
  if (r !== 0) return false;
  // Sin /T: solo los procesos de la carpeta instalada (el launcher y sus ventanas). El juego (javaw de %APPDATA%) no se
  // mata a la fuerza, para no dañar un mundo que se está guardando.
  for (const pid of pids) try { execFileSync('taskkill', ['/PID', String(pid), '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* ya cerró */ }
  for (let i = 0; i < 20 && (pids = runningIn(dir)).length; i++) execFileSync('ping', ['-n', '2', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' });
  if (pids.length) throw new Error(`${name} sigue abierto`);
  return true;
}
function dirSizeKb(dir: string): number {
  const prev = process.noAsar; process.noAsar = true;
  const walk = (d: string): number => fs.readdirSync(d, { withFileTypes: true })
    .reduce((n, e) => n + (e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? fs.statSync(path.join(d, e.name)).size : 0), 0);
  try { return walk(dir) / 1024; } finally { process.noAsar = prev; }
}

/**
 * Desde el portable: instala (o actualiza la instalación) y abre la copia instalada. Devuelve true si este proceso
 * debe cerrarse. Si algo falla (p. ej. el launcher instalado está abierto), sigue como portable: el jugador puede jugar igual.
 */
export function selfInstall(pack: core.Pack, zip: Buffer, payloadHash: string, logoPath: string | undefined, onError: (msg: string) => void): boolean {
  if (!isPortable() || process.argv.includes('--no-install')) return false;
  const p = core.installPaths(pack, dirs());
  const src = path.dirname(process.execPath);
  if (path.resolve(src).toLowerCase() === path.resolve(p.dir).toLowerCase()) return false;
  const template = `${app.getVersion()}:${noAsar(() => fs.statSync(path.join(src, 'resources', 'app.asar')).size)}`;
  let stamp: { template?: string; payload?: string } | null = null;
  try { stamp = JSON.parse(fs.readFileSync(p.stamp, 'utf8')); } catch { /* sin instalar */ }
  let oldName: string | undefined;
  try {
    const broken = fs.existsSync(p.exe) && runtimeDiffers(src, p.dir);
    if (broken || core.needsInstall(stamp, { template, payload: payloadHash }, fs.existsSync(p.exe))) {
      // Primero se comprueba que la carpeta sea de este pack: si es de otro programa no se cierra ni se borra nada.
      try { oldName = JSON.parse(fs.readFileSync(p.packJson, 'utf8')).name; } catch { /* sin instalar */ }
      core.claimInstallDir(p.dir, pack.id);
      if (!closeInstalled(p.dir, pack.name)) return false;
      if (broken || stamp?.template !== template || !fs.existsSync(p.exe)) {
        // Todo el runtime nuevo encima (sin mirar fechas) y fuera lo de la versión vieja. El .exe copiado se llama
        // como la serie (lo que el jugador ve en el Administrador de tareas). Los datos del jugador están en %APPDATA%.
        fs.rmSync(p.stamp, { force: true });
        noAsar(() => core.syncRuntime(src, p.dir, { packId: pack.id, exeFrom: path.basename(process.execPath), exeTo: path.basename(p.exe), keep: KEEP }));
      }
      fs.writeFileSync(p.lpk, zip);
      fs.writeFileSync(p.packJson, JSON.stringify(pack));
      const img = logoPath && fs.existsSync(logoPath) ? nativeImage.createFromPath(logoPath) : null;
      if (img && !img.isEmpty()) fs.writeFileSync(p.icon, core.icoFromPng(img.resize({ width: 256, height: 256, quality: 'best' }).toPNG()));
      fs.writeFileSync(p.stamp, JSON.stringify({ template, payload: payloadHash }));
    }
    // Accesos directos y desinstalador: se rehacen siempre (por si el jugador los borró o cambió el logo).
    const icon = fs.existsSync(p.icon) ? p.icon : p.exe;
    const link = { target: p.exe, cwd: p.dir, icon, iconIndex: 0, description: pack.launcherUi.title ?? pack.name };
    fs.mkdirSync(path.dirname(p.startLink), { recursive: true });
    // 'create' crea o sobrescribe ('replace' falla en silencio si el acceso aún no existe).
    for (const l of [p.desktopLink, p.startLink]) if (!shell.writeShortcutLink(l, 'create', link)) throw new Error(`acceso directo ${path.basename(l)}`);
    // El pack cambió de nombre: el .exe viejo ya se quitó, así que sus accesos directos quedarían rotos. Solo se borran
    // si apuntan a esta carpeta (un acceso del jugador con el mismo nombre no se toca).
    for (const l of core.renamedLinks(pack, oldName, dirs())) {
      try { if (core.isInside(p.dir, shell.readShortcutLink(l).target)) fs.rmSync(l, { force: true }); } catch { /* no existe */ }
    }
    for (const args of core.uninstallRegArgs(p, { name: pack.name, version: pack.packVersion, sizeKb: dirSizeKb(p.dir) }))
      execFileSync('reg', args, { windowsHide: true, stdio: 'ignore' });
  } catch (e) {
    onError(`No se pudo instalar (${(e as Error).message}). Se abre sin instalar.`); return false;
  }
  // Se abre la copia instalada con los mismos argumentos (p. ej. --remote-debugging-port al probar).
  const env = { ...process.env }; for (const k of PORTABLE_VARS) delete env[k];
  spawn(p.exe, process.argv.slice(1).filter(a => !a.startsWith('--no-install')), { detached: true, stdio: 'ignore', cwd: p.dir, env }).unref();
  return true;
}

/** «Desinstalar» (Aplicaciones instaladas o --uninstall): quita programa, accesos y registro; las partidas solo si el jugador quiere. */
export async function uninstall(pack: core.Pack, dataDir: string): Promise<void> {
  const p = core.installPaths(pack, dirs()); const quiet = process.argv.includes('--quiet');
  let removeData = false;
  if (!quiet) {
    const r = await dialog.showMessageBox({ type: 'question', title: pack.name, buttons: ['Desinstalar', 'Cancelar'], defaultId: 0, cancelId: 1,
      message: `¿Desinstalar ${pack.name}?`, detail: 'Se quitan el programa y sus accesos directos.',
      checkboxLabel: 'Borrar también el juego descargado, la sesión y los ajustes', checkboxChecked: false });
    if (r.response !== 0) return; removeData = r.checkboxChecked;
  }
  for (const l of [p.desktopLink, p.startLink]) fs.rmSync(l, { force: true });
  try { execFileSync('reg', ['delete', p.regKey, '/f'], { windowsHide: true, stdio: 'ignore' }); } catch { /* ya no estaba */ }
  // La carpeta del programa se borra cuando este proceso ya cerró (un .exe abierto no se puede borrar).
  // Script aparte en %TEMP% (reintenta hasta que Windows suelte los archivos y luego se borra a sí mismo),
  // lanzado con «start» para que no muera junto con este proceso.
  const dirsToRemove = [p.dir, ...(removeData ? [dataDir] : [])];
  const script = path.join(app.getPath('temp'), `lp-desinstalar-${pack.id}.cmd`);
  fs.writeFileSync(script, ['@echo off', 'chcp 65001 >nul', 'for /l %%i in (1,1,15) do (',
    '  ping -n 2 127.0.0.1 >nul',
    ...dirsToRemove.map(d => `  if exist "${d}" rmdir /s /q "${d}"`),
    `  if not exist "${dirsToRemove[0]}" goto fin`, ')', ':fin', '(goto) 2>nul & del "%~f0"', ''].join('\r\n'), 'utf8');
  spawn('cmd.exe', ['/d', '/c', 'start', '""', '/min', 'cmd.exe', '/d', '/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
