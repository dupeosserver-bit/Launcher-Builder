import { app, session, BrowserWindow, ipcMain, dialog, nativeImage, shell, protocol, Menu, safeStorage, utilityProcess, type UtilityProcess } from 'electron';
import fs from 'node:fs'; import path from 'node:path';
import * as core from '@lp/core';
import type { SearchKind, SortBy, Source } from '@lp/core/src/sources/types';
import os from 'node:os';
import { InstanceStore, prepareTestInstall, resolveConfigDir, planConfigImport, type Branding } from './instances';
import { detectOptimizationMod } from '../shared/optimization';
import { bumpPatch, exeFileName, packFiles, type Draft, type FileKind } from '../shared/draft';
import type { StepId } from '../shared/wizard';
import { ensureDirs, legacyUserDataDirs, migrateUserData } from './dirs';
import { dataRoot, dirs, editionDataFolder } from './paths';
import { exportExe } from './exporter';
import { allowDevtools } from './view';
import { createLog, loggedHandler } from './log';
import { switchIssues } from './switchCheck';
import { diagnosticsText, javaRuntimes, osName, type DiagProject } from './support';
import { syncProjects, supabaseTable, markDeleted, type SyncResult } from './cloud';
import { profile, setName, setAvatar, removeAvatar, changePassword, changeEmail, resendVerification, touchDevice, listDevices,
  signOutOthers, exportData, deleteAccount } from './account';
import { exportAuthFor, msAccessList, setMsAccess } from './msaccess';
import { listCommunity, localIdFor, myRole, reviewList, moderate, reportList, resolveReport, checkPhotos, submitLauncher,
  resubmitLauncher, MAX_PHOTOS, type CommunityForm, type ModerateAction } from './community';
import { saveSettings, loadSettings, curseforgeKey, nexusKey, setCurseforgeKey, maskKey, publicAuth, withAuth, toPortable, fromPortable,
  supabaseKeyProblem, setEdition, getEdition, readEdition, lockedConnections, setSecretCipher, setUpdateServerToken, setUpdateServerUrl, updateServerToken,
  signingKey, signingKeyBackup, importSigningKey, hasSigningKey, type PortableSettings } from './settings';
import { stageExe } from './publish';
import { addRemote, planRemote, searchRemote, versionsRemote, detailsRemote, linkInstance, type Clients } from './sources';
import { detectInstalled } from './games';
import { installedKeys } from '@lp/core/src/mods/links';
import { ALL_GAMES, MINECRAFT, MOD_GAMES, gameById, steamHeaderUrl, wikiImageApi } from '../shared/games';
import { registerGameIpc, nxmFromArgv } from './gamesIpc';
import { readBridge, listInstances, parseLbUrl, lbFromArgv, safeInstanceDir, instanceInfo, LB_PROTOCOL, type MxlInstance } from './mexicanland';
import { spawn } from 'node:child_process';

// Todo en una sola carpeta (%APPDATA%\LauncherBuilder): también los datos de Chromium (idioma y tema de la interfaz).
const D = dirs(); ensureDirs(D);
// Una edición con carpeta propia (demo) no copia nada de las carpetas del Builder normal.
migrateUserData(legacyUserDataDirs(process.env.LB_DATA_DIR ?? (app.isPackaged ? editionDataFolder() ?? undefined : undefined), app.getPath('userData'), app.getPath('appData')), D.app);
app.setPath('userData', D.app);
// Registro de la app (logs/builder.log, sin llaves ni correos): lo usa Ayuda → «Copiar diagnóstico».
const log = createLog(path.join(D.root, 'logs'));
log.info(`Inicio: Launcher Builder ${app.getVersion()} en ${osName()} (${process.arch})`);
process.on('uncaughtException', e => log.error(`uncaughtException: ${e?.stack ?? e}`));
process.on('unhandledRejection', e => log.error(`unhandledRejection: ${(e as Error)?.stack ?? e}`));
// Cada error de un IPC (también los de juegos) queda en el registro con su canal: así «Copiar diagnóstico» dice qué falló.
{ const handle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel: string, fn: Parameters<typeof ipcMain.handle>[1]) => handle(channel, loggedHandler(log, channel, fn)); }
/** Alto de la barra de título propia (los botones de Windows se dibujan encima con titleBarOverlay). */
const TITLEBAR_H = 34;

let win: BrowserWindow; let store: InstanceStore;
/** Recuperación de lo no guardado al arrancar: nombres de los proyectos recuperados (la ventana avisa una vez). */
let recovering: Promise<string[]> = Promise.resolve([]); let recoveredShown = false;

// ───────── Proceso de tareas (worker.ts) ─────────
// Lo pesado (comprimir el .exe, exportar, importar, copiar mods) corre en un utilityProcess para no congelar la ventana.
// Se arranca la primera vez que hace falta; si se cae, las tareas pendientes fallan y la siguiente lo vuelve a arrancar.
type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; progress?: (p: unknown) => void };
type WorkerMsg = { id: number; progress?: unknown; result?: unknown; error?: string };
let worker: UtilityProcess | null = null; let seq = 0;
const pending = new Map<number, Pending>();
function job<T = any>(task: string, args: unknown[], progress?: (p: unknown) => void): Promise<T> {
  if (!worker) {
    const w = worker = utilityProcess.fork(path.join(__dirname, 'worker.js'), [], { serviceName: 'Launcher Builder (tareas)' });
    w.on('message', (m: WorkerMsg) => {
      const p = pending.get(m.id); if (!p) return;
      if ('progress' in m) return p.progress?.(m.progress);
      pending.delete(m.id);
      if (m.error !== undefined) p.reject(new Error(m.error)); else p.resolve(m.result);
    });
    w.on('exit', () => {
      if (worker === w) worker = null;
      for (const p of pending.values()) p.reject(new Error('El proceso de tareas se cerró inesperadamente.'));
      pending.clear();
    });
  }
  const id = ++seq;
  return new Promise<T>((resolve, reject) => { pending.set(id, { resolve, reject, progress }); worker!.postMessage({ id, task, args }); });
}
const toWin = (p: unknown) => win.webContents.send('progress', p);

/** Key de CurseForge: la de este PC; si no hay, se busca por la función curseforge-search del Supabase (con la sesión). */
const cfKey = async (): Promise<string> => {
  const k = curseforgeKey(dataRoot()); if (k) return k;
  const s = loadSettings(dataRoot());
  const token = (await sbClient()?.auth.getSession())?.data.session?.access_token;
  return s.supabaseUrl && s.supabaseAnonKey && token ? core.edgeCurseforgeKey(`${s.supabaseUrl}/functions/v1/curseforge-search`, s.supabaseAnonKey, token) : '';
};
const games = registerGameIpc({ root: dataRoot(), win: () => win, store: () => store, cfKey, job: (t, a) => job(t, a), cacheDir: D.cache });
const clients = (): Clients => ({ modrinth: new core.Modrinth(), curseforge: () => new core.CurseForge(cfKey) });
const settingsView = () => {
  const k = curseforgeKey(dataRoot()); const s = loadSettings(dataRoot()); const ed = getEdition();
  // Solo la edición para amigos fija las conexiones; en la demo cada quien puede poner su llave de CurseForge.
  return { curseforge: { set: !!k, masked: maskKey(k), fixed: lockedConnections() }, msClientId: s.msClientId ?? '', supabaseUrl: s.supabaseUrl ?? '',
    supabaseAnonKey: s.supabaseAnonKey ?? '', dataDir: D.root, rememberSession: s.rememberSession !== false,
    // Mi servidor (VPS): la URL es pública; del token solo se dice si está y sus últimas 4 letras.
    vps: { url: s.updateServer ?? '', set: !!updateServerToken(dataRoot()), masked: maskKey(updateServerToken(dataRoot())) },
    // Edición para amigos: la ventana esconde Conexiones y dice quién lo configuró.
    edition: ed ? { brand: ed.brand, id: ed.id } : null };
};
/** Última exportación: ¿se quitó el inicio con Microsoft por falta de permiso? (la ventana lo avisa). */
let msBlocked = false;
/** auth del pack.json mientras dura fn: Client ID de Microsoft solo si esta cuenta tiene permiso (msaccess.ts). */
const exportAuth = async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
  const r = await exportAuthFor(publicAuth(loadSettings(dataRoot())), sbClient());
  msBlocked = r.msBlocked;
  // La llave pública de firma va en cada .exe: ese launcher solo aceptará actualizaciones firmadas por este creador.
  return withAuth(store.packDir(id), r.auth, fn, signingKey(dataRoot()).publicKey);
};
const safe = <A extends unknown[], R>(fn: (...a: A) => Promise<R> | R) => async (...a: A) => {
  try { return await fn(...a); } catch (e) { return { error: (e as Error).message }; }   // el registro lo apunta ipcMain.handle
};

