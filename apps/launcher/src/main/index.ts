import { app, session as electronSession, BrowserWindow, ipcMain, dialog, nativeImage, shell, Menu, protocol, screen } from 'electron';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFile } from 'node:child_process';
import * as core from '@lp/core';
import { loadSession, saveSession, clearSession, secretStorage } from './session-store';
import { launcherAuth } from './config';
import { installedPayload, selfInstall, uninstall } from './installer';

// Marcas de tiempo del arranque (Parámetros → Diagnóstico): cuánto tarda cada paso hasta ver el launcher.
const T: Record<string, number | undefined> & { start: number } = { start: Date.now() - Math.round(process.uptime() * 1000), main: Date.now() };

// LP_DATA_DIR: solo para pruebas (como LB_DATA_DIR del Builder): datos, instalación y accesos directos en una carpeta aparte.
if (process.env.LP_DATA_DIR) {
  const d = path.resolve(process.env.LP_DATA_DIR);
  for (const [k, sub] of [['appData', 'Roaming'], ['desktop', 'Desktop']] as const) { fs.mkdirSync(path.join(d, sub), { recursive: true }); app.setPath(k, path.join(d, sub)); }
  app.setPath('userData', path.join(d, 'Roaming', 'chromium'));
  process.env.LOCALAPPDATA = path.join(d, 'Local');
}

let pack: core.Pack | null = null; let payloadError: string | null = null;
/** Llave de firma del creador que trae el .exe (pack.json embebido): manda sobre la del pack ya actualizado. */
let embeddedKey: string | null = null;
let session: core.Session | null = null; let win: BrowserWindow;
const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
const root = () => path.join(app.getPath('appData'), pack!.id);
const gameDir = () => path.join(root(), 'game');
const payloadDir = () => path.join(root(), '.payload');
/** Mod de optimización instalado (Sodium, Embeddium…): las gamas también escriben su archivo. */
const optMod = (p: core.Pack) => core.detectOptimizationMod(p.mods.flatMap(m => [
  ...core.readModIds(path.join(gameDir(), 'mods', path.posix.basename(m.file))), core.modIdFromFileName(m.file)]));

/** Tarjetas de video del jugador (nombre y memoria). LP_FAKE_GPU («Nombre|MB;Otra|MB») las simula, solo para pruebas. */
async function detectGpus(): Promise<core.Gpu[]> {
  if (process.env.LP_FAKE_GPU) return core.parseGpuList(process.env.LP_FAKE_GPU);
  if (process.platform === 'win32') try {
    const out = await new Promise<string>((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress'],
      { timeout: 15000, windowsHide: true }, (e, so) => e ? rej(e) : res(String(so))));
    const list = core.gpusFromCim(JSON.parse(out)); if (list.length) return list;
  } catch (e) { log(`gpu: ${(e as Error).message}`); }
  try {   // Sin PowerShell: lo que sabe Chromium (solo nombres).
    const info = await app.getGPUInfo('complete') as { gpuDevice?: { deviceString?: string; description?: string }[] };
    return (info?.gpuDevice ?? []).map(d => ({ name: String(d.deviceString || d.description || '') })).filter(g => g.name);
  } catch { return []; }
}

// De dónde sale el pack: el instalado guarda pack.lpk + pack.json junto al .exe; el portable lo lleva pegado al final.
// La huella (hash) evita volver a desempacar si no cambió nada.
type PayloadSource = { hash: string; zip: () => Buffer; packJson: () => unknown };
let source: PayloadSource | null = null;
function payloadSource(): PayloadSource | null {
  const inst = installedPayload();
  if (inst) {
    // Leer el .lpk entero cuesta: la huella sale del tamaño y la fecha, y el zip solo se lee si hace falta.
    const st = fs.statSync(inst.lpk); let z: Buffer | undefined;
    return { hash: `lpk:${st.size}:${Math.round(st.mtimeMs)}`, zip: () => z ??= fs.readFileSync(inst.lpk), packJson: () => JSON.parse(fs.readFileSync(inst.packJson, 'utf8')) };
  }
  const z = core.readPayload(exePath());
  if (!z) return null;
  return { hash: core.payloadHash(z), zip: () => z, packJson: () => core.readPayloadPackJson(z) };
}