// lp-asset://<instancia>/<ruta del pack>: vídeo de fondo para la vista previa (con Range, que <video> necesita).
protocol.registerSchemesAsPrivileged([{ scheme: 'lp-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// Una sola ventana: si Windows abre otra copia (p. ej. con un enlace nxm:// de Nexus), se le pasa el enlace a esta.
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }   // la 2.a copia no debe llegar a recoverDrafts()
app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  const nxm = nxmFromArgv(argv); if (nxm) void games.handleNxm(nxm);
  const lb = lbFromArgv(argv); if (lb) mxlRequest(lb);
});
app.on('open-url', (e, url) => {
  if (/^nxm:/i.test(url)) { e.preventDefault(); void games.handleNxm(url); }
  else if (url.toLowerCase().startsWith(`${LB_PROTOCOL}://`)) { e.preventDefault(); mxlRequest(url); }
});

// 0.2.37 · Mexicanland Launcher (fork de Prism). launcherbuilder://importar-instancia?ruta=…&nombre=…
// Nunca importa solo: valida la ruta (dentro de las carpetas del launcher) y le pide a la ventana que pregunte.
type MxlAsk = { ask?: MxlInstance; error?: string };
let mxlPending: MxlAsk | null = null;
function mxlRequest(url: string) {
  const p = parseLbUrl(url); let ev: MxlAsk;
  if (!p) { log.warn(`launcherbuilder://: enlace no válido`); ev = { error: 'mxl.badLink' }; }
  else {
    const br = readBridge();
    if (!br) ev = { error: 'mxl.noLauncher' };
    else try { ev = { ask: instanceInfo(safeInstanceDir(p.ruta, br.folders), p.nombre) }; }
    catch (e) { log.warn(`launcherbuilder://: ${(e as Error).message}`); ev = { error: (e as Error).message }; }
  }
  // La ventana puede no estar lista (la app se abrió con el enlace): lo recoge al montar con «mxlPending».
  mxlPending = ev; if (win && !win.isDestroyed()) win.webContents.send('mxl-event', ev);
}
function registerLbProtocol() {
  try {
    const dev = process.defaultApp && process.argv[1];
    const ok = dev ? app.isDefaultProtocolClient(LB_PROTOCOL, process.execPath, [path.resolve(process.argv[1])]) : app.isDefaultProtocolClient(LB_PROTOCOL);
    if (!ok) { if (dev) app.setAsDefaultProtocolClient(LB_PROTOCOL, process.execPath, [path.resolve(process.argv[1])]); else app.setAsDefaultProtocolClient(LB_PROTOCOL); }
  } catch (e) { log.warn(`launcherbuilder://: no se pudo registrar (${(e as Error).message})`); }
}

app.whenReady().then(() => {
  // Video de YouTube (fondo/música): el reproductor necesita un Referer (desde file:// no hay; si no, error 153).
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: core.YT_FRAME_URLS }, (d, cb) => cb({ requestHeaders: core.withYoutubeReferer(d.requestHeaders) }));
  // Edición para amigos: conexiones fijas de edition.json (junto al programa); en desarrollo, LB_EDITION_FILE.
  setEdition(readEdition(app.isPackaged ? path.join(process.resourcesPath, 'edition.json') : process.env.LB_EDITION_FILE ?? ''));
  // La key de CurseForge se guarda cifrada por Windows (safeStorage solo funciona con la app lista).
  setSecretCipher({ available: () => safeStorage.isEncryptionAvailable(), encrypt: t => safeStorage.encryptString(t), decrypt: b => safeStorage.decryptString(b) });
  // Lo que quedó sin guardar en la sesión anterior (cerró o se cayó) se guarda ahora; la lista espera a que termine.
  store = new InstanceStore(dataRoot()); recovering = store.recoverDrafts().catch(() => []);
  protocol.handle('lp-asset', req => {
    try {
      const u = new URL(req.url);
      // lp-asset://steam-art/<archivo> = imágenes de los juegos (caché de Steam y Wikipedia).
      if (u.hostname === 'steam-art') return core.fileResponse(core.safeJoin(path.join(D.cache, 'steam-art'), decodeURIComponent(u.pathname.slice(1))), req.headers.get('range'));
      // lp-asset://app-wallpaper/<archivo> = fondo de pantalla de la interfaz (LauncherBuilder/wallpaper).
      if (u.hostname === 'app-wallpaper') return core.fileResponse(core.safeJoin(path.join(D.root, 'wallpaper'), decodeURIComponent(u.pathname.slice(1))), req.headers.get('range'));
      return core.fileResponse(core.safeJoin(store.packDir(u.hostname), decodeURIComponent(u.pathname.slice(1))), req.headers.get('range'));
    } catch { return new Response('Forbidden', { status: 403 }); }
  });
  // Sin marco de Windows: la barra de título la dibuja la interfaz; los botones (minimizar, cerrar…) van encima.
  win = new BrowserWindow({ width: 1100, height: 720, minWidth: 900, minHeight: 600, title: 'Launcher Builder',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0b0a10', symbolColor: '#a5a2b6', height: TITLEBAR_H },
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), devTools: allowDevtools(app.isPackaged) } });
  // Cerrar con cambios sin guardar: se guardan antes de cerrar (sin preguntar). Si algo falla (archivo en uso),
  // la copia de trabajo se queda en disco y se recupera al volver a abrir.
  let closing = false;
  win.on('close', e => {
    if (closing || !store.dirtyIds().length) return;
    e.preventDefault(); closing = true;
    void Promise.allSettled(store.dirtyIds().map(id => store.commit(id))).finally(() => win.destroy());
  });
  // Errores de la ventana y cierres inesperados también van al registro.
  // Electron 35+: los datos vienen en el evento (los argumentos sueltos quedaron obsoletos).
  win.webContents.on('console-message', e => { if (e.level === 'error') log.error(`ventana: ${e.message} (${path.basename(e.sourceId)}:${e.lineNumber})`); });
  win.webContents.on('render-process-gone', (_e, d) => log.error(`ventana cerrada: ${d.reason}`));
  // Sin File/Edit/View/Window/Help: lo útil de "Ver" está en Ajustes y en los atajos de abajo.
  Menu.setApplicationMenu(null); win.removeMenu();
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(loadSettings(dataRoot()).zoom ?? 1));
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key.toLowerCase(); const ctrl = i.control || i.meta;
    const a = k === 'f11' ? 'fullscreen' : k === 'f5' || (ctrl && k === 'r') ? 'reload' : ctrl && i.shift && k === 'i' ? 'devtools'
      : ctrl && (k === '+' || k === '=') ? 'zoomIn' : ctrl && k === '-' ? 'zoomOut' : ctrl && k === '0' ? 'zoomReset' : null;
    if (a) { e.preventDefault(); viewAction(a); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  // Soltar un archivo fuera de la zona de arrastre no debe navegar la ventana a file://
  win.webContents.on('will-navigate', e => e.preventDefault());
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);   // solo en desarrollo
  else win.loadFile(path.join(__dirname, '../renderer/index.html'));
  // Arrancado por un nxm:// (la app estaba cerrada): se procesa cuando la ventana ya puede recibir avisos.
  const nxm = nxmFromArgv(process.argv); if (nxm) win.webContents.once('did-finish-load', () => void games.handleNxm(nxm));
  // 0.2.37: registrar launcherbuilder:// (para el botón «Abrir en Launcher Builder» de Mexicanland) y atender el que trajo al abrir.
  registerLbProtocol();
  const lb = lbFromArgv(process.argv); if (lb) mxlRequest(lb);
});
app.on('window-all-closed', () => app.quit());

/** Acciones del antiguo menú "Ver". Devuelve el zoom actual (se guarda en config.json). */
function viewAction(a: string): number {
  const wc = win.webContents; const z = wc.getZoomFactor();
  const setZoom = (v: number) => { const n = Math.min(2, Math.max(0.5, Math.round(v * 10) / 10)); wc.setZoomFactor(n); saveSettings(dataRoot(), { zoom: n }); return n; };
  switch (a) {
    case 'zoomIn': return setZoom(z + 0.1);
    case 'zoomOut': return setZoom(z - 0.1);
    case 'zoomReset': return setZoom(1);
    case 'fullscreen': win.setFullScreen(!win.isFullScreen()); break;
    case 'reload': wc.reload(); break;
    case 'devtools': if (allowDevtools(app.isPackaged)) wc.toggleDevTools(); break;
  }
  return z;
}
ipcMain.handle('view', (_e, a: string) => viewAction(String(a)));

// Fondo de pantalla de la interfaz (Ajustes → Apariencia): una copia en LauncherBuilder/wallpaper.
const wallView = () => { const s = loadSettings(dataRoot()); return { url: s.wallpaper ? `lp-asset://app-wallpaper/${s.wallpaper}` : null, dim: s.wallDim ?? 55 }; };
ipcMain.handle('wallpaper', safe(async (_e: unknown, action: 'get' | 'pick' | 'clear' | 'dim', v?: number) => {
  const dir = path.join(D.root, 'wallpaper');
  if (action === 'pick') {
    // Se copia el archivo original (sin recomprimir ni escalar): la imagen o el video se ven a su calidad real.
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Imagen, GIF o video', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm'] }] });
    if (r.canceled) return wallView();
    const file = `wall-${Date.now()}${path.extname(r.filePaths[0]).toLowerCase()}`;
    await fs.promises.rm(dir, { recursive: true, force: true }); await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.copyFile(r.filePaths[0], path.join(dir, file)); saveSettings(dataRoot(), { wallpaper: file });
  } else if (action === 'clear') { await fs.promises.rm(dir, { recursive: true, force: true }); saveSettings(dataRoot(), { wallpaper: undefined }); }
  else if (action === 'dim') saveSettings(dataRoot(), { wallDim: Math.min(90, Math.max(0, Number(v) || 0)) });
  return wallView();
}));

// Proyectos de otros juegos: el número real de mods (bajados y puestos en el juego) y el nombre del juego.
ipcMain.handle('list', async () => { await recovering; return store.list().map(s => s.game === MINECRAFT.id ? s
  : { ...s, ...games.modCount(s.id, s.game), gameName: gameById(s.game, games.extraGames())?.name ?? s.game }); });
ipcMain.handle('recovered', async () => { const r = await recovering; if (recoveredShown) return []; recoveredShown = true; return r; });
// Estado del servidor de Minecraft del menú (en línea, jugadores, MOTD).
// Explorar: qué contenido tiene ya cada proyecto de Minecraft («fuente:id», también el de la otra página) para «Ya instalado».
ipcMain.handle('projectKeys', safe(async (_e: unknown, ids: string[]) => Object.fromEntries((Array.isArray(ids) ? ids : []).slice(0, 200).map(id => {
  try { const { draft } = store.savedData(String(id)); return [String(id), [...draft.mods, ...draft.resourcePacks, ...draft.shaderPacks].flatMap(installedKeys)]; }
  catch { return [String(id), []]; }
}))));
ipcMain.handle('serverStatus', safe(async (_e: unknown, address: string) => core.pingServer(String(address))));
ipcMain.handle('duplicate', safe((_e: unknown, id: string, suffix?: string) => store.duplicate(String(id), String(suffix || '(copia)').slice(0, 30))));
ipcMain.handle('openProjectDir', safe(async (_e: unknown, id: string) => { await shell.openPath(store.savedPath(String(id))); return { ok: true }; }));
// Novedades del launcher: se editan desde Inicio sin abrir el proyecto.
ipcMain.handle('news', safe(async (_e: unknown, id: string) => store.news(id)));
ipcMain.handle('setNews', safe(async (_e: unknown, id: string, news: any[]) => {
  if (!Array.isArray(news) || news.length > 50) throw new Error('Demasiadas novedades (máximo 50).');
  // Solo los campos conocidos, con su tamaño máximo (lo que llega de la ventana no se guarda tal cual).
  const clean = news.map(n => ({ id: String(n.id).slice(0, 40), title: String(n.title ?? '').trim().slice(0, 120), text: String(n.text ?? '').slice(0, 2000),
    at: Math.trunc(Number(n.at) || Date.now()), hidden: !!n.hidden, until: n.until == null ? null : Math.trunc(Number(n.until)) || null }));
  if (clean.some(n => !n.title || !n.id)) throw new Error('Cada novedad necesita un título.');
  store.setNews(id, clean);
  // Con «Mi servidor (VPS)» como destino, news.json sube ya y los launchers lo leen al momento.
  // Si falla, quedan guardadas igual (llegan con la siguiente publicación) y se avisa por qué.
  const draft = store.savedData(id).draft; const vps = vpsTarget(draft);
  if (!vps) return { ok: true, news: clean, sent: 'local' as const };
  try {
    const token = updateServerToken(dataRoot()); if (!token) throw new Error('vps.err.noToken');
    await core.uploadNews({ base: vps, packId: draft.id, token, news: clean });
    return { ok: true, news: clean, sent: 'vps' as const };
  } catch (e) { return { ok: true, news: clean, sent: 'error' as const, sendError: (e as Error).message }; }
}));
// Colores de los botones de Windows según el tema de la interfaz.
ipcMain.handle('titlebar', (_e, color: string, symbol: string) => {
  const ok = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  if (ok(color) && ok(symbol)) win?.setTitleBarOverlay({ color, symbolColor: symbol, height: TITLEBAR_H });
});
// «Terminar» el asistente: queda marcado y guardado.
ipcMain.handle('finish', safe(async (_e: unknown, id: string) => { store.setMeta(id, { finished: true }); await store.commit(id); return { ok: true }; }));
// Instancia nueva, opcionalmente con una plantilla de estilo y diseño del menú.
// name es el nombre de ejemplo («Nueva serie»): hasta que se cambie (o se añada algo propio) el proyecto no se guarda.
ipcMain.handle('create', async (_e, name: string, tpl?: string, game?: string) => {
  const id = store.create(name, true);
  // Proyecto de otro juego: solo cambia el juego (y su AppID de Steam para abrirlo); los pasos los decide visibleSteps.
  const g = game && game !== MINECRAFT.id ? gameById(String(game), games.extraGames()) : undefined;
  if (g) {
    games.remember(g); const { draft } = store.load(id); store.save(id, { ...draft, game: g.id.replace(/[^a-z0-9-]/g, '').slice(0, 30), ...(g.appid ? { steamAppId: g.appid } : {}) });
    // Lo bajado en Explorar con «Solo bajar» NO entra solo: el paso Mods ofrece «Pasarlos a este proyecto».
  }
  if ((core.TEMPLATES as readonly string[]).includes(String(tpl))) {
    const { draft } = store.load(id);
    store.save(id, { ...draft, launcherUi: core.applyTemplate(draft.launcherUi, tpl as core.TemplateId) });
  }
  // Minecraft: la versión recomendada (la estable más nueva) ya queda puesta y guardada en el borrador.
  if (!g) {
    const rel = await Promise.race([core.listMinecraftReleases().catch(() => [] as string[]), new Promise<string[]>(r => setTimeout(() => r([]), 4000))]);
    const { draft } = store.load(id); if (rel[0] && !draft.minecraft) store.save(id, { ...draft, minecraft: rel[0] });
  }
  // Así, con su juego y plantilla, cuenta como vacío: si se sale sin tocar nada, no queda un proyecto vacío.
  store.markBlank(id);
  return id;
});