function loadPack() {
  source = payloadSource();
  if (!source) { payloadError = new core.NoPayloadError().message; return; }
  const embedded = core.parsePack(source.packJson());
  embeddedKey = embedded.updateKey ?? null;
  pack = embedded; fs.mkdirSync(root(), { recursive: true });
  const hash = source.hash; const zip = source.zip;
  const stamp = path.join(root(), '.payload-source');
  let current: core.Pack | null = null;
  try { current = core.parsePack(JSON.parse(fs.readFileSync(path.join(payloadDir(), 'pack.json'), 'utf8'))); } catch { /* sin pack previo */ }
  let lastHash = '';
  try { lastHash = fs.readFileSync(stamp, 'utf8').trim(); } catch { /* primera vez */ }
  // Mismo .exe que la última vez: no hay nada que desempacar.
  if (current && current.id === embedded.id && lastHash === hash) { pack = current; return; }
  // El creador volvió a exportar con la misma versión pero con cambios: se usa el nuevo y se reinstala.
  const sameVersionChanged = current?.packVersion === embedded.packVersion && JSON.stringify(current) !== JSON.stringify(embedded);
  // Una actualización ya aplicada vive en .payload: un .exe más viejo no debe pisarla.
  if (current && current.id === embedded.id && !sameVersionChanged && core.choosePayload(embedded.packVersion, current.packVersion) === 'current') {
    pack = current; fs.writeFileSync(stamp, hash); return;
  }
  const tmp = path.join(app.getPath('temp'), `lp-payload-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  core.extractPayload(zip(), tmp);
  fs.rmSync(payloadDir(), { recursive: true, force: true });
  fs.cpSync(tmp, payloadDir(), { recursive: true }); fs.rmSync(tmp, { recursive: true, force: true });
  fs.writeFileSync(stamp, hash);
  // Misma versión con cambios: se borra la versión instalada del marcador para que installPack vuelva a instalar.
  const marker = path.join(gameDir(), '.lp-installed.json');
  if (sameVersionChanged && fs.existsSync(marker))
    fs.writeFileSync(marker, JSON.stringify({ ...JSON.parse(fs.readFileSync(marker, 'utf8')), packVersion: '' }));
}

// lp-asset://pack/<ruta> = archivos del pack (fondo, logo, música).
// Protocolo propio con Range: un vídeo de fondo no cabe en un data: URL y file:// no funciona en desarrollo.
protocol.registerSchemesAsPrivileged([{ scheme: 'lp-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// Las versiones anteriores dejaban al jugador editar el diseño del menú: ahora manda siempre el del creador.
function dropPlayerLayout() {
  const prefs = core.loadPrefs(root());
  if (prefs.layout === undefined) return;
  const { layout: _old, ...rest } = prefs;
  core.savePrefs(root(), rest);
  fs.rmSync(path.join(root(), 'player'), { recursive: true, force: true });
}

// Restaura la sesión guardada. Solo se borra si Microsoft la rechaza; sin red se conserva para reintentar.
async function restoreSession(): Promise<boolean> {
  const saved = loadSession(root());
  if (!saved) return false;
  const id = launcherAuth(pack).msClientId;
  if (!id) return false;
  try { const r = await core.refreshMicrosoft(id, saved); session = r.session; saveSession(root(), r.refreshToken); return true; }
  catch (e) { if (String((e as any)?.name ?? '').startsWith('error.auth')) clearSession(root()); return false; }
}

app.whenReady().then(async () => {
  // Video de YouTube (fondo/música): el reproductor necesita un Referer (desde file:// no hay; si no, error 153).
  electronSession.defaultSession.webRequest.onBeforeSendHeaders({ urls: core.YT_FRAME_URLS }, (d, cb) => cb({ requestHeaders: core.withYoutubeReferer(d.requestHeaders) }));
  T.ready = Date.now();
  try { loadPack(); dropPlayerLayout(); } catch (e) { payloadError = (e as Error).message; }
  T.pack = Date.now();
  // «Desinstalar» desde Aplicaciones instaladas de Windows.
  if (pack && process.argv.includes('--uninstall')) { await uninstall(pack, root()); app.exit(0); return; }
  // El portable se instala solo la primera vez y abre la copia instalada.
  if (pack && source) {
    const rel = pack.launcherUi.icon ?? pack.launcherUi.logo;
    const done = selfInstall(pack, source.zip(), source.hash, rel ? core.safeJoin(payloadDir(), rel) : undefined,
      msg => { try { fs.appendFileSync(path.join(root(), 'install.log'), `${new Date().toISOString()} ${msg}\n`); } catch { /* sin registro */ } });
    if (done) { app.exit(0); return; }
  }
  protocol.handle('lp-asset', req => {
    const u = new URL(req.url); const base = !pack ? null : u.hostname === 'pack' ? payloadDir() : null;
    if (!base) return new Response('Not found', { status: 404 });
    try { return core.fileResponse(core.safeJoin(base, decodeURIComponent(u.pathname.slice(1))), req.headers.get('range')); }
    catch { return new Response('Forbidden', { status: 403 }); }
  });
  // El exe interno del portable lleva el icono de Electron: la barra de tareas muestra el logo del pack.
  const iconRel = pack?.launcherUi.icon ?? pack?.launcherUi.logo;
  const logo = iconRel ? core.safeJoin(payloadDir(), iconRel) : undefined;
  // El jugador no necesita File/Edit/View/Window/Help (el Builder sí conserva su menú).
  Menu.setApplicationMenu(null);
  // Ventana sin marco: el launcher dibuja sus propios botones. Abre con el tamaño y la posición de la última vez
  // (si siguen cabiendo en alguna pantalla).
  const MIN = { width: 820, height: 520 };
  const last = pack ? core.restoreBounds(core.loadPrefs(root()).window, screen.getAllDisplays().map(d => d.workArea), MIN) : null;
  win = new BrowserWindow({ ...(last ? { x: last.x, y: last.y, width: last.width, height: last.height } : { width: 1100, height: 680 }),
    minWidth: MIN.width, minHeight: MIN.height, backgroundColor: '#0B0B0F', frame: false,
    title: pack?.launcherUi.title ?? pack?.name ?? 'Launcher',
    icon: logo && fs.existsSync(logo) ? nativeImage.createFromPath(logo) : undefined,
    // La música del creador puede empezar sola (sin esperar un clic del jugador).
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), autoplayPolicy: 'no-user-gesture-required', devTools: !app.isPackaged } });
  win.removeMenu(); win.setMenuBarVisibility(false);
  if (last?.maximized) win.maximize();
  // Maximizada (doble clic en la franja de arriba o el botón) o pantalla completa: el launcher muestra «Restaurar».
  const sendMax = () => { try { win.webContents.send('win:max', isBig()); } catch { /* ventana cerrada */ } };
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'enter-html-full-screen', 'leave-html-full-screen'] as const) win.on(ev as 'maximize', sendMax);
  // Esc siempre saca de pantalla completa (p. ej. la de un video).
  win.webContents.on('before-input-event', (_e, input) => { if (input.type === 'keyDown' && input.key === 'Escape' && win.isFullScreen()) win.setFullScreen(false); });
  // Al cerrar se guarda el tamaño normal (no el maximizado) y si quedó maximizada.
  win.on('close', () => {
    if (!pack) return;
    try { core.savePrefs(root(), { ...core.loadPrefs(root()), window: { ...win.getNormalBounds(), maximized: win.isMaximized() } }); } catch { /* sin guardar */ }
  });
  // El <title> del HTML no debe pisar el nombre de la serie.
  win.on('page-title-updated', e => e.preventDefault());
  // Los enlaces (p. ej. páginas de mods de CurseForge) se abren en el navegador del sistema, nunca en una
  // ventana de Electron que heredaría el preload y con él window.lp.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) { e.preventDefault(); if (url.startsWith('https://')) shell.openExternal(url); }
  });
  T.window = Date.now();
  win.webContents.once('did-finish-load', () => { T.loaded = Date.now(); });
  if (pack) {
    loadNewsCache(); void refreshNews(); setInterval(() => { void refreshNews(); autoCheck(); }, 5 * 60_000);
    win.on('focus', () => autoCheck());
  }
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);   // solo en desarrollo
  else win.loadFile(path.join(__dirname, '../renderer/index.html'));
});
app.on('window-all-closed', () => app.quit());
// Sin «Mantener conectado»: al cerrar se borran las dos sesiones guardadas (Microsoft y cuenta del launcher).
app.on('before-quit', () => {
  try {
    if (pack && core.loadPrefs(root()).keepSignedIn === false) {
      clearSession(root()); fs.rmSync(path.join(root(), 'account-supabase.bin'), { force: true });
    }
  } catch { /* nada que borrar */ }
});

const frameless = () => true;
const asset = (rel?: string) => rel
  ? 'data:image/png;base64,' + fs.readFileSync(core.safeJoin(payloadDir(), rel)).toString('base64') : undefined;
const packBg = (rel?: string) => { const type = rel ? core.mediaType(rel) : null; return rel && type ? { type, url: `lp-asset://pack/${rel}` } : null; };

// Miembros del Discord de la serie (bloque «Discord» y pantalla de inicio de sesión).
ipcMain.handle('discord', () => { const c = pack?.launcherUi.login?.discordInvite; return c ? core.discordCount(c) : null; });
ipcMain.handle('win:minimize', () => win.minimize());
ipcMain.handle('win:close', () => win.close());
const isBig = () => win.isMaximized() || win.isFullScreen();
ipcMain.handle('win:isMax', () => isBig());
// Maximizar ↔ restaurar (el tamaño normal lo recuerda Windows; de pantalla completa se sale primero).
ipcMain.handle('win:toggleMax', () => {
  if (win.isFullScreen()) win.setFullScreen(false);
  else if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});
// «Mantener conectado» (por defecto sí).
ipcMain.handle('getKeep', () => pack ? core.loadPrefs(root()).keepSignedIn !== false : true);
ipcMain.handle('setKeep', (_e, v: unknown) => { if (pack) core.savePrefs(root(), { ...core.loadPrefs(root()), keepSignedIn: v !== false }); });
// Bocina: lo que eligió el jugador o, si no, lo que puso el creador (reproducción automática y volumen).
ipcMain.handle('getSound', () => {
  const m = pack?.launcherUi.music; const p: core.PlayerPrefs = pack ? core.loadPrefs(root()) : {};
  return { muted: p.soundMuted ?? !(m?.autoplay ?? true), volume: p.soundVolume ?? m?.volume ?? 40 };
});
ipcMain.handle('setSound', (_e, muted: unknown, volume: unknown) => {
  if (!pack) return;
  const v = Math.round(Number(volume));
  core.savePrefs(root(), { ...core.loadPrefs(root()), soundMuted: muted === true, soundVolume: Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 40 });
});
// Tamaño de la ventana del juego («1280x720» o «fullscreen»; sin elegir = el del juego).
ipcMain.handle('getWindowSize', () => pack ? core.loadPrefs(root()).windowSize ?? null : null);
ipcMain.handle('setWindowSize', (_e, v: unknown) => {
  if (!pack) return;
  const s = typeof v === 'string' && /^(\d{3,4}x\d{3,4}|fullscreen)$/.test(v) ? v : undefined;
  core.savePrefs(root(), { ...core.loadPrefs(root()), windowSize: s });
});
// Diagnóstico: cuánto tardó cada paso del arranque y datos del equipo (sin nombre, correo ni archivos).
ipcMain.handle('getTimeline', () => {
  T.ui ??= Date.now();
  const ids = ['start', 'main', 'ready', 'pack', 'window', 'loaded', 'ui'];
  const steps = ids.slice(1).map((id, i) => ({ id, ms: Math.max(0, (T[id] ?? T[ids[i]]!) - (T[ids[i]] ?? T.start)) }));
  return { steps, total: (T.ui ?? Date.now()) - T.start, sys: {
    os: `${os.type()} ${os.release()}`, arch: os.arch(), cpu: os.cpus()[0]?.model?.trim() ?? '?', cores: os.cpus().length,
    ram: `${Math.round(os.totalmem() / 1073741824)} GB`, mc: pack?.minecraft ?? '—', pack: pack ? `${pack.name} v${pack.packVersion}` : '—' } };
});
ipcMain.handle('markUi', () => { T.ui ??= Date.now(); });
// Estado del servidor de la serie (si el creador puso su dirección).
// Servidores del diseño (el general y los de cada bloque «Servidor»): solo se aceptan esas direcciones.
const packServers = () => pack ? core.serverAddresses([pack.launcherUi.layout, pack.launcherUi.loginLayout], pack.launcherUi.server) : [];
ipcMain.handle('serverStatus', async (_e, address?: unknown) => {
  const addr = address == null ? pack?.launcherUi?.server : packServers().find(a => a === address);
  return addr ? core.pingServer(String(addr)) : null;
});
ipcMain.handle('getPack', () => pack
  ? { pack, logoUrl: asset(pack.launcherUi.logo), mascotUrl: asset(pack.launcherUi.mascot), background: packBg(pack.launcherUi.background), frameless: frameless() }
  : { error: payloadError ?? 'Error desconocido' });

// Dos formas de jugar: premium (Microsoft, se restaura sola al abrir) o sin premium con la cuenta del launcher
// (nombre, correo y contraseña; juega en modo offline con su nombre de jugador).
const userView = () => session ? { name: session.name, premium: session.userType === 'msa' } : null;
ipcMain.handle('currentUser', async () => {
  if (!session && pack) await restoreSession().catch(() => false);
  if (!session && pack) { const u = await Promise.resolve().then(() => accounts().current()).catch(() => null); if (u) session = core.offlineSession(u.username); }
  return userView();
});
ipcMain.handle('login', async () => {
  try {
    const a = launcherAuth(pack); const id = a.msClientId;
    // Sin Client ID (el creador no lo puso en el Builder) no hay login premium.
    if (!id) return { error: 'login.premiumOff' };
    if (!(await restoreSession())) {
      // El creador debe tener permiso para usar el inicio de sesión con Microsoft (se comprueba en Supabase).
      if (a.creator && a.supabase) {
        const ok = await core.msAccessOk(a.supabase, a.creator).catch(() => null);
        if (ok === null) return { error: core.MS_CANT_CHECK };
        if (!ok) return { error: core.MS_NOT_ALLOWED };
      }
      const r = await core.loginMicrosoft(id); session = r.session; saveSession(root(), r.refreshToken);
    }
    return userView();
  } catch (e) { return { error: core.friendlyAuthError(e) }; }
});
ipcMain.handle('authStatus', () => { const a = launcherAuth(pack); return { premium: !!a.msClientId, accounts: !!a.supabase }; });
ipcMain.handle('logout', async () => { session = null; clearSession(root()); await accounts().logout().catch(() => {}); });

// Cuenta del launcher (correo y contraseña) en Supabase; la sesión se guarda cifrada con safeStorage.
// Sin Supabase configurado en el pack, NotConfiguredAuth explica que no hay cuentas. Independiente de la cuenta de Microsoft.
let auth: core.AuthService | null = null;
const accounts = () => auth ??= (() => {
  const sb = launcherAuth(pack).supabase;
  return sb ? core.createSupabaseAuth(sb, secretStorage(path.join(root(), 'account-supabase.bin'))) : new core.NotConfiguredAuth();
})();
const accountCall = (fn: () => Promise<unknown>) => fn().then(user => ({ user }), (e: Error) => ({ error: e.message }));
ipcMain.handle('account:current', () => accountCall(() => accounts().current()));
// Sin premium: la cuenta del launcher da la sesión offline con su nombre de jugador.
const offline = async (u: Promise<core.AccountUser>) => { const user = await u; session = core.offlineSession(user.username); return user; };
ipcMain.handle('account:register', (_e, email: string, pw: string, name: string) => accountCall(() => offline(accounts().register(String(email), String(pw), String(name)))));
ipcMain.handle('account:login', (_e, email: string, pw: string) => accountCall(() => offline(accounts().login(String(email), String(pw)))));
ipcMain.handle('account:logout', () => accountCall(async () => { await accounts().logout(); if (session?.userType !== 'msa') session = null; return null; }));

// Idioma elegido por el jugador (player.json); sin pack se usa el del sistema.
ipcMain.handle('getLang', () => pack ? core.loadPrefs(root()).lang ?? null : null);
ipcMain.handle('setLang', (_e, lang: string) => { if (pack && /^[a-z]{2}(-[A-Z]{2})?$/.test(lang)) core.savePrefs(root(), { ...core.loadPrefs(root()), lang }); });
// server: entrar directo a ese servidor (bloque «Servidor»). Se agrega también a la lista de servidores del juego.
// Registro del launcher (<datos>/launcher.log): actualizaciones y sus errores, para soporte.
function log(msg: string) {
  if (!pack) return;
  try {
    const f = path.join(root(), 'launcher.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} ${msg}\n`);
  } catch { /* sin registro */ }
}

// Actualizaciones: se revisan al abrir y otra vez al pulsar JUGAR (una sola a la vez). El jugador ve en qué va
// («Buscando…», «Actualizando a la vN (n %)») y, si falla, el motivo con «Reintentar»; se puede jugar con la versión actual.
type UpdateState = { state: 'checking' } | { state: 'updating'; to: string; done: number; total: number } | { state: 'done'; to: string }
  | { state: 'latest' } | { state: 'error'; reason: string };
let updating: Promise<UpdateState> | null = null;
let playing = false; let lastCheck = 0; let noUrlLogged = false;
// quiet: búsqueda automática con el launcher abierto; solo se avisa si hay versión nueva (sin «Buscando…» ni errores en pantalla).
let quietRun = false;
const sendUpdate = (s: UpdateState) => {
  if (quietRun && (s.state === 'checking' || s.state === 'latest' || s.state === 'error')) return;
  try { win?.webContents.send('update', s); } catch { /* ventana cerrada */ }
};
function checkUpdate(quiet = false): Promise<UpdateState> {
  if (!pack?.updateUrl) {
    // Un .exe exportado sin URL nunca puede actualizarse: queda dicho en launcher.log (hay que reinstalar uno publicado).
    if (!noUrlLogged) { noUrlLogged = true; log(`update: este launcher no tiene URL de actualización (v${pack?.packVersion ?? '?'}); reinstala con un .exe publicado`); }
    return Promise.resolve({ state: 'latest' });
  }
  if (updating) { if (!quiet) quietRun = false; return updating; }
  lastCheck = Date.now(); quietRun = quiet;
  return updating = (async (): Promise<UpdateState> => {
    const from = pack!.packVersion; let to = '';
    sendUpdate({ state: 'checking' }); log(`update: revisando ${pack!.updateUrl} (instalada v${from})${quiet ? ' [auto]' : ''}`);
    try {
      const next = await core.applyUpdate(pack!, payloadDir(),
        (done, total) => sendUpdate({ state: 'updating', to, done, total }),
        v => { to = v; log(`update: hay v${v}`); sendUpdate({ state: 'updating', to: v, done: 0, total: 1 }); },
        // Con llave (0.2.22+): solo se acepta un manifiesto firmado por el creador; si no, se rechaza antes de bajar nada.
        { publicKey: embeddedKey });
      if (!next) { log('update: ya es la última'); const s = { state: 'latest' } as const; sendUpdate(s); return s; }
      pack = next; log(`update: v${from} → v${next.packVersion} lista`);
      const s = { state: 'done', to: next.packVersion } as const; sendUpdate(s); return s;
    } catch (e) {
      const reason = core.updateErrorReason(e);
      log(`update: ERROR ${reason} · ${(e as Error)?.message ?? e}${(e as any)?.cause?.message ? ` · ${(e as any).cause.message}` : ''}`);
      const s = { state: 'error', reason } as const; sendUpdate(s); return s;
    } finally { updating = null; quietRun = false; }
  })();
}
ipcMain.handle('checkUpdate', () => checkUpdate());
// Con el launcher abierto: se vuelve a buscar cada 5 min y al volver a la ventana (máx. una vez por minuto), nunca jugando.
const autoCheck = (gap?: number) => { if (core.autoCheckDue(lastCheck, Date.now(), playing, gap)) void checkUpdate(true); };

// Novedades al momento: news.json junto al manifiesto, al abrir y cada 5 min. Copia en <datos>/news.json para verlas
// sin internet. Si el servidor no tiene news.json (404), valen las del pack.
let remoteNews: core.NewsItem[] | null = null;
const newsCache = () => path.join(root(), 'news.json');
function loadNewsCache() {
  try { remoteNews = core.NewsFileSchema.parse(JSON.parse(fs.readFileSync(newsCache(), 'utf8'))).news; } catch { remoteNews = null; }
}
const currentNews = () => remoteNews ?? pack?.news ?? [];
async function refreshNews() {
  if (!pack?.updateUrl) return;
  try {
    const got = await core.fetchNews(pack.updateUrl); const before = JSON.stringify(currentNews());
    remoteNews = got;
    if (got) fs.writeFileSync(newsCache(), JSON.stringify({ format: 1, news: got })); else fs.rmSync(newsCache(), { force: true });
    if (JSON.stringify(currentNews()) !== before) win?.webContents.send('news', currentNews());
  } catch (e) { log(`news: ${core.updateErrorReason(e)}`); }   // sin red: se queda la copia guardada
}
ipcMain.handle('getNews', () => currentNews());

ipcMain.handle('play', async (_e, server?: unknown) => {
  if (!pack || !session) return { error: 'errors.loginFirst' };
  const join = typeof server === 'string' && pack.game === 'minecraft' ? packServers().find(a => a === server) : undefined;
  let notice: string | undefined;
  playing = true;
  try {
    // Si falla, el aviso sale ya (evento «update») y se juega con la versión instalada.
    await checkUpdate();
    const p = pack!; const s = session!;   // TS pierde el estrechamiento tras el await
    const r = await core.installPack(p, { gameDir: gameDir(), payloadDir: payloadDir(), javaDir: path.join(root(), 'java') },
      pr => win.webContents.send('progress', pr));
    if (r.cleaned) { log(`cleanInstall: respaldo en ${r.cleaned.backup} (${r.cleaned.kept.join(', ') || 'sin mundos'})`); notice ??= 'cleanInstall.notice'; win?.webContents.send('notice', 'cleanInstall.notice'); }
    const missing = r.manual.filter(m => !fs.existsSync(path.join(gameDir(), m.folder, m.file)));
    if (missing.length) return { error: 'errors.manual', manual: missing, notice };
    const prefs = core.loadPrefs(root()); const canChoose = p.performance.playerCanChoose;
    if (canChoose && prefs.tier && core.shouldApplyTier(prefs, p.packVersion)) {
      core.applyTier(gameDir(), prefs.tier, optMod(p), p.minecraft);
      core.savePrefs(root(), { ...prefs, applied: { tier: prefs.tier, packVersion: p.packVersion } });
    }
    // PC con gráficos básicos: la primera vez se mira la tarjeta de video y se usa el modo Baja (lowEnd.ts).
    if (p.game === 'minecraft') {
      const pr = core.loadPrefs(root());
      const gpus = core.needsGpuCheck(pr, p) ? await detectGpus() : [];
      const le = core.lowEndStep(pr, p, () => gpus);
      if (le.apply) core.applyLowEnd(gameDir(), p, optMod(p));
      if (JSON.stringify(le.lowEnd) !== JSON.stringify(pr.lowEnd)) {
        // Si el jugador puede elegir gama y aún no eligió, el menú muestra «Baja».
        const tierToo = le.notice && canChoose && !pr.tier ? { tier: 'low' as const, applied: { tier: 'low' as const, packVersion: p.packVersion } } : {};
        core.savePrefs(root(), { ...pr, lowEnd: le.lowEnd, ...tierToo });
      }
      if (le.notice) { log(`lowEnd: ${gpus.map(g => `${g.name} (${g.vramMb ?? '?'} MB)`).join(', ')}`); notice ??= 'lowEnd.notice'; win?.webContents.send('notice', 'lowEnd.notice'); }
    }
    if (prefs.pendingOptions) {   // lo que el jugador cambió en el launcher gana sobre lo que instaló el pack
      core.patchOptions(gameDir(), prefs.pendingOptions); core.syncModVideo(gameDir(), prefs.pendingOptions);
      core.savePrefs(root(), { ...core.loadPrefs(root()), pendingOptions: undefined });
    }
    // RAM elegida por el jugador (si el creador no la bloqueó) > gama > la recomendada del pack; nunca menos que la
    // mínima del creador ni más de lo que da el PC.
    // Sin RAM propia del jugador, nunca más del tope de su PC (8 GB → 4 GB, 12 GB → 6 GB; launchMemory).
    const totalMb = core.totalRamMb(); const locked = p.launcherUi.features.ramLocked;
    const memory = core.launchMemory(p.memory, { locked, totalMb, chosenMb: prefs.memoryMb,
      tierMb: canChoose && prefs.tier ? core.tierMemory(prefs.tier, p.mods.length).maxMb : null });
    if (join) core.ensureServerListed(gameDir(), { name: p.launcherUi.title ?? p.name, ip: join });
    const { exited } = await core.launchGame({ ...p, memory }, { gameDir: gameDir(), javaPath: r.javaPath, versionId: r.versionId, session: s, server: join,
      player: p.launcherUi.features.variables ? { javaArgs: prefs.javaArgs, env: prefs.env } : undefined, windowSize: prefs.windowSize, totalMb });
    // Qué hace el launcher al abrir el juego: lo que eligió el jugador o, si no, lo que puso el creador.
    const after = core.loadPrefs(root()).afterLaunch ?? p.launcherUi.afterLaunch;
    if (after === 'minimize') win.minimize(); else if (after === 'close') win.hide();
    const res = await exited;
    // «Cerrar»: se oculta mientras se juega y se cierra al salir del juego (si arrancó bien).
    if (after === 'close' && !res.earlyCrash) { setImmediate(() => app.quit()); return { ok: true, notice }; }
    if (after === 'close') win.show(); else if (after === 'minimize') win.restore();
    if (res.earlyCrash) return { error: 'errors.crash', tail: res.tail, notice };
    return { ok: true, notice };
  } catch (e) { return { error: (e as Error).message, notice }; }
  finally { playing = false; }
});
// Opciones del juego editables sin abrirlo. Antes de la primera instalación se ven las del pack; lo que cambie el
// jugador se escribe ya en options.txt y además queda pendiente para reaplicarse tras instalar/actualizar (que
// podría reescribir options.txt con las del pack).
const packOptions = (p: core.Pack) => { const { keybinds, ...rest } = p.options; return { ...rest, ...keybinds }; };
ipcMain.handle('getGameOptions', () => {
  if (!pack) return null;
  const values: Record<string, unknown> = { ...packOptions(pack), ...core.readOptions(gameDir()), ...core.readModVideo(gameDir()) };
  // null en lo pendiente = el jugador lo dejó «como el juego»: se quita.
  for (const [k, v] of Object.entries(core.loadPrefs(root()).pendingOptions ?? {})) if (v == null) delete values[k]; else values[k] = v;
  return { mc: pack.minecraft, values };
});
// Teclas de los mods instalados (con su nombre traducido) y las que ya usa el pack.
ipcMain.handle('getModKeys', () => pack ? core.readModKeys(core.jarsIn(path.join(gameDir(), 'mods')), 'es_es',
  Object.keys({ ...packOptions(pack), ...core.readOptions(gameDir()) }).filter(k => k.startsWith('key_'))) : []);
const perfMod = () => pack ? core.detectOptimizationMod(pack.mods.flatMap(m => [
  ...core.readModIds(path.join(gameDir(), 'mods', path.posix.basename(m.file))), core.modIdFromFileName(m.file)])) : null;
ipcMain.handle('getPerf', () => { const mod = perfMod(); return mod ? { mod, opts: core.readSodiumFile(gameDir(), mod) } : null; });
ipcMain.handle('setPerf', (_e, opts: core.SodiumOpts) => { const mod = perfMod(); if (mod) core.writeSodiumFile(gameDir(), mod, core.readSodiumOpts(core.sodiumConfig(mod, opts).content)); });
ipcMain.handle('setGameOptions', (_e, patch: Record<string, string | number | boolean | null>) => {
  if (!pack) return;
  const clean = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? null]));
  core.patchOptions(gameDir(), clean); core.syncModVideo(gameDir(), clean);
  const prefs = core.loadPrefs(root()); core.savePrefs(root(), { ...prefs, pendingOptions: { ...prefs.pendingOptions, ...clean } });
});
// Skin: solo con cuenta premium (desde un PNG del PC o un enlace directo a la imagen).
const skinCall = async (fn: (s: core.Session) => Promise<unknown>) => {
  if (!session || session.userType !== 'msa') return { error: 'errors.needMicrosoft' };
  try { await fn(session); return { ok: true }; } catch (e) { return { error: (e as Error).message }; }
};
const variantOf = (v: unknown): 'classic' | 'slim' => v === 'slim' ? 'slim' : 'classic';
ipcMain.handle('pickAndUploadSkin', async (_e, variant: unknown) => {
  if (!session || session.userType !== 'msa') return { error: 'errors.needMicrosoft' };
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Skin', extensions: ['png'] }] });
  if (r.canceled) return { error: 'cancelled' };
  return skinCall(s => core.uploadSkin(s, fs.readFileSync(r.filePaths[0]), variantOf(variant)));
});
ipcMain.handle('uploadSkinUrl', (_e, url: unknown, variant: unknown) => skinCall(s => core.uploadSkinUrl(s, String(url ?? '').trim(), variantOf(variant))));
// El diseño del menú y el de la pantalla de inicio de sesión son siempre los del creador (el jugador no los edita).
ipcMain.handle('getLayout', () => pack ? { layout: core.normalizeLayout(pack.launcherUi.layout), loginLayout: core.normalizeLoginLayout(pack.launcherUi.loginLayout) } : null);
ipcMain.handle('openLogs', () => { const d = path.join(gameDir(), 'logs'); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });
ipcMain.handle('openGameFolder', (_e, folder: string) => {
  if (!(core.FOLDERS as readonly string[]).includes(folder)) return;
  const d = path.join(gameDir(), folder); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d);
});
// Variables propias del jugador (argumentos de Java y de entorno), si el creador lo permite.
ipcMain.handle('getVariables', () => pack?.launcherUi.features.variables
  ? { javaArgs: core.loadPrefs(root()).javaArgs ?? [], env: core.loadPrefs(root()).env ?? {} } : null);