// ───────── Temas (.lbtheme): estilo guardado para reutilizar o compartir ─────────
const themesDir = () => { const d = path.join(dataRoot(), 'themes'); fs.mkdirSync(d, { recursive: true }); return d; };
const themeSlug = (n: string) => (n.normalize('NFD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'tema').slice(0, 30);
ipcMain.handle('themes', () => fs.readdirSync(themesDir()).filter(f => f.endsWith('.lbtheme')).flatMap(file => {
  try { return [{ file, theme: core.parseThemeFile(fs.readFileSync(path.join(themesDir(), file), 'utf8')) }]; } catch { return []; }   // uno roto no rompe la lista
}));
const writeTheme = (th: unknown) => {
  const t = core.ThemeFileSchema.parse(th);
  const file = `${themeSlug(t.name)}-${Date.now()}.lbtheme`;
  fs.writeFileSync(path.join(themesDir(), file), JSON.stringify(t, null, 2));
  return t;
};
ipcMain.handle('saveTheme', safe((_e: unknown, th: unknown) => { writeTheme(th); return { ok: true }; }));
ipcMain.handle('deleteTheme', safe((_e: unknown, file: string) => {
  if (!/^[\w-]+\.lbtheme$/.test(String(file))) throw new Error('theme.invalid');
  fs.rmSync(core.safeJoin(themesDir(), String(file)), { force: true });
  return { ok: true };
}));
ipcMain.handle('exportTheme', safe(async (_e: unknown, th: unknown) => {
  const t = core.ThemeFileSchema.parse(th);
  const r = await dialog.showSaveDialog(win, { defaultPath: `${themeSlug(t.name)}.lbtheme`, filters: [{ name: 'Tema del Launcher Builder', extensions: ['lbtheme'] }] });
  if (!r.canceled && r.filePath) fs.writeFileSync(r.filePath, JSON.stringify(t, null, 2));
  return { ok: true };
}));
ipcMain.handle('importTheme', safe(async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Tema del Launcher Builder', extensions: ['lbtheme'] }] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > core.MAX_THEME_BYTES) throw new Error('theme.tooBig');
  return { theme: writeTheme(core.parseThemeFile(fs.readFileSync(r.filePaths[0], 'utf8'))) };
}));

ipcMain.handle('load', (_e, id: string) => store.load(id));
ipcMain.handle('open', safe((_e: unknown, id: string) => store.open(id)));
ipcMain.handle('commit', safe(async (_e: unknown, id: string) => { await store.commit(id); return { ok: true }; }));
// Un proyecto nuevo que nunca se guardó se descarta entero: también su carpeta game-mods/<id> (así su id no hereda nada).
ipcMain.handle('discard', async (_e, id: string) => { const never = !store.isSaved(id); await store.discard(id); if (never) games.forget(id); });
ipcMain.handle('remove', (_e, id: string) => {
  // Borrado en la PC: su fila de la nube se borra en la próxima sincronización (no «revive» desde el celular).
  try { markDeleted(dataRoot(), store.savedData(id).meta.cloudId); } catch { /* nunca se guardó */ }
  games.forget(id);   // otro juego: quita del juego lo que se puso y borra sus archivos bajados
  return store.remove(id);
});

// ───────── Comunidad ─────────
const sbClient = (): any => (accounts() as { client?: unknown }).client ?? null;
ipcMain.handle('communityList', safe(async (_e: unknown, which: string) => {
  const c = sbClient(); if (!c) return { off: true };
  const list = await listCommunity(c, which === 'mine' ? 'mine' : 'approved');
  return which === 'mine' ? list.map(it => ({ ...it, localId: localIdFor(store, it.project) })) : list;
}));
ipcMain.handle('myRole', safe(async () => { const c = sbClient(); return c ? myRole(c) : null; }));
ipcMain.handle('communityReview', safe(async (_e: unknown, status: string) => {
  const c = sbClient(); if (!c) return { off: true };
  return reviewList(c, ['en_revision', 'aprobado', 'rechazado', 'oculto'].includes(status) ? status : 'en_revision');
}));
ipcMain.handle('communityModerate', safe(async (_e: unknown, id: string, action: ModerateAction, reason?: string) => {
  const c = sbClient(); if (!c) throw new Error('community.needLogin');
  if (!['approve', 'reject', 'hide', 'delete'].includes(action)) throw new Error('Acción no válida.');
  await moderate(c, String(id), action, String(reason ?? ''));
  return { ok: true };
}));
ipcMain.handle('communityReports', safe(async () => { const c = sbClient(); return c ? reportList(c) : []; }));
ipcMain.handle('communityResolveReport', safe(async (_e: unknown, id: string) => { const c = sbClient(); if (c) await resolveReport(c, String(id)); return { ok: true }; }));
// Fotos para la ficha: se eligen aquí y la ventana recibe una vista previa (data: URL) y la ruta para enviarlas.
ipcMain.handle('communityPhotos', safe(async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Imágenes (PNG, JPG, WebP)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (r.canceled) return null;
  return checkPhotos(r.filePaths.slice(0, MAX_PHOTOS)).map(p => ({ path: p, url: `data:image/${path.extname(p).slice(1).replace('jpg', 'jpeg')};base64,${fs.readFileSync(p).toString('base64')}` }));
}));
const communityForm = (form: any): CommunityForm => ({ description: String(form?.description ?? ''),
  tags: Array.isArray(form?.tags) ? form.tags.map(String) : [], photos: Array.isArray(form?.photos) ? form.photos.map(String) : [],
  icon: typeof form?.icon === 'string' ? form.icon : null, cover: typeof form?.cover === 'string' ? form.cover : null });
ipcMain.handle('communitySubmit', safe(async (_e: unknown, id: string, form: unknown) => {
  const c = sbClient(); if (!c) throw new Error('community.needLogin');
  return submitLauncher(c, store, String(id), communityForm(form));
}));
ipcMain.handle('communityResubmit', safe(async (_e: unknown, communityId: string, id: string, form: unknown) => {
  const c = sbClient(); if (!c) throw new Error('community.needLogin');
  return resubmitLauncher(c, store, String(communityId), String(id), communityForm(form));
}));

// Proyectos en la nube: una sola sincronización a la vez (pulsar dos veces espera a la que ya corre).
let syncing: Promise<SyncResult> | null = null;
ipcMain.handle('cloudSync', safe(async () => {
  const c = (accounts() as { client?: unknown }).client; if (!c) return { off: true };
  return syncing ??= syncProjects(store, dataRoot(), supabaseTable(c)).finally(() => { syncing = null; });
}));
ipcMain.handle('isDirty', (_e, id: string) => store.isDirty(id));
ipcMain.handle('isSaved', (_e, id: string) => store.isSaved(String(id)));
ipcMain.handle('save', safe((_e: unknown, id: string, d: Draft, step?: StepId) => store.save(id, d, step)));
ipcMain.handle('branding', (_e, id: string) => ({ logo: store.brandingDataUrl(id, 'logo'), background: store.brandingDataUrl(id, 'background'),
  icon: store.brandingDataUrl(id, 'icon'), mascot: store.brandingDataUrl(id, 'mascot') }));
const EXT: Record<FileKind, string> = { mods: 'jar', resourcepacks: 'zip', shaderpacks: 'zip' };
ipcMain.handle('pickFiles', safe(async (_e: unknown, id: string, kind: FileKind, title?: string) => {
  const r = await dialog.showOpenDialog(win, { title: String(title || '').slice(0, 80) || undefined, properties: ['openFile', 'multiSelections'],
    filters: [{ name: kind === 'mods' ? 'Mods (.jar)' : 'Packs (.zip)', extensions: [EXT[kind]] }] });
  return r.canceled ? null : job('addFiles', [dataRoot(), id, kind, r.filePaths]);
}));
ipcMain.handle('clearImage', safe((_e: unknown, id: string, which: Branding) => store.clearBranding(id, which)));
ipcMain.handle('pickImage', async (_e, id: string, which: Branding) => {
  const video = which === 'background';   // el fondo admite también vídeo
  const r = await dialog.showOpenDialog(win, { filters: [{ name: video ? 'Imagen o vídeo' : 'Imagen',
    extensions: video ? ['png', 'jpg', 'jpeg', 'mp4', 'webm'] : ['png', 'jpg', 'jpeg'] }] });
  if (r.canceled) return null;
  if (video && core.mediaType(r.filePaths[0]) === 'video') {
    const draft = store.setBrandingFile(id, which, r.filePaths[0]);
    // Un vídeo de fondo suena por defecto (el creador lo puede silenciar en el paso Menú).
    if (which === 'background' && !draft.launcherUi.bgSound) { draft.launcherUi.bgSound = true; store.save(id, draft); }
    return { draft, url: store.brandingDataUrl(id, which) };
  }
  const img = nativeImage.createFromPath(r.filePaths[0]); if (img.isEmpty()) return { error: 'No se pudo leer la imagen.' };
  const draft = store.setBranding(id, which, img.toPNG());
  return { draft, url: store.brandingDataUrl(id, which) };
});
// Música de fondo del launcher (solo archivos que elige el creador; nada de internet).
ipcMain.handle('pickMusic', safe(async (_e: unknown, id: string) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Música (MP3 / OGG)', extensions: ['mp3', 'ogg'] }] });
  return r.canceled ? null : store.addMusic(id, r.filePaths);
}));
ipcMain.handle('removeMusic', safe((_e: unknown, id: string, rel: string) => store.removeMusic(id, String(rel))));
// Imagen/GIF o vídeo de un elemento del diseño del menú (plantilla del creador): se copia dentro del pack.
ipcMain.handle('pickLayoutMedia', safe(async (_e: unknown, id: string, kind: 'image' | 'video') => {
  const r = await dialog.showOpenDialog(win, { filters: [kind === 'video' ? { name: 'Vídeo', extensions: ['mp4', 'webm'] }
    : { name: 'Imagen / GIF', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
  return r.canceled ? null : { src: store.addLayoutMedia(id, r.filePaths[0]) };
}));
ipcMain.handle('addFiles', safe((_e: unknown, id: string, kind: FileKind, paths: string[]) => job('addFiles', [dataRoot(), id, kind, paths])));
// Modpack propio (archivo .zip/.mrpack o carpeta de una instancia) → dentro de la instancia abierta.
ipcMain.handle('importOwnModpack', safe(async (_e: unknown, id: string, from: 'file' | 'folder') => {
  const r = from === 'file'
    ? await dialog.showOpenDialog(win, { title: 'Elige tu modpack', filters: [{ name: 'Modpack (CurseForge .zip / Modrinth .mrpack)', extensions: ['zip', 'mrpack'] }] })
    : await dialog.showOpenDialog(win, { title: 'Elige la carpeta de tu instancia o de .minecraft', properties: ['openDirectory'] });
  if (r.canceled) return null;
  const res = from === 'file' ? await job<{ warnings: string[] }>('importModpack', [dataRoot(), r.filePaths[0], await cfKey(), id], toWin)
    : await job<{ warnings: string[] }>('importFolder', [dataRoot(), id, r.filePaths[0]]);
  return { draft: store.load(id).draft, warnings: res.warnings };
}));
// «Actualizar desde modpack…»: versión nueva del modpack dentro de este proyecto, sin perder lo configurado.
// Primero se prepara y se compara (resumen); con «Actualizar» se aplica (con respaldo para Deshacer).
ipcMain.handle('modpackUpdatePlan', safe(async (_e: unknown, id: string, title: string) => {
  const r = await dialog.showOpenDialog(win, { title: String(title || 'Modpack'), filters: [{ name: 'Modpack (Modrinth .mrpack / CurseForge .zip)', extensions: ['mrpack', 'zip'] }] });
  if (r.canceled) return null;
  const plan = await job('modpackUpdatePlan', [dataRoot(), id, r.filePaths[0], await cfKey()], toWin);
  return { ...plan, file: path.basename(r.filePaths[0]) };
}));
ipcMain.handle('modpackUpdateApply', safe(async (_e: unknown, id: string, token: string, opts: { useModpackOptions?: boolean; dropOldConfigs?: boolean }) =>
  job('modpackUpdateApply', [dataRoot(), id, String(token), { useModpackOptions: !!opts?.useModpackOptions, dropOldConfigs: !!opts?.dropOldConfigs }])));
ipcMain.handle('modpackUpdateCancel', safe(async (_e: unknown, token: string) => job('modpackUpdateCancel', [String(token)])));
ipcMain.handle('modpackUpdateUndo', safe(async (_e: unknown, id: string, stamp: string) => job('modpackUpdateUndo', [dataRoot(), id, String(stamp)])));
ipcMain.handle('removeFile', safe((_e: unknown, id: string, kind: FileKind, file: string) => store.removeFile(id, kind, file)));
ipcMain.handle('getSettings', () => settingsView());
// Ajustes → Conexiones: Client ID de Microsoft y Supabase (públicos; van en el pack al exportar).
ipcMain.handle('setApiSettings', safe(async (_e: unknown, patch: { msClientId?: string; supabaseUrl?: string; supabaseAnonKey?: string }) => {
  const ed = getEdition(); if (ed && lockedConnections()) throw new Error(`En esta edición las conexiones las configura ${ed.brand}.`);
  const p = { msClientId: String(patch?.msClientId ?? '').trim(), supabaseUrl: String(patch?.supabaseUrl ?? '').trim().replace(/\/+$/, ''),
    supabaseAnonKey: String(patch?.supabaseAnonKey ?? '').trim() };
  if (p.msClientId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.msClientId))
    throw new Error('El Client ID de Azure debe ser un GUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).');
  if (p.supabaseUrl && !/^https:\/\/[^\s/]+$/.test(p.supabaseUrl)) throw new Error('La URL de Supabase debe ser https://<proyecto>.supabase.co');
  if (!!p.supabaseUrl !== !!p.supabaseAnonKey) throw new Error('Para Supabase necesitas la URL y la anon key.');
  const keyProblem = supabaseKeyProblem(p.supabaseAnonKey); if (keyProblem) throw new Error(keyProblem);
  saveSettings(dataRoot(), p);
  auth = null;   // la cuenta se vuelve a conectar con el Supabase nuevo
  return settingsView();
}));
ipcMain.handle('openDataDir', () => shell.openPath(D.root));
/** Tamaño de una carpeta (bytes), sin fallar si algo desaparece mientras se cuenta. */
const dirSize = async (dir: string): Promise<number> => {
  let n = 0;
  for (const e of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [] as fs.Dirent[])) {
    const p = path.join(dir, e.name);
    n += e.isDirectory() ? await dirSize(p) : (await fs.promises.stat(p).catch(() => ({ size: 0 }))).size;
  }
  return n;
};
/** Proyecto abierto (o el último editado) para el diagnóstico: juego, loader y versión, sin nombre ni rutas. */
const diagProject = (): DiagProject | null => {
  const open = store.openIds()[0]; const id = open ?? store.list()[0]?.id; if (!id) return null;
  try {
    const { draft } = open ? store.load(id) : store.savedData(id); const game = draft.game ?? MINECRAFT.id;
    return { open: !!open, game: gameById(game, games.extraGames())?.name ?? game, ...(game === MINECRAFT.id
      ? { loader: draft.loader.type, loaderVersion: 'version' in draft.loader ? draft.loader.version : '', minecraft: draft.minecraft || '', mods: draft.mods.length }
      : { mods: games.modCount(id, game).mods }) };
  } catch { return null; }
};
// Ayuda: diagnóstico para soporte (sin llaves ni correos) y abrir la carpeta del registro.
ipcMain.handle('support:diagnostics', safe(async (_e: unknown, lang: string) => {
  const s = loadSettings(dataRoot()); const inst = await detectInstalled().catch(() => null);
  return diagnosticsText({ version: app.getVersion(), os: osName(), arch: process.arch, lang: String(lang || 'es'), dataDir: D.root,
    isolated: !!process.env.LB_DATA_DIR, java: javaRuntimes(D.java), minecraft: !!inst?.minecraft,
    games: inst ? [...inst.steam, ...inst.epic].map(g => g.name).sort() : [],
    conn: { curseforge: !!curseforgeKey(dataRoot()), nexus: !!nexusKey(dataRoot()), microsoft: !!s.msClientId, supabase: !!(s.supabaseUrl && s.supabaseAnonKey) },
    project: diagProject(), log: log.tail(40) });
}));
ipcMain.handle('support:openLogs', () => { fs.mkdirSync(path.dirname(log.file), { recursive: true }); return shell.openPath(path.dirname(log.file)); });
ipcMain.handle('appInfo', async () => ({ version: app.getVersion(), dataDir: D.root, cacheBytes: await dirSize(D.cache), devtools: allowDevtools(app.isPackaged) }));
ipcMain.handle('clearCache', safe(async () => {
  const before = await dirSize(D.cache);
  for (const e of await fs.promises.readdir(D.cache).catch(() => [] as string[])) await fs.promises.rm(path.join(D.cache, e), { recursive: true, force: true }).catch(() => {});
  return { freed: before - await dirSize(D.cache) };
}));
// Ajustes → Avanzado: guardar/cargar los ajustes en un archivo (sin la key de CurseForge).
ipcMain.handle('exportSettings', safe(async (_e: unknown, ui?: PortableSettings['ui']) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: 'launcher-builder-ajustes.json', filters: [{ name: 'Ajustes', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, JSON.stringify(toPortable(loadSettings(dataRoot()), ui), null, 2));
  return { ok: true };
}));
ipcMain.handle('importSettings', safe(async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Ajustes', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = fromPortable(JSON.parse(await fs.promises.readFile(r.filePaths[0], 'utf8')));
  saveSettings(dataRoot(), { ...p.api, ...(p.wallDim != null ? { wallDim: p.wallDim } : {}) });
  auth = null;
  return { ok: true, ui: p.ui ?? {}, settings: settingsView() };
}));
// Estado de las conexiones (Ajustes): CurseForge, Microsoft y Supabase (pausado, llave mala…).
ipcMain.handle('connStatus', async () => {
  const s = loadSettings(dataRoot()); const k = await cfKey();
  const cf = !k ? 'unset' : await new core.CurseForge(k).test().then(() => 'ok', (e: Error) => /no es válida/.test(e.message) ? 'invalid' : 'error');
  let sb = 'unset';
  if (s.supabaseUrl && s.supabaseAnonKey && supabaseKeyProblem(s.supabaseAnonKey)) sb = 'badKey';
  else if (s.supabaseUrl && s.supabaseAnonKey) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 7000);
    sb = await fetch(`${s.supabaseUrl}/auth/v1/health`, { headers: { apikey: s.supabaseAnonKey }, signal: ctl.signal })
      .then(r => r.ok ? 'ok' : r.status === 401 ? 'badKey' : r.status >= 500 ? 'paused' : 'error', () => 'paused').finally(() => clearTimeout(tm));
  }
  return { curseforge: cf, microsoft: s.msClientId ? 'ok' : 'unset', supabase: sb };
});
ipcMain.handle('setCurseforgeKey', safe(async (_e: unknown, key: string) => {
  const ed = getEdition(); if (ed && lockedConnections()) throw new Error(`En esta edición las conexiones las configura ${ed.brand}.`);
  const k = key.trim();
  if (k) await new core.CurseForge(k).test();   // no guardar una key que CurseForge rechaza
  setCurseforgeKey(dataRoot(), k);
  return settingsView();
}));
ipcMain.handle('search', safe((_e: unknown, id: string, kind: SearchKind, source: Source, q: string, page = 0, sort: SortBy = 'relevance') =>
  searchRemote(store, id, kind, source, q, page, clients(), sort)));