ipcMain.handle('setVariables', (_e, javaArgs: unknown[] | null, env: Record<string, unknown> | null) => {
  if (!pack?.launcherUi.features.variables) return;
  const v = core.mergeVariables({ javaArgs: [], env: {} }, { javaArgs: (javaArgs ?? []).map(String), env: Object.fromEntries(Object.entries(env ?? {}).map(([k, x]) => [k, String(x)])) });
  core.savePrefs(root(), { ...core.loadPrefs(root()), ...v });
});
// RAM: el creador pone la mínima y la recomendada; el jugador la sube (hasta lo que da su PC) o la baja hasta la mínima,
// salvo que el creador la haya bloqueado.
ipcMain.handle('getRam', () => {
  if (!pack) return null; const total = core.totalRamMb();
  return { ...core.playerRamRange(core.pcMemory(pack.memory, total), pack.launcherUi.features.ramLocked, total, core.loadPrefs(root()).memoryMb), total };
});
ipcMain.handle('setRam', (_e, mb: number) => {
  if (!pack || pack.launcherUi.features.ramLocked || !Number.isInteger(mb)) return;
  const total = core.totalRamMb(); const r = core.playerRamRange(core.pcMemory(pack.memory, total), false, total, mb);
  core.savePrefs(root(), { ...core.loadPrefs(root()), memoryMb: r.value });
});
const TIERS = ['low', 'medium', 'high'];
// Modo PC básica en Ajustes: se ve si el creador dejó la detección o si ya estaba puesto.
ipcMain.handle('getLowEnd', () => {
  if (!pack || pack.game !== 'minecraft') return null;
  const le = core.loadPrefs(root()).lowEnd;
  return pack.performance.autoLowEnd === false && !le ? null : { on: !!le?.on, detected: !!le?.detected, gpu: le?.gpu ?? null };
});
ipcMain.handle('setLowEnd', (_e, on: unknown) => {
  if (!pack || pack.game !== 'minecraft' || typeof on !== 'boolean') return;
  const prefs = core.loadPrefs(root()); const prev = prefs.lowEnd ?? { on: false, detected: false };
  const installed = fs.existsSync(path.join(gameDir(), '.lp-installed.json'));
  if (on && installed) core.applyLowEnd(gameDir(), pack, optMod(pack));
  if (!on) core.undoLowEnd(gameDir());
  // Sin instalar aún: se aplica al pulsar JUGAR (applied vacío).
  core.savePrefs(root(), { ...prefs, lowEnd: { ...prev, on, applied: on && installed ? pack.packVersion : undefined } });
});
ipcMain.handle('getAfterLaunch', () => pack ? { creator: pack.launcherUi.afterLaunch, player: core.loadPrefs(root()).afterLaunch ?? null } : null);
ipcMain.handle('setAfterLaunch', (_e, v: unknown) => {
  if (!pack) return;
  const prefs = core.loadPrefs(root());
  core.savePrefs(root(), { ...prefs, afterLaunch: v === 'keep' || v === 'minimize' || v === 'close' ? v : undefined });
});
ipcMain.handle('getTier', () => pack ? { canChoose: pack.performance.playerCanChoose,
  tier: core.loadPrefs(root()).tier ?? pack.performance.defaultTier } : null);
ipcMain.handle('setTier', (_e, tier: string) => {
  if (!pack || !TIERS.includes(tier)) return;
  core.savePrefs(root(), { ...core.loadPrefs(root()), tier: tier as core.Tier });
});