// Imágenes de los juegos: cabecera de Steam o imagen de Wikipedia, descargadas una vez a cache/steam-art.
ipcMain.handle('gameArt', safe(async () => {
  const dir = path.join(D.cache, 'steam-art'); await fs.promises.mkdir(dir, { recursive: true });
  const out: Record<string, string> = {};
  await Promise.allSettled([...MOD_GAMES, ...games.extraGames()].filter(g => g.appid).map(async g => {
    const file = path.join(dir, `${g.appid}.jpg`);
    if (!fs.existsSync(file)) {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      try {
        const r = await fetch(steamHeaderUrl(g.appid!), { signal: ctl.signal }); if (!r.ok) return;
        const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 1000 || buf.length > 2e6) return;   // ni vacía ni enorme
        await fs.promises.writeFile(file, buf);
      } finally { clearTimeout(tm); }
    }
    out[g.id] = `lp-asset://steam-art/${g.appid}.jpg`;
  }));
  // Wikipedia pide un User-Agent que identifique al programa.
  const UA = { 'User-Agent': 'LauncherBuilder/0.1' };
  await Promise.allSettled(ALL_GAMES.filter(g => g.wiki).map(async g => {
    const file = path.join(dir, `wiki-${g.id}.img`);
    if (!fs.existsSync(file)) {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      try {
        const j = await (await fetch(wikiImageApi(g.wiki!), { headers: UA, signal: ctl.signal })).json();
        let src: string | undefined = (Object.values(j?.query?.pages ?? {})[0] as any)?.thumbnail?.source;
        if (!src) src = (await (await fetch(`https://${g.wiki![0]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(g.wiki![1])}`, { headers: UA, signal: ctl.signal })).json())?.thumbnail?.source;
        // Solo imágenes de los servidores de Wikimedia.
        if (!src || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(src)) return;
        const r = await fetch(src, { headers: UA, signal: ctl.signal }); if (!r.ok) return;
        const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 1000 || buf.length > 2e6) return;
        await fs.promises.writeFile(file, buf);
      } finally { clearTimeout(tm); }
    }
    out[g.id] = `lp-asset://steam-art/wiki-${g.id}.img`;
  }));
  if (!out.bedrock && out.minecraft) out.bedrock = out.minecraft;   // Bedrock sin imagen propia: la de Minecraft, no un cuadro gris
  // Juegos agregados sin ficha de Steam: el icono que da CurseForge (solo de sus servidores).
  const cf = await games.cfIcons().catch(() => []);
  for (const g of games.extraGames()) if (!out[g.id] && g.cfId) {
    const icon = cf.find(x => x.id === g.cfId)?.iconUrl; if (icon && /^https:\/\/media\.forgecdn\.net\//.test(icon)) out[g.id] = icon;
  }
  return out;
}));
// Explorar Minecraft (sin proyecto abierto): Modrinth/CurseForge sin filtrar versión. Los demás juegos van por
// exploreGame (gamesIpc.ts), que usa la fuente que de verdad tiene cada juego.
ipcMain.handle('explore', safe(async (_e: unknown, _game: string, kind: SearchKind, source: Source, q: string, page = 0, sort: SortBy = 'relevance') => {
  const c = clients(); return (source === 'modrinth' ? c.modrinth : c.curseforge()).search(q, { minecraft: '', loader: 'vanilla', kind }, page, sort);
}));
// «Añadir a…»: ¿hay una versión de este contenido para ese proyecto (versión de Minecraft y loader)?
// Cambiar loader o versión con mods dentro: qué mods dejan de servir (y si tienen versión para lo nuevo).
ipcMain.handle('switchCheck', safe(async (_e: unknown, id: string, minecraft: string, loader: string) => {
  const { draft } = store.load(String(id)); const c = clients();
  return switchIssues(draft.mods, store.packDir(String(id)), String(minecraft), loader as never,
    (source, projectId, t) => source === 'modrinth' ? c.modrinth.best(projectId, t) : c.curseforge().best(projectId, t));
}));
ipcMain.handle('exploreFits', safe(async (_e: unknown, source: Source, projectId: string, kind: 'mods' | 'resourcepacks' | 'shaderpacks', minecraft: string, loader: string) => {
  if (!minecraft) return false;
  const c = source === 'modrinth' ? new core.Modrinth() : new core.CurseForge(cfKey);
  return !!(await c.best(projectId, { minecraft, loader: loader as never, kind }));
}));
ipcMain.handle('versions', safe((_e: unknown, id: string, kind: SearchKind, source: Source, projectId: string) =>
  versionsRemote(store, id, kind, source, projectId, clients())));
ipcMain.handle('details', safe((_e: unknown, source: Source, projectId: string) => detailsRemote(source, projectId, clients())));
ipcMain.handle('planRemote', safe((_e: unknown, id: string, kind: FileKind, source: Source, projectId: string, versionId?: string) =>
  planRemote(store, id, kind, source, projectId, clients(), versionId)));
ipcMain.handle('addRemote', safe((_e: unknown, id: string, kind: FileKind, source: Source, projectId: string, versionId?: string) =>
  addRemote(store, id, kind, source, projectId, clients(), versionId)));
// Mismo mod en Modrinth y CurseForge: huellas del jar (sha1 / murmur2). Uno a la vez por instancia (no baja dos veces).
const linking = new Map<string, Promise<unknown>>();
const fetchBytes = async (url: string): Promise<Uint8Array | null> => {
  const r = await fetch(url, { headers: { 'User-Agent': 'LauncherBuilder' } }); if (!r.ok) return null;
  const n = Number(r.headers.get('content-length') ?? 0); if (n > 200 * 1024 * 1024) return null;
  return new Uint8Array(await r.arrayBuffer());
};
ipcMain.handle('linkSources', safe((_e: unknown, id: string, fresh: string[] = []) => {
  const run = async () => {
    const key = await cfKey().catch(() => '');
    return linkInstance(store, id, {
      bytes: async f => f.source === 'embedded' ? new Uint8Array(await fs.promises.readFile(core.safeJoin(store.packDir(id), f.file)))
        : f.url ? fetchBytes(f.url) : null,
      modrinthBySha1: async s => Object.fromEntries(Object.entries(await new core.Modrinth().byHashes(s)).map(([h, v]) => [h, { projectId: v.projectId }])),
      curseforgeByFingerprint: key ? fps => new core.CurseForge(key).byFingerprints(fps) : null,
    }, fresh);
  };
  const p = (linking.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
  linking.set(id, p); return p;
}));
// Modpack de Modrinth/CurseForge → se descarga y se importa DENTRO de la instancia abierta (fija MC, loader y contenido).
ipcMain.handle('importRemoteModpack', safe(async (_e: unknown, id: string, source: Source, projectId: string, versionId: string) => {
  const tmp = fs.mkdtempSync(path.join(D.cache, 'modpack-'));
  try {
    let file: string;
    if (source === 'modrinth') {
      const f = await new core.Modrinth().versionFile(versionId); file = path.join(tmp, 'pack.mrpack'); await core.downloadFile(f.url, file, f.sha1);
    } else {
      const [f] = await new core.CurseForge(cfKey).filesByIds([Number(versionId)]);
      const sha1 = f?.hashes.find(h => h.algo === 1)?.value;
      if (!f || !f.downloadUrl || !sha1) throw new Error('CurseForge no permite descargar este modpack automáticamente: descárgalo desde su página e impórtalo con "Importar modpack".');
      file = path.join(tmp, 'pack.zip'); await core.downloadFile(f.downloadUrl, file, sha1);
    }
    const r = await job<{ warnings: string[] }>('importModpack', [dataRoot(), file, await cfKey(), id], toWin);
    return { draft: store.load(id).draft, warnings: r.warnings };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}));
// Cuenta de creador del Builder: en el Supabase de Ajustes → APIs si está puesto (sesión cifrada con safeStorage);
// si no, MockAuthService local (PROVISIONAL, no seguro). La key de CurseForge sigue aparte.
// Una anon key oculta o mal copiada no se usa: la cuenta queda «sin configurar» en vez de fallar en cada llamada.
let auth: core.AuthService | null = null;
const accounts = () => auth ??= (() => { const s = loadSettings(dataRoot());
  if (s.supabaseAnonKey && supabaseKeyProblem(s.supabaseAnonKey)) return new core.NotConfiguredAuth();
  return s.supabaseUrl && s.supabaseAnonKey ? core.createSupabaseAuth({ url: s.supabaseUrl, anonKey: s.supabaseAnonKey }, core.encryptedStorage(path.join(dataRoot(), 'account-supabase.bin'), { available: () => safeStorage.isEncryptionAvailable(),
      encrypt: t => safeStorage.encryptString(t), decrypt: b => safeStorage.decryptString(b) }))
    : new core.MockAuthService(path.join(dataRoot(), 'accounts.json')); })();
const accountCall = (fn: () => Promise<unknown>) => fn().then(user => ({ user }), (e: Error) => ({ error: e.message }));
ipcMain.handle('account:current', () => accountCall(() => accounts().current()));
ipcMain.handle('account:register', (_e, email: string, pw: string, name: string) => accountCall(() => accounts().register(String(email), String(pw), String(name))));
ipcMain.handle('account:login', (_e, email: string, pw: string) => accountCall(async () => { const u = await accounts().login(String(email), String(pw)); touchPc(); return u; }));
ipcMain.handle('account:logout', () => accountCall(async () => { await accounts().logout(); return null; }));

// ───────── Pantalla «Cuenta» (account.ts) y acceso a Microsoft (msaccess.ts) ─────────
/** Nombre de este PC en la lista de equipos con la sesión abierta. */
const thisPc = () => os.hostname();
const accClient = () => { const c = sbClient(); if (!c) throw new Error('account.errors.notConfigured'); return c; };
/** Anota este PC (o actualiza su «última vez»); sin red no pasa nada. */
const touchPc = () => { const c = sbClient(); if (c) touchDevice(c, thisPc()).catch(() => {}); };
ipcMain.handle('msAccessList', safe(() => msAccessList(accClient())));
ipcMain.handle('setMsAccess', safe(async (_e: unknown, creator: string, allowed: boolean) => {
  await setMsAccess(accClient(), String(creator), allowed === true); return msAccessList(accClient());
}));
ipcMain.handle('acc:profile', safe(() => profile(accClient())));
ipcMain.handle('acc:setName', safe(async (_e: unknown, name: string) => { await setName(accClient(), String(name)); return profile(accClient()); }));
ipcMain.handle('acc:pickAvatar', safe(async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Foto de perfil', properties: ['openFile'], filters: [{ name: 'Imagen (PNG, JPG, WebP · hasta 2 MB)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  await setAvatar(accClient(), r.filePaths[0]); return profile(accClient());
}));
ipcMain.handle('acc:removeAvatar', safe(async () => { await removeAvatar(accClient()); return profile(accClient()); }));
ipcMain.handle('acc:changePassword', safe(async (_e: unknown, cur: string, next: string) => { await changePassword(accClient(), String(cur), String(next)); return true; }));
ipcMain.handle('acc:changeEmail', safe(async (_e: unknown, email: string) => { await changeEmail(accClient(), String(email)); return profile(accClient()); }));
ipcMain.handle('acc:resend', safe(async () => { await resendVerification(accClient()); return true; }));
ipcMain.handle('acc:devices', safe(async () => { await touchDevice(accClient(), thisPc()); return listDevices(accClient(), thisPc()); }));
ipcMain.handle('acc:signOutOthers', safe(async () => { await signOutOthers(accClient(), thisPc()); return listDevices(accClient(), thisPc()); }));
ipcMain.handle('acc:setRemember', (_e, v: unknown) => { saveSettings(dataRoot(), { rememberSession: v !== false }); return v !== false; });
ipcMain.handle('acc:export', safe(async () => {
  const data = await exportData(accClient());
  const r = await dialog.showSaveDialog(win, { title: 'Exportar mis datos', defaultPath: `launcher-builder-mis-datos-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, JSON.stringify(data, null, 2));
  return r.filePath;
}));
ipcMain.handle('acc:delete', safe(async (_e: unknown, confirm: string) => {
  await deleteAccount(accClient(), String(confirm));
  await accounts().logout(); fs.rmSync(path.join(dataRoot(), 'account-supabase.bin'), { force: true }); auth = null;
  return true;
}));
// Con la sesión ya abierta de antes: se anota este PC un rato después de arrancar (sin frenar el inicio).
app.whenReady().then(() => setTimeout(touchPc, 4000));
// «Recordar sesión» desactivado: la sesión se borra de este PC al cerrar.
app.on('before-quit', () => {
  try { if (loadSettings(dataRoot()).rememberSession === false) fs.rmSync(path.join(dataRoot(), 'account-supabase.bin'), { force: true }); } catch { /* nada que borrar */ }
});

// RAM total de este PC: tope de los sliders de memoria.
ipcMain.handle('systemRam', () => Math.floor(os.totalmem() / 1048576));
ipcMain.handle('importModpack', safe(async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Elige el modpack', filters: [{ name: 'Modpack (CurseForge .zip / Modrinth .mrpack)', extensions: ['zip', 'mrpack'] }] });
  if (r.canceled) return null;
  return job('importModpack', [dataRoot(), r.filePaths[0], await cfKey()], toWin);
}));
ipcMain.handle('releases', safe(() => core.listMinecraftReleases()));
ipcMain.handle('loaderVersions', safe((_e: unknown, type: 'forge' | 'neoforge' | 'fabric', mc: string) => core.listLoaderVersions(type, mc)));
ipcMain.handle('modInfo', (_e, id: string) => {
  // Los mods de Modrinth/CurseForge no tienen jar en el pack: también se mira el nombre del archivo.
  const ids = store.load(id).draft.mods.flatMap(m => [...core.readModIds(core.safeJoin(store.packDir(id), m.file)), core.modIdFromFileName(m.file)]);
  return { optimization: detectOptimizationMod(ids) };
});
ipcMain.handle('packIdUsers', (_e, id: string, packId: string) => store.packIdUsers(id, packId));
// Teclas de los mods: de los .jar del pack y de los descargados al "Probar".
ipcMain.handle('modKeys', (_e, id: string) => {
  const { draft } = store.load(id);
  const embedded = draft.mods.filter(m => m.source === 'embedded').map(m => core.safeJoin(store.packDir(id), m.file));
  // También las teclas que ya están en las opciones aunque su traducción no empiece por «key.» (Xaero, Axiom…).
  return core.readModKeys([...embedded, ...core.jarsIn(path.join(store.testGameDir(id), 'mods'))], 'es_es', Object.keys(draft.options.keybinds ?? {}));
});
ipcMain.handle('importConfig', safe(async (_e: unknown, id: string, from: 'pick' | 'test') => {
  let dir = path.join(store.testGameDir(id), 'config');
  if (from === 'pick') {
    const r = await dialog.showOpenDialog(win, { title: 'Elige la carpeta config/ de tus mods', properties: ['openDirectory'] });
    if (r.canceled) return null; dir = resolveConfigDir(r.filePaths[0]);
  }
  if (!fs.existsSync(dir)) throw new Error('No hay carpeta config/ de la prueba: pulsa "Probar" primero (paso Exportar).');
  store.removeOverrides(id, 'config');   // la carpeta completa sustituye a la anterior
  return store.addOverrideTree(id, dir, 'config');
}));
// Configs de mods: archivos sueltos o carpetas completas (arrastrados o elegidos), copiados respetando su estructura.
type Base = 'config' | '';
const checkBase = (base: string): Base => { if (base !== 'config' && base !== '') throw new Error('Destino no válido'); return base; };
ipcMain.handle('pickConfigPaths', async (_e, mode: 'files' | 'folders') => {
  const r = await dialog.showOpenDialog(win, { properties: mode === 'files' ? ['openFile', 'multiSelections'] : ['openDirectory', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('planConfigs', safe((_e: unknown, id: string, paths: string[], base: string) => {
  const plan = planConfigImport(paths, checkBase(base));
  return { count: plan.items.length, skipped: plan.skipped, conflicts: store.overrideConflicts(id, plan) };
}));
ipcMain.handle('addConfigs', safe((_e: unknown, id: string, paths: string[], base: string, overwrite: boolean) =>
  store.addConfigs(id, planConfigImport(paths, checkBase(base)), overwrite)));
ipcMain.handle('removeOverride', safe((_e: unknown, id: string, rel: string) => store.removeOverride(id, rel)));
ipcMain.handle('removeConfig', safe((_e: unknown, id: string) => store.removeOverrides(id, 'config')));
ipcMain.handle('configFiles', (_e, id: string) => {
  const { draft } = store.load(id);
  const fromPack = draft.overrides.filter(o => o.path.startsWith('config/')).map(o => o.path.slice('config/'.length));
  const fromTest = core.walkFiles(path.join(store.testGameDir(id), 'config'));
  return [...new Set([...Object.keys(draft.modConfigs), ...fromPack, ...fromTest])].sort();
});
ipcMain.handle('readConfig', (_e, id: string, rel: string) => {
  const saved = store.load(id).draft.modConfigs[rel];
  if (saved !== undefined) return typeof saved === 'string' ? saved : JSON.stringify(saved, null, 2);
  for (const base of [path.join(store.packDir(id), 'overrides', 'config'), path.join(store.testGameDir(id), 'config')]) {
    const p = core.safeJoin(base, rel); if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  }
  return '';
});
ipcMain.handle('exportExe', safe(async (_e: unknown, id: string) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(D.exports, exeFileName(store.load(id).draft.name)), filters: [{ name: 'Programa', extensions: ['exe'] }] });
  if (r.canceled || !r.filePath) return null;
  await exportAuth(id, () => exportExe(store.packDir(id), r.filePath!, job)); shell.showItemInFolder(r.filePath);
  return { ok: true, path: r.filePath, msBlocked };
}));
// Paquetes para otros launchers: .mrpack (Modrinth) o .zip (CurseForge). Reutiliza lo descargado al "Probar".
ipcMain.handle('exportPack', safe(async (_e: unknown, id: string, format: core.ModpackFormat) => {
  const d = store.load(id).draft; const ext = format === 'mrpack' ? 'mrpack' : 'zip';
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(D.exports, `${exeFileName(d.name).replace(/\.exe$/, '')}-${d.packVersion}.${ext}`),
    filters: [{ name: format === 'mrpack' ? 'Modrinth (.mrpack)' : 'CurseForge (.zip)', extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  const { warnings } = await job<{ warnings: string[] }>('exportModpack', [format, store.packDir(id), r.filePath, [store.testGameDir(id)]], toWin);
  shell.showItemInFolder(r.filePath);
  return { ok: true, path: r.filePath, warnings };
}));
// 0.2.37 · Mexicanland Launcher: estado, instancias de su carpeta, importar una como proyecto y abrir un proyecto en él.
ipcMain.handle('mxlStatus', safe(async () => { const br = readBridge(); return br ? { found: true, version: br.version, folders: br.folders.length } : { found: false }; }));
ipcMain.handle('mxlInstances', safe(async () => { const br = readBridge(); return br ? listInstances(br) : []; }));
ipcMain.handle('mxlPending', () => { const p = mxlPending; mxlPending = null; return p; });
ipcMain.handle('mxlImport', safe(async (_e: unknown, dir: string, name?: string) => {
  const br = readBridge(); if (!br) throw new Error('mxl.noLauncher');
  const real = safeInstanceDir(String(dir), br.folders);   // la ventana no decide rutas: se valida otra vez aquí
  const nm = String(name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) || instanceInfo(real).name;
  return job<{ id: string; warnings: string[] }>('importFolderNew', [dataRoot(), nm, real]);
}));
ipcMain.handle('mxlOpen', safe(async (_e: unknown, id: string) => {
  const br = readBridge(); if (!br) throw new Error('mxl.noLauncher');
  const d = store.load(id).draft;
  const dir = path.join(os.tmpdir(), 'lb-mexicanland'); await fs.promises.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${exeFileName(d.name).replace(/\.exe$/i, '')}-${d.packVersion}.mrpack`);
  const { warnings } = await job<{ warnings: string[] }>('exportModpack', ['mrpack', store.packDir(id), file, [store.testGameDir(id)]], toWin);
  // Sin shell: el exe del archivo puente (se comprobó que existe y se llama mexicanlandlauncher.exe) y el .mrpack como argumento.
  const child = spawn(br.exe, ['--import', file], { detached: true, stdio: 'ignore', shell: false, windowsHide: false });
  child.on('error', e => log.warn(`mxlOpen: ${e.message}`)); child.unref();
  log.info(`Mexicanland Launcher: abierto ${path.basename(file)}`);
  return { ok: true, warnings };
}));
/** Destino «Mi servidor (VPS)»: la URL del proyecto es <base>/<packId>/manifest.json del servidor de Ajustes. */
const vpsTarget = (draft: Draft) => {
  const base = loadSettings(dataRoot()).updateServer; if (!base || !draft.updateUrl) return null;
  return draft.updateUrl === core.serverUrls(base, draft.id).manifest ? base : null;
};
// Ajustes → Conexiones → Mi servidor (VPS). token: undefined = no se toca, '' = se borra.
ipcMain.handle('setUpdateServer', safe(async (_e: unknown, p: { url?: string; token?: string }) => {
  const raw = String(p?.url ?? '').trim();
  const url = raw ? core.normalizeServerBase(raw) : '';
  if (url === null) throw new Error('vps.err.url');
  if (p?.token != null && p.token.trim() && p.token.trim().length < 16) throw new Error('vps.err.shortToken');
  setUpdateServerUrl(dataRoot(), url);
  if (p?.token != null) setUpdateServerToken(dataRoot(), p.token);
  return settingsView();
}));
// Llave de firma de las actualizaciones: respaldo (la ventana avisa antes) e importar uno (p. ej. en otra PC).
// El archivo lo escribe y lee el proceso principal: la llave privada nunca pasa por la ventana.
ipcMain.handle('signingKey', safe(async (_e: unknown, action: string) => {
  const filters = [{ name: 'Llave de Launcher Builder', extensions: ['lbkey'] }];
  if (action === 'status') return { set: hasSigningKey(dataRoot()) };
  if (action === 'export') {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'launcher-builder-llave.lbkey'), filters });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, signingKeyBackup(dataRoot())); log.info('llave de firma: respaldo exportado');
    return { ok: true };
  }
  if (action === 'import') {
    const r = await dialog.showOpenDialog(win, { filters, properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (fs.statSync(r.filePaths[0]).size > 64 * 1024) throw new Error('sign.err.badFile');
    importSigningKey(dataRoot(), fs.readFileSync(r.filePaths[0], 'utf8')); log.info('llave de firma: respaldo importado');
    return { ok: true };
  }
  throw new Error('Acción no válida');
}));
ipcMain.handle('checkUpdateServer', safe(async () => {
  const s = loadSettings(dataRoot()); const tk = updateServerToken(dataRoot());
  if (!s.updateServer) return 'unset'; if (!tk) return 'noToken';
  return core.checkServer(s.updateServer, tk);
}));
ipcMain.handle('publish', safe(async (_e: unknown, id: string) => {
  const { draft, meta } = store.load(id);
  if (!draft.updateUrl) throw new Error('Escribe primero la URL de actualización.');
  const vps = vpsTarget(draft); const token = vps ? updateServerToken(dataRoot()) : '';
  if (vps && !token) throw new Error('vps.err.noToken');
  let dir = meta.publishDir;
  // Con el VPS no hace falta elegir carpeta: el .exe para jugadores nuevos queda en LauncherBuilder/publish/<pack>.
  if (vps && (!dir || !fs.existsSync(dir))) { dir = path.join(D.publish, draft.id); fs.mkdirSync(dir, { recursive: true }); }
  if (!dir || !fs.existsSync(dir)) {
    // Se propone LauncherBuilder/publish/<pack>: así cada proyecto tiene su carpeta sin buscarla.
    const def = path.join(D.publish, draft.id); fs.mkdirSync(def, { recursive: true });
    const r = await dialog.showOpenDialog(win, { title: 'Carpeta donde guardar las publicaciones', defaultPath: def, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null; dir = r.filePaths[0]; store.setMeta(id, { publishDir: dir });
  }
  // update/ es nuestra; si el creador ya tenía una carpeta «update» suya, se usa <packId>-update (nunca se borra la suya).
  const updDir = core.updateDirFor(dir!, draft.id);
  const key = signingKey(dataRoot());
  const next = { ...draft, packVersion: bumpPatch(draft.packVersion) }; store.save(id, next);
  let files = 0; let upload: { uploaded: number; skipped: number } | null = null;
  try {
    // El .exe nuevo reemplaza al anterior solo si la carpeta update/ y la subida salieron bien.
    await stageExe(path.join(dir!, exeFileName(next.name)), async tmpExe => {
      files = await exportAuth(id, async () => {
        await exportExe(store.packDir(id), tmpExe, job);                                              // para jugadores nuevos
        const n = await job<number>('buildUpdateFolder', [store.packDir(id), updDir]);              // para quienes ya lo tienen
        core.signUpdateFolder(updDir, next.id, key.privateKey);                                     // firmado con la llave del creador
        return n;
      });
    }, async () => {
      if (!vps) return;
      // Sube solo las huellas nuevas y luego el manifiesto. Si falla, la versión vuelve atrás (se puede reintentar igual).
      upload = await core.uploadUpdate({ base: vps, packId: next.id, token, dir: updDir,
        onProgress: (done, total, label) => toWin({ stage: 'upload', done, total, label }) });
    });
  } catch (e) { store.save(id, draft); throw e; }
  if (vps) {
    // Las novedades van también en news.json (los launchers 0.2.20+ las leen sin esperar otra versión).
    try { await core.uploadNews({ base: vps, packId: next.id, token, news: next.news ?? [] }); } catch { /* van en pack.json igual */ }
  }
  const at = Date.now();
  store.setMeta(id, { publishedVersion: next.packVersion, publishedAt: at, history: [...(meta.history ?? []), { version: next.packVersion, at }].slice(-50),
    publishedFiles: packFiles(next) });
  // La reinstalación limpia es solo de la versión que se acaba de publicar: la siguiente vuelve a ser normal.
  const saved = next.cleanInstall ? { ...next, cleanInstall: undefined } : next; if (saved !== next) store.save(id, saved);
  await store.commit(id);   // publicar sube la versión: queda guardado
  if (!vps) shell.openPath(dir);
  return { ok: true, draft: saved, dir, updateDir: updDir, files: files + 2, msBlocked, upload };
}));
ipcMain.handle('resetPublishDir', (_e, id: string) => store.setMeta(id, { publishDir: undefined }));
ipcMain.handle('test', safe(async (_e: unknown, id: string) => {
  const pack = core.parsePack({ ...store.load(id).draft, optionsPolicy: 'everyUpdate' });
  const gameDir = store.testGameDir(id); prepareTestInstall(gameDir, pack);
  const r = await core.installPack(pack, { gameDir, payloadDir: store.packDir(id), javaDir: D.java },
    p => win.webContents.send('progress', p));
  const { exited } = await core.launchGame(pack, { gameDir, javaPath: r.javaPath, versionId: r.versionId, session: core.offlineSession('Builder') });
  const res = await exited;
  return res.earlyCrash ? { error: 'El juego se cerró al iniciar.', tail: res.tail } : { ok: true };
}));
