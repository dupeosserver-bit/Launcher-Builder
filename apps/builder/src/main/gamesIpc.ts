// IPC de otros juegos: lista de juegos (catálogo + detectados + agregados), buscar en la fuente correcta de cada juego
// (CurseForge solo si la llave lo permite, Nexus Mods, Thunderstore), bajar archivos, ponerlos en el juego y quitarlos,
// abrir el juego con Steam, y la llave de Nexus con su flujo nxm:// para cuentas sin Premium.
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as core from '@lp/core';
import { ALL_GAMES, BEDROCK, FEATURED, MINECRAFT, MOD_GAMES, bedrockPart, fileFitsGame, filePlatform, gameById, matchGame, normName, pickSources, SOURCE_NAME, type GameInfo, type ModSource } from '../shared/games';
import { detectInstalled, type Installed } from './games';
import { GameMods, checkGameDir, gameBranch, inferLayout, downloadTo, installDir, safeFileName } from './gameMods';
import { pendingGameMods, type GameModRef } from '@lp/core/src/cloud/gameModRefs';
import { Nexus, nexusManagerUrl, nxmExpired, parseNxm, type NexusUser, type SortBy } from './nexus';
import { Thunderstore, type TsPackage } from './thunderstore';
import { diskCached, tagOf } from './diskCache';
import { SteamWorkshop } from './steamWorkshop';
import { cfFileKind, fileLoader, fromCurseforge, fromNexus, fromThunderstore, nexusFileKind, type FileKind, type ModDetail } from '../shared/modDetail';
import { loadSettings, saveSettings, nexusKey, setNexusKey, maskKey, steamKey, setSteamKey } from './settings';
import type { InstanceStore } from './instances';
import { buildShareExe, collectConfigs, type ShareSource } from './shareExe';
import { isLoaderPack, parseTsDep, shareId } from '../shared/sharePlan';
import { planNexusReqs, recommendFile } from '../shared/deps';
import { isTsModpack, nexusPackDetail, nexusPackPlan, packProjectName, tsPackDetail, type PackDetail, type PackSource } from '../shared/modpacks';
import { searchPackages as searchTsPacks } from './thunderstore';
import { chunkTexts, parseTranslate, splitBack, targetLang, translateUrl } from '../shared/translate';
import { shareTemplateExe } from './paths';
import { analyze, applyToWorld, installedUuids, listWorlds, readPacks, type BedrockPack } from './bedrock';
import { execFile, spawn } from 'node:child_process';

type Ctx = { root: string; win: () => BrowserWindow | undefined; store: () => InstanceStore; cfKey: () => Promise<string>;
  /** 0.2.36: tareas pesadas en el proceso aparte (bajar y recortar la lista de Thunderstore). */
  job?: <T>(task: string, args: unknown[]) => Promise<T>; cacheDir?: string };
/** Muchas versiones (Bedrock trae 20+): las 3 primeras y «+N». */
export const shortList = (v: string[]) => v.length > 3 ? `${v.slice(0, 3).join(', ')} +${v.length - 3}` : v.join(', ');
/** Programas de Steam/Epic que no son juegos con mods (o tienen anticheat): nunca se sugieren en «Agregar juego». */
const NOT_MOD_GAMES = /redistributable|steamworks|proton|soundtrack|wallpaper engine|fortnite|valorant|easy ?anti|battleye|dedicated server|sdk|benchmark|launcher|epic online/i;
const safe = <A extends unknown[], R>(fn: (...a: A) => Promise<R> | R) => async (...a: A) => {
  try { return await fn(...a); } catch (e) { return { error: (e as Error).message }; }
};

export function registerGameIpc(ctx: Ctx) {
  const mods = new GameMods(ctx.root);
  const ts = new Thunderstore(fetch, 3600_000, ctx.cacheDir, ctx.job ? (c => ctx.job!<TsPackage[]>('tsList', [c])) : undefined);
  let nx: Nexus | null = null; let nxKey = '';
  const nexus = () => { const k = nexusKey(ctx.root); if (!nx || k !== nxKey) { nx = new Nexus(k, app.getVersion()); nxKey = k; user = null; } return nx; };
  let user: NexusUser | null = null;
  const nexusUser = async () => user ??= await nexus().validate();
  const send = (ev: unknown) => ctx.win()?.webContents.send('game-event', ev);

  // Juegos que permite la llave de CurseForge (una hora en memoria; null = no se pudo saber).
  let cfGames: { at: number; key: string; list: { id: number; name: string; slug: string; iconUrl: string | null }[] } | null = null;
  const cfAllowed = async (): Promise<{ id: number; name: string; slug: string; iconUrl: string | null }[] | null> => {
    const k = await ctx.cfKey().catch(() => ''); if (!k) return null;
    if (cfGames && cfGames.key === k && Date.now() - cfGames.at < 3600_000) return cfGames.list;
    // 0.2.36: también en disco un día (al volver a abrir la app no se pide otra vez; la llave no se guarda, solo un hash).
    try { const list = await diskCached(ctx.cacheDir && path.join(ctx.cacheDir, 'cf-games.json'), 24 * 3600_000, tagOf(k), () => new core.CurseForge(k).games());
      cfGames = { at: Date.now(), key: k, list }; return list; } catch { return null; }
  };
  // Lista de juegos de Nexus (un día en disco; vacía si no hay llave o falla).
  const nexusGames = async (): Promise<{ domain: string; name: string; mods: number }[]> => {
    if (!nexusKey(ctx.root)) return [];
    return diskCached(ctx.cacheDir && path.join(ctx.cacheDir, 'nexus-games.json'), 24 * 3600_000, '', () => nexus().games()).catch(() => []);
  };
  let installed: { at: number; v: Installed } | null = null;
  const detect = async () => { if (!installed || Date.now() - installed.at > 60_000) installed = { at: Date.now(), v: await detectInstalled() }; return installed.v; };
  const customGames = (): GameInfo[] => (loadSettings(ctx.root).customGames ?? []).map(g => ({ ...g, tool: g.nexus ? 'Nexus Mods' : 'CurseForge', custom: true }));
  let autoGames: GameInfo[] = [];   // detectados solos en la última lista (no se guardan)
  // Un juego agregado o detectado solo (auto-…) que ahora está en el catálogo (p. ej. Schedule I): se usa el del catálogo,
  // que sabe dónde van los mods y qué cargador necesitan.
  const inCatalog = (g: GameInfo) => (g.custom || g.id.startsWith('auto-')) && g.appid ? MOD_GAMES.find(x => x.appid === g.appid) : undefined;
  const findGame = (id: string) => { const g = gameById(String(id), [...customGames(), ...autoGames]); if (!g) throw new Error('Juego desconocido.'); return inCatalog(g) ?? g; };
  const gameDirOf = (g: GameInfo, inst: Installed) => g.appid ? inst.steam.find(s => s.appid === g.appid)?.dir ?? null : null;

  // ───────── Lista de juegos (Explorar y «Nuevo proyecto») ─────────
  // all = todo el catálogo (Más juegos); sin all, solo los destacados, los instalados y los agregados (Explorar y «Nuevo proyecto»).
  ipcMain.handle('exploreGames', safe(async (_e: unknown, all?: boolean) => {
    // 0.2.36: las tres cosas a la vez (antes la lista de Nexus esperaba a las otras dos).
    const [inst, cf, nxg] = await Promise.all([detect(), cfAllowed(), nexusGames()]);
    const allowed = cf ? new Set(cf.map(g => g.id)) : null;
    const custom = customGames(); const list = [...ALL_GAMES, ...custom];
    const steamIds = new Set(inst.steam.map(s => s.appid));
    const isInstalled = (g: GameInfo) => g.id === MINECRAFT.id ? inst.minecraft : !!g.appid && steamIds.has(g.appid);
    // Detectados que no están en el catálogo: si CurseForge (con tu llave) o Nexus tienen ese juego, sale solo.
    const auto: GameInfo[] = []; const detected: { name: string; appid?: number }[] = [];
    for (const s of [...inst.steam.map(x => ({ name: x.name, appid: x.appid as number | undefined })), ...inst.epic.map(x => ({ name: x.name, appid: undefined }))]) {
      if (!s.name || matchGame(s.name, s.appid, list)) continue;
      const c = cf?.find(x => normName(x.name) === normName(s.name)); const n = nxg.find(x => normName(x.name) === normName(s.name));
      if (c || n) auto.push({ id: `auto-${s.appid ?? normName(s.name).slice(0, 30)}`, name: s.name, appid: s.appid, cfId: c?.id, nexus: n?.domain, tool: n ? 'Nexus Mods' : 'CurseForge' });
      else if (!cf && !nxg.length && !NOT_MOD_GAMES.test(s.name)) detected.push(s);   // sin catálogos no se puede saber: solo sugerencia
    }
    autoGames = auto;
    // Juegos con proyecto (p. ej. Skyrim creado desde «Más juegos»): siempre en la lista, aunque no estén instalados.
    let used = new Set<string>(); try { used = new Set(ctx.store().list().map(s => s.game)); } catch { /* sin proyectos */ }
    const show = [MINECRAFT, BEDROCK, ...FEATURED.map(id => gameById(id)!), ...ALL_GAMES.filter(g => !FEATURED.includes(g.id) && g !== MINECRAFT && g !== BEDROCK && (all === true || isInstalled(g) || used.has(g.id) || custom.some(c => inCatalog(c) === g))), ...custom.filter(c => !inCatalog(c)), ...auto];
    const steam = !!steamKey(ctx.root);
    const games = show.map(g => ({ id: g.id, name: g.name, appid: g.appid, tool: g.tool, sources: pickSources(g, allowed, steam), installed: isInstalled(g),
      links: g.links ?? [], note: !!g.note, anticheat: !!g.anticheat, custom: !!g.custom, auto: g.id.startsWith('auto-'),
      kinds: g.cfClasses?.map(c => c.kind) ?? [], install: g.install?.base ?? null, loader: g.loader?.name ?? null }));
    return { games, detected: detected.slice(0, 40), cfKnown: !!cf, nexusKey: !!nexusKey(ctx.root) };
  }));
  // Las portadas de los juegos detectados solos (sin catálogo) vienen de la cabecera de Steam, como las demás.

  // ───────── Buscar ─────────
  const searchGame = async (g: GameInfo, source: ModSource, text: string, p: number, sort: SortBy, kind?: string) => {
    if (source === 'nexus' && g.nexus) return nexus().search(g.nexus, text, p, sort);
    if (source === 'thunderstore' && g.thunderstore) return ts.search(g.thunderstore, text, p, sort);
    if (source === 'workshop' && g.workshop) return new SteamWorkshop(steamKey(ctx.root)).search(g.workshop, text, p, sort);
    if (source === 'curseforge' && g.cfId) {
      const classId = g.cfClasses?.find(c => c.kind === kind)?.classId;
      return new core.CurseForge(ctx.cfKey).searchGame(g.cfId, text, p, sort === 'follows' ? 'downloads' : sort, classId);
    }
    throw new Error('juegos.noSourceForGame');   // p. ej. Modrinth (solo Minecraft) pedido para Palworld
  };
  ipcMain.handle('exploreGame', safe(async (_e: unknown, id: string, source: ModSource, q: string, page = 0, sort: SortBy = 'relevance', kind?: string) => {
    const g = findGame(id); const p = Math.max(0, Number(page) || 0); const text = String(q ?? '').slice(0, 100);
    const hits = await searchGame(g, source, text, p, sort, kind);
    // «Más descargados»: las APIs a veces mezclan el orden dentro de la página; se ordena aquí.
    return sort === 'downloads' ? [...hits].sort((a, b) => b.downloads - a.downloads) : hits;
  }));

  // ───────── Archivos de un mod ─────────
  // platform: PC / servidor / PS5 / Xbox según el nombre; blocked: CurseForge sin downloadUrl (el autor no deja bajarlo fuera).
  type FileRow = { fileId: string; name: string; version: string; fileName: string; sizeKb: number; date: string; direct: boolean;
    platform: ReturnType<typeof filePlatform>; blocked: boolean; part: 'rp' | 'bp' | null;
    /** Principal / opcional / viejo… y cargador (BepInEx, MelonLoader) si se sabe. */
    kind: FileKind; loader: string | null;
    /** La versión que se recomienda bajar (como «Forge 47.2 recomendada»): ver recommend(). */
    recommended?: boolean };
  /** Marca UNA versión recomendada: la principal más nueva que sirve en PC y se puede bajar (Nexus: la que el autor marcó
   *  como principal; Thunderstore: la última; CurseForge: la más nueva para PC que el autor deja bajar). */
  const recommend = (rows: FileRow[]): FileRow[] => recommendFile(rows);
  const filesOf = async (g: GameInfo, source: ModSource, projectId: string): Promise<FileRow[]> => recommend(await filesRaw(g, source, projectId));
  const filesRaw = async (g: GameInfo, source: ModSource, projectId: string): Promise<FileRow[]> => {
    const extra = (fileName: string) => ({ platform: filePlatform(fileName), part: g.id === BEDROCK.id ? bedrockPart(fileName) : null });
    if (source === 'nexus' && g.nexus) return (await nexus().files(g.nexus, Number(projectId))).map(f => ({ fileId: String(f.fileId), name: f.name, version: f.version,
      fileName: f.fileName, sizeKb: f.sizeKb, date: new Date(f.uploaded * 1000).toISOString(), direct: false, blocked: false, ...extra(f.fileName),
      kind: nexusFileKind(f.category), loader: fileLoader(`${f.name} ${f.fileName}`) }));
    if (source === 'thunderstore' && g.thunderstore) return (await ts.files(g.thunderstore, String(projectId))).slice(0, 15).map((v, i, all) => {
      const fileName = `${String(projectId).replace('/', '-')}-${v.version_number}.zip`;
      return { fileId: v.version_number, name: String(projectId).split('/')[1], version: v.version_number, fileName,
        sizeKb: Math.round(v.file_size / 1024), date: v.date_created, direct: true, blocked: false, ...extra(fileName),
        kind: (i === 0 ? 'main' : 'old') as FileKind, loader: fileLoader(fileName, v.dependencies ?? all[0]?.dependencies) };
    });
    if (source === 'curseforge') return (await new core.CurseForge(ctx.cfKey).modFiles(Number(projectId))).slice(0, 20).map((f, i) => ({ fileId: String(f.id), name: f.fileName,
      version: shortList(f.gameVersions ?? []), fileName: f.fileName, sizeKb: Math.round((f.fileLength ?? 0) / 1024), date: f.fileDate,
      direct: !!f.downloadUrl, blocked: !f.downloadUrl, ...extra(f.fileName), kind: cfFileKind(i), loader: fileLoader(f.fileName) }));
    throw new Error('Fuente no válida.');
  };
  // ───────── Detalle de un mod (solo al abrirlo; 30 min en memoria para no gastar el límite de Nexus) ─────────
  const details = new Map<string, { at: number; v: ModDetail }>();
  ipcMain.handle('gameModDetail', safe(async (_e: unknown, id: string, source: ModSource, projectId: string): Promise<ModDetail> => {
    const g = findGame(id); const pid = String(projectId); const k = `${g.id}:${source}:${pid}`;
    const c = details.get(k); if (c && Date.now() - c.at < 30 * 60_000) return c.v;
    let v: ModDetail;
    if (source === 'nexus' && g.nexus) {
      const [j, files] = await Promise.all([nexus().mod(g.nexus, Number(pid)), nexus().files(g.nexus, Number(pid)).catch(() => [])]);
      v = fromNexus(j, files, g.nexus, g.loader ? { name: g.loader.name, url: g.loader.url } : null);
    } else if (source === 'thunderstore' && g.thunderstore) {
      const { pkg, readme } = await ts.detail(g.thunderstore, pid); v = fromThunderstore(pkg, readme, g.thunderstore);
    } else if (source === 'curseforge') {
      const r = await new core.CurseForge(ctx.cfKey).modDetail(Number(pid)); v = fromCurseforge(r.mod, r.html, r.deps);
    } else throw new Error('Fuente no válida.');
    details.set(k, { at: Date.now(), v }); return v;
  }));
  // ───────── Traducir la descripción (0.2.34): solo texto público del mod, sin llave; 1 h en memoria ─────────
  const translated = new Map<string, { at: number; v: { texts: string[]; from: string | null } }>();
  ipcMain.handle('translateTexts', safe(async (_e: unknown, texts: string[], lang: string) => {
    const to = targetLang(lang); if (!to) throw new Error('juegos.detail.translateFailed');
    if (!Array.isArray(texts) || !texts.length) return { texts: [], from: null };
    const groups = chunkTexts(texts.map(x => String(x ?? '')));
    const k = `${to}\u0000${groups.flat().join('\n')}`;
    const c = translated.get(k); if (c && Date.now() - c.at < 3_600_000) return c.v;
    const out: string[] = []; let from: string | null = null;
    for (const g of groups) {
      const r = await fetch(translateUrl(to), { method: 'POST', body: new URLSearchParams({ q: g.join('\n') }),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error('juegos.detail.translateFailed');
      const p = parseTranslate(await r.json()); from ??= p.from; out.push(...splitBack(p.text, g.length));
    }
    const v = { texts: out, from }; translated.set(k, { at: Date.now(), v });
    if (translated.size > 200) translated.delete(translated.keys().next().value!);
    return v;
  }));
  // ───────── 0.2.35 · Modpacks de otros juegos (Thunderstore y Colecciones de Nexus) ─────────
  const packSources = (g: GameInfo): PackSource[] => [...(g.thunderstore ? ['thunderstore' as const] : []), ...(g.nexus ? ['nexus' as const] : [])];
  ipcMain.handle('exploreGamePacks', safe(async (_e: unknown, id: string, source: PackSource, q: string, page: number, sort: SortBy) => {
    const g = findGame(id); const p = Math.max(0, Math.floor(Number(page) || 0));
    if (source === 'thunderstore' && g.thunderstore) return searchTsPacks((await ts.list(g.thunderstore)).filter(isTsModpack), String(q ?? ''), p, sort);
    if (source === 'nexus' && g.nexus) return nexus().collections(g.nexus, String(q ?? ''), p, sort);
    throw new Error('juegos.packs.noSource');
  }));
  ipcMain.handle('gamePackSources', safe(async (_e: unknown, id: string) => packSources(findGame(id))));
  ipcMain.handle('gamePackDetail', safe(async (_e: unknown, id: string, source: PackSource, packId: string): Promise<PackDetail> => {
    const g = findGame(id);
    if (source === 'thunderstore' && g.thunderstore) { const { pkg, readme } = await ts.detail(g.thunderstore, String(packId)); return tsPackDetail(pkg, readme); }
    if (source === 'nexus' && g.nexus) return nexusPackDetail(await nexus().collection(g.nexus, String(packId)), g.nexus);
    throw new Error('juegos.packs.noSource');
  }));
  /** Instala un modpack: crea un proyecto nuevo del juego y baja ahí todos sus mods (con lo que necesiten).
   *  Nexus sin Premium: cada archivo pide su clic en la web; se abren de uno en uno (el siguiente al llegar el anterior). */
  ipcMain.handle('gamePackInstall', safe(async (_e: unknown, id: string, source: PackSource, packId: string) => {
    const g = findGame(id); if (!packSources(g).includes(source)) throw new Error('juegos.packs.noSource');
    const det: PackDetail = source === 'thunderstore' ? await ts.detail(g.thunderstore!, String(packId)).then(x => tsPackDetail(x.pkg, x.readme))
      : nexusPackDetail(await nexus().collection(g.nexus!, String(packId)), g.nexus!);
    if (source === 'nexus' && !nexusKey(ctx.root)) throw new Error('nexus.needKey');
    remember(g);
    const proj = await ctx.store().createSaved(packProjectName(det.name), d => ({ ...d, game: g.id.replace(/[^a-z0-9-]/g, '').slice(0, 30), ...(g.appid ? { steamAppId: g.appid } : {}) } as any), { lastStep: 'mods' } as any);
    const out = { project: proj, name: packProjectName(det.name), total: 0, added: [] as string[], waiting: [] as string[], failed: [] as string[], premium: null as boolean | null, needNxm: false };
    if (source === 'thunderstore') {
      // El paquete del pack solo trae la lista: se bajan sus dependencias (y las de ellas), como «+ Añadir».
      const ver = (await ts.files(g.thunderstore!, det.id))[0]; out.total = det.items.length;
      const deps = await autoDeps(proj, g, 'thunderstore', det.id, ver?.version_number ?? det.version, det.name);
      out.added.push(...deps.added); out.failed.push(...deps.optional, ...deps.manual.map(m => m.name));
      return out;
    }
    const col = await nexus().collection(g.nexus!, String(packId)); const plan = nexusPackPlan(col.files); out.total = plan.length;
    const u = await nexusUser(); out.premium = u.premium;
    if (u.premium) {
      for (const f of plan) {
        const r: any = await downloadOne(proj, g, 'nexus', String(f.modId), String(f.fileId), f.modName || f.name, `nexus-${f.modId}-${f.fileId}.zip`, { version: f.version }).catch(e => ({ error: (e as Error).message }));
        if (r?.done) out.added.push(f.modName || f.name); else out.failed.push(f.modName || f.name);
      }
      return out;
    }
    if (!nxmProto('is')) { out.needNxm = true; return out; }
    pending.splice(0, pending.length, ...pending.filter(p => Date.now() - p.at < 3600_000 && p.pack !== proj));
    for (const f of plan) pending.push({ gameId: g.id, game: g.nexus!, modId: f.modId, fileId: f.fileId, proj, title: (f.modName || f.name).slice(0, 120),
      fileName: '', at: Date.now(), pack: proj, opened: false });
    out.waiting.push(...plan.map(f => f.modName || f.name));
    await openNextPack(proj);
    return out;
  }));
  /** Abre la página del siguiente archivo del modpack que espera su clic (cuenta gratis de Nexus). */
  const openNextPack = async (proj: string) => {
    const n = pending.find(p => p.pack === proj && !p.opened); if (!n) return;
    n.opened = true; n.at = Date.now();
    send({ type: 'pack', project: proj, left: pending.filter(p => p.pack === proj).length, title: n.title });
    await shell.openExternal(nexusManagerUrl(n.game, n.modId, n.fileId));
  };
  ipcMain.handle('gameFiles', safe(async (_e: unknown, id: string, source: ModSource, projectId: string): Promise<FileRow[]> => filesOf(findGame(id), source, String(projectId))));

  // ───────── Bajar ─────────
  // Destino: el proyecto (id) o, desde Explorar sin proyecto, la carpeta «explore-<juego>».
  const target = (proj: string | null, g: GameInfo) => proj ? String(proj) : `explore-${g.id}`;
  type Extra = { version?: string; neededBy?: string };
  const fetchInto = async (proj: string, game: string, item: { source: ModSource; projectId: string; fileId: string; title: string } & Extra, url: string, fileName: string, sha1?: string) => {
    if (!fileFitsGame(game, safeFileName(fileName))) throw new Error('juegos.wrongGameFile');   // ni se baja
    const tmp = path.join(mods.dir(proj), `dl-${Date.now()}.part`);
    await downloadTo(url, tmp, fetch, sha1);
    const it = mods.add(proj, { key: `${item.source}:${item.projectId}:${item.fileId}`, ...item }, tmp, fileName, game);
    // Bedrock: qué partes (RP/BP) de este mismo add-on tiene ya el proyecto, para no decir «falta el RP» si ya está.
    const parts = mods.state(proj).items.filter(i => i.source === item.source && i.projectId === item.projectId).map(i => bedrockPart(i.file));
    send({ type: 'downloaded', project: proj, title: item.title, file: it.file, parts }); return { ...it, parts };
  };
  /** Pendientes de Nexus (cuenta sin Premium): se espera el nxm:// del clic en la web. */
  const pending: { gameId: string; game: string; modId: number; fileId: number; proj: string; title: string; fileName: string; at: number; pack?: string; opened?: boolean }[] = [];
  ipcMain.handle('gameDownload', safe((_e: unknown, proj: string | null, id: string, source: ModSource, projectId: string, fileId: string, title: string, fileName: string, version?: string) =>
    download(proj, findGame(id), source, String(projectId), String(fileId), String(title ?? ''), String(fileName ?? ''), { version: String(version ?? '').slice(0, 60) || undefined })));
  /** «+ Añadir» de una tarjeta: baja el archivo principal (en CurseForge, el de PC; nunca el de consola ni el de servidor). */
  ipcMain.handle('gameQuickAdd', safe(async (_e: unknown, proj: string | null, id: string, source: ModSource, projectId: string, title: string) => {
    const g = findGame(id); const files = await filesOf(g, source, String(projectId));
    const pick = files.find(f => f.recommended) ?? files.find(f => !f.blocked && (f.platform === 'pc' || f.platform === null)) ?? files.find(f => f.platform === 'pc' || f.platform === null) ?? files[0];
    if (!pick) throw new Error('juegos.noFiles');
    if (pick.blocked) return { manual: `https://www.curseforge.com/projects/${projectId}` };
    return download(proj, g, source, String(projectId), pick.fileId, String(title ?? ''), pick.fileName, { version: pick.version });
  }));
  /** Baja un mod y después, solo, lo que ese mod necesita (dependencias). deps dice qué se agregó y qué hay que hacer a mano. */
  const download = async (proj: string | null, g: GameInfo, source: ModSource, projectId: string, fileId: string, title: string, fileName: string, extra: Extra = {}) => {
    const r: any = await downloadOne(proj, g, source, projectId, fileId, title, fileName, extra);
    if (!r?.done) return r;
    const deps = await autoDeps(target(proj, g), g, source, projectId, fileId, String(title || fileName)).catch(e => ({ ...emptyDeps(), error: (e as Error).message }));
    return { ...r, deps };
  };
  const downloadOne = async (proj: string | null, g: GameInfo, source: ModSource, projectId: string, fileId: string, title: string, fileName: string, extra: Extra = {}) => {
    const to = target(proj, g); const item = { source, projectId, fileId, title: String(title || fileName).slice(0, 120), ...extra };
    if (source === 'thunderstore' && g.thunderstore) {
      const v = (await ts.files(g.thunderstore, item.projectId)).find(x => x.version_number === item.fileId); if (!v) throw new Error('Esa versión ya no está.');
      return { done: await fetchInto(to, g.id, { ...item, version: item.version ?? v.version_number }, v.download_url, fileName) };
    }
    if (source === 'curseforge') {
      const [f] = await new core.CurseForge(ctx.cfKey).filesByIds([Number(fileId)]);
      if (!f?.downloadUrl) return { manual: `https://www.curseforge.com/projects/${projectId}` };   // el autor no deja bajar fuera de su página
      return { done: await fetchInto(to, g.id, item, f.downloadUrl, f.fileName, f.hashes?.find(h => h.algo === 1)?.value) };
    }
    if (source === 'nexus' && g.nexus) {
      const u = await nexusUser();
      if (u.premium) return { done: await fetchInto(to, g.id, item, await nexus().downloadLink(g.nexus, Number(projectId), Number(fileId)), fileName) };
      // (Sin Premium las dependencias se bajan cuando llega el nxm:// de este archivo.)
      // Sin Premium: Nexus pide un clic en su página («Download with Manager») que nos llama con nxm://.
      if (!nxmProto('is')) return { needNxm: true };   // se activa en Ajustes; no se lo quitamos a Vortex/MO2 solo
      pending.splice(0, pending.length, ...pending.filter(p => Date.now() - p.at < 3600_000));
      pending.push({ gameId: g.id, game: g.nexus, modId: Number(projectId), fileId: Number(fileId), proj: to, title: item.title, fileName: String(fileName), at: Date.now() });
      await shell.openExternal(nexusManagerUrl(g.nexus, Number(projectId), Number(fileId)));
      return { waiting: true };
    }
    throw new Error('Fuente no válida.');
  };
  // ───────── Dependencias de otros juegos (Thunderstore, CurseForge, Nexus) ─────────
  type Deps = { added: string[]; waiting: string[]; optional: string[]; manual: { name: string; url: string }[]; error?: string };
  const emptyDeps = (): Deps => ({ added: [], waiting: [], optional: [], manual: [] });
  /** Lo que necesita un mod recién bajado: se baja solo (y lo que necesite eso, hasta 4 niveles y 40 mods). */
  const autoDeps = async (proj: string, g: GameInfo, source: ModSource, projectId: string, fileId: string, parent: string,
    out: Deps = emptyDeps(), seen = new Set<string>(), depth = 0): Promise<Deps> => {
    if (depth > 4 || seen.size > 40) return out;
    seen.add(`${source}:${projectId}`.toLowerCase());
    const have = () => new Set(mods.state(proj, g.id).items.map(i => `${i.source}:${i.projectId}`.toLowerCase()));
    const next: { source: ModSource; projectId: string; fileId: string; title: string; fileName: string; version: string }[] = [];
    if (source === 'thunderstore' && g.thunderstore) {
      const list = await ts.list(g.thunderstore);
      const find = (id: string) => list.find(x => `${x.owner}/${x.name}`.toLowerCase() === id.toLowerCase());
      const pkg = find(projectId); const ver = pkg?.versions.find(v => v.version_number === fileId) ?? pkg?.versions[0];
      // Las versiones viejas no traen dependencias en la lista recortada (0.2.36): se usan las de la última.
      for (const d of ver?.dependencies ?? pkg?.versions[0]?.dependencies ?? []) {
        const p = parseTsDep(d); const dp = p && find(p.id); const v = dp?.versions.find(x => /^https:\/\/(gcdn\.)?thunderstore\.io\//.test(x.download_url));
        if (!p || !dp || !v) { out.optional.push(String(d)); continue; }
        next.push({ source, projectId: `${dp.owner}/${dp.name}`, fileId: v.version_number, title: dp.name.replace(/_/g, ' '), fileName: `${dp.owner}-${dp.name}-${v.version_number}.zip`, version: v.version_number });
      }
    } else if (source === 'curseforge') {
      const cf = new core.CurseForge(ctx.cfKey); const [f] = await cf.filesByIds([Number(fileId)]);
      for (const d of (f?.dependencies ?? []).filter(x => x.relationType === 3).slice(0, 20)) {
        if (have().has(`curseforge:${d.modId}`)) continue;
        const files = await cf.modFiles(d.modId);
        const pick = files.find(x => !!x.downloadUrl && [null, 'pc'].includes(filePlatform(x.fileName))) ?? files[0];
        const name = await cf.modDetail(d.modId).then(r => String(r.mod?.name ?? d.modId)).catch(() => String(d.modId));
        if (!pick) { out.optional.push(name); continue; }
        next.push({ source, projectId: String(d.modId), fileId: String(pick.id), title: name, fileName: pick.fileName, version: pick.fileName });
      }
    } else if (source === 'nexus' && g.nexus) {
      const items = mods.state(proj, g.id).items;
      const plan = planNexusReqs(await nexus().requirements(g.nexus, Number(projectId)), new Set(items.filter(i => i.source === 'nexus').map(i => i.projectId)),
        items.some(i => isLoaderPack(i.projectId)) || (!!g.thunderstore && g.loader?.name === 'BepInEx'));
      out.optional.push(...plan.optional); out.manual.push(...plan.manual);
      for (const p of plan.install) {
        const files = await nexus().files(g.nexus, Number(p.id)).catch(() => []); const main = files[0];
        if (!main) { out.manual.push({ name: p.name, url: `https://www.nexusmods.com/${g.nexus}/mods/${p.id}` }); continue; }
        next.push({ source, projectId: p.id, fileId: String(main.fileId), title: p.name, fileName: main.fileName, version: main.version });
      }
    }
    for (const n of next) {
      const k = `${n.source}:${n.projectId}`.toLowerCase(); if (seen.has(k) || have().has(k)) continue; seen.add(k);
      const r: any = await downloadOne(proj, g, n.source, n.projectId, n.fileId, n.title, n.fileName, { version: n.version, neededBy: parent }).catch(e => ({ error: (e as Error).message }));
      if (r?.done) { out.added.push(n.title); await autoDeps(proj, g, n.source, n.projectId, n.fileId, n.title, out, seen, depth + 1); }
      else if (r?.waiting || r?.needNxm) out.waiting.push(n.title);
      else if (r?.manual) out.manual.push({ name: n.title, url: r.manual });
      else out.optional.push(n.title);
    }
    out.optional = [...new Set(out.optional)];
    return out;
  };

  /** Llega un nxm:// (la app ya abierta o al arrancar): se pide el enlace con su key y se baja al proyecto que lo pidió. */
  const handleNxm = async (url: string) => {
    const l = parseNxm(url); if (!l) return;
    if (nxmExpired(l)) return send({ type: 'error', text: 'nexus.expired' });
    const i = pending.findIndex(p => p.game === l.game && p.modId === l.modId && (p.fileId === l.fileId || !p.fileId));
    const p = i >= 0 ? pending.splice(i, 1)[0] : null;
    const g = ALL_GAMES.concat(customGames()).find(x => x.nexus === l.game);
    const proj = p?.proj ?? `explore-${g?.id ?? 'nexus'}`;
    try {
      const uri = await nexus().downloadLink(l.game, l.modId, l.fileId, l);
      const name = p?.fileName || safeFileName(decodeURIComponent(new URL(uri).pathname.split('/').pop() ?? `nexus-${l.modId}-${l.fileId}.zip`));
      await fetchInto(proj, p?.gameId ?? g?.id ?? 'nexus', { source: 'nexus', projectId: String(l.modId), fileId: String(l.fileId), title: p?.title ?? `Nexus ${l.modId}` }, uri, name);
      // Cuenta gratis: las dependencias se piden ahora que llegó el archivo (cada una abre su página de Nexus).
      const gg = p ? findGame(p.gameId) : g;
      if (gg && !p?.pack) { const deps = await autoDeps(proj, gg, 'nexus', String(l.modId), String(l.fileId), p?.title ?? `Nexus ${l.modId}`).catch(() => null);
        if (!p?.pack && deps && (deps.added.length || deps.waiting.length || deps.manual.length || deps.optional.length)) send({ type: 'deps', project: proj, deps }); }
    } catch (e) { send({ type: 'error', text: (e as Error).message }); }
    if (p?.pack) await openNextPack(p.pack).catch(() => {});   // modpack: la página del siguiente archivo
  };
  const ensureNxm = () => { if (!nxmProto('is')) nxmProto('set'); };

  // ───────── Mods del proyecto: lista, poner en el juego, quitar, jugar ─────────
  // El proyecto puede estar abierto (copia de trabajo) o no (Explorar baja directo a un proyecto guardado).
  const projDraft = (proj: string) => { const st = ctx.store(); try { return st.load(String(proj)).draft; } catch { return st.savedData(String(proj)).draft; } };
  const projGame = (proj: string) => {
    const id = projDraft(proj).game ?? 'minecraft'; const g = findGame(id);
    if (g.id !== id) mods.renameGame(String(proj), id, g.id);   // sus mods bajados siguen siendo del proyecto
    return g;
  };
  /** Juego sin reglas (agregado o detectado): si se sabe qué cargador usa, se ponen los mods como en el catálogo. */
  const withInferred = (g: GameInfo, proj: string, dir: string | null): GameInfo => {
    if (g.install || g.anticheat || !(g.custom || g.id.startsWith('auto-')) || !dir) return g;
    const lay = inferLayout(dir, mods.state(String(proj), g.id).items.map(i => path.join(mods.filesDir(String(proj)), i.file)));
    if (lay === 'bepinex') return { ...g, layout: lay, install: { base: 'game', dir: 'BepInEx/plugins', unzip: true, perMod: true },
      loader: { name: 'BepInEx', check: 'BepInEx/core', url: 'https://github.com/BepInEx/BepInEx/releases' } };
    if (lay === 'melon') return { ...g, layout: lay, install: { base: 'game', dir: 'Mods', unzip: true },
      loader: { name: 'MelonLoader', check: 'MelonLoader', url: 'https://github.com/LavaGang/MelonLoader/releases' } };
    return g;
  };
  const view = async (proj: string) => {
    const g0 = projGame(proj); const inst = await detect(); const found = gameDirOf(g0, inst);
    const g = withInferred(g0, proj, mods.gameDir(String(proj)) ?? found);
    const custom = mods.gameDir(String(proj)); const dir = custom ?? found;
    const check = custom ? checkGameDir(g.id, custom) : null;
    const to = check && !check.ok ? null : installDir(g, dir, path.join(os.homedir(), 'Documents'));
    const loaderOk = !g.loader?.check || !dir ? null : fs.existsSync(path.join(dir, ...g.loader.check.split('/')));
    // «Jugar» abre el juego de Steam: solo si se usa la carpeta del cliente (no la de un servidor dedicado).
    const isClient = !custom || (!!found && path.resolve(custom) === path.resolve(found)) || (check?.ok === true && check.kind === 'client');
    const st = mods.state(String(proj), g.id);
    // Lo bajado en Explorar sin proyecto: solo pasa a este proyecto si el creador lo pide («Pasarlos a este proyecto»).
    const fromExplore = mods.state(`explore-${g.id}`, g.id).items.length;
    // Mods guardados desde el celular (llegan con la nube) que aún no se bajaron en esta PC.
    let saved: GameModRef[] = []; try { saved = ctx.store().savedData(String(proj)).meta.gameMods ?? []; } catch { /* proyecto sin guardar */ }
    const fromPhone = pendingGameMods(saved, st.items.map(i => `${i.source}:${i.projectId}`));
    return { ...st, fromPhone, fromExplore, game: g.id, gameDir: dir, target: to, installMode: g.install?.base ?? null, anticheat: !!g.anticheat,
      canPlay: !!g.appid && !!found && isClient, customDir: custom, foundDir: found, dirKind: check?.ok ? check.kind : null, dirProblem: check && !check.ok ? check.reason : null,
      canPickDir: g.install?.base === 'game' && !g.anticheat, canShare: !!g.share && !g.anticheat, loader: g.loader ? { name: g.loader.name, url: g.loader.url, ok: loaderOk } : null };
  };
  /** Elegir otra carpeta del juego (p. ej. el servidor dedicado de 7 Days). Se revisa antes de aceptarla. */
  ipcMain.handle('gamePickDir', safe(async (_e: unknown, proj: string) => {
    const g = projGame(proj); const w = ctx.win();
    // Igual que canPickDir de la vista: sin instalar en la carpeta del juego o con anticheat no hay carpeta que elegir.
    if (g.install?.base !== 'game' || g.anticheat) throw new Error(g.anticheat ? 'juegos.noInstallAnticheat' : 'juegos.noInstall');
    const r = w ? await dialog.showOpenDialog(w, { properties: ['openDirectory'] }) : null;
    if (!r || r.canceled || !r.filePaths[0]) return view(proj);
    const c = checkGameDir(g.id, r.filePaths[0]); if (!c.ok) throw new Error(`juegos.dir.${c.reason}`);
    mods.setGameDir(String(proj), r.filePaths[0]); return view(proj);
  }));
  ipcMain.handle('gameResetDir', safe(async (_e: unknown, proj: string) => { mods.setGameDir(String(proj), null); return view(proj); }));
  /** Qué mods tiene ya cada proyecto («fuente:id»), para marcar «Ya instalado» en Explorar. */
  ipcMain.handle('gameModKeys', safe(async (_e: unknown, projs: string[]) =>
    Object.fromEntries((Array.isArray(projs) ? projs : []).slice(0, 200).map(p => {
      try { return [String(p), mods.state(String(p)).items.map(i => `${i.source}:${i.projectId}`)]; } catch { return [String(p), []]; }
    }))));
  ipcMain.handle('gameMods', safe((_e: unknown, proj: string) => view(proj)));
  ipcMain.handle('gameAdoptExplore', safe(async (_e: unknown, proj: string) => {
    const g = projGame(proj); const n = mods.adopt(`explore-${g.id}`, String(proj), g.id); return { ...(await view(proj)), adopted: n };
  }));
  ipcMain.handle('gameModRemove', safe(async (_e: unknown, proj: string, key: string) => { mods.remove(String(proj), String(key)); return view(proj); }));
  ipcMain.handle('gameInstall', safe(async (_e: unknown, proj: string) => {
    let v = await view(proj); if (!v.target) throw new Error('juegos.cantInstall');
    const g = withInferred(projGame(proj), proj, v.gameDir);
    // Sin BepInEx ningún mod carga: si falta, se agrega solo (el de Thunderstore) antes de poner los mods.
    let deps: { added: string[]; missing: string[] } = { added: [], missing: [] };
    // (Si el juego ya tiene BepInEx puesto a mano, no se baja otro.)
    // Igual con MelonLoader (Schedule I): el de Nexus es solo un instalador .exe, se usa el de Thunderstore.
    const lay = g.share?.layout ?? g.layout; const ldr = lay === 'bepinex' || lay === 'melon' ? lay : null;
    const loaderInGame = () => !!v.gameDir && (ldr === 'melon'
      ? fs.existsSync(path.join(v.gameDir, 'MelonLoader', 'net6', 'MelonLoader.dll')) || fs.existsSync(path.join(v.gameDir, 'MelonLoader', 'net35', 'MelonLoader.dll'))
      : fs.existsSync(path.join(v.gameDir, 'BepInEx', 'core')) && fs.existsSync(path.join(v.gameDir, 'winhttp.dll')));
    if (ldr && v.items.length && !mods.hasLoader(String(proj), ldr) && !loaderInGame()) { deps = await addTsDeps(String(proj), g).catch(() => deps); v = await view(proj); }
    const r = mods.install(String(proj), g, v.target!, v.gameDir);
    return { ...(await view(proj)), result: { ...r, added: deps.added, noLoader: !!ldr && !r.loader && !loaderInGame() } };
  }));
  ipcMain.handle('gameUninstall', safe(async (_e: unknown, proj: string) => { mods.uninstall(String(proj)); return view(proj); }));
  ipcMain.handle('gamePlay', safe(async (_e: unknown, proj: string) => {
    const g = projGame(proj); if (!g.appid) throw new Error('juegos.noSteam');
    const v = await view(proj); if (!v.canPlay) throw new Error('juegos.dir.notClient');
    // 7 Days to Die con mods: sin EasyAntiCheat (con EAC el juego se salta los mods con DLL, como Harmony). Steam debe estar abierto.
    const exe = g.id === '7dtd' && v.installed.length && v.foundDir ? path.join(v.foundDir, '7DaysToDie.exe') : null;
    if (exe && fs.existsSync(exe)) { spawn(exe, ['-noeac'], { cwd: v.foundDir!, detached: true, stdio: 'ignore' }).unref(); return { ok: true, noEac: true }; }
    await shell.openExternal(`steam://run/${g.appid}`); return { ok: true };
  }));
  ipcMain.handle('gameOpenFolder', safe(async (_e: unknown, proj: string | null, game?: string) => {
    const dir = proj ? mods.filesDir(String(proj)) : mods.filesDir(`explore-${findGame(String(game)).id}`);
    fs.mkdirSync(dir, { recursive: true }); await shell.openPath(dir); return { ok: true };
  }));
  /** Bedrock: «instalar» es abrir el .mcpack/.mcaddon; Windows se lo pasa a Minecraft, que lo importa. */
  ipcMain.handle('gameOpenFile', safe(async (_e: unknown, proj: string, key: string) => {
    const it = mods.state(String(proj)).items.find(x => x.key === key); if (!it) throw new Error('No está.');
    if (!/[.](mcpack|mcaddon|mcworld|mctemplate)$/i.test(it.file)) throw new Error('juegos.onlyBedrock');
    const err = await shell.openPath(path.join(mods.filesDir(String(proj)), it.file)); if (err) throw new Error(err); return { ok: true };
  }));
  ipcMain.handle('gameAddFiles', safe(async (_e: unknown, proj: string, title?: string) => {
    const w = ctx.win(); const r = w ? await dialog.showOpenDialog(w, { title: String(title || '').slice(0, 80) || undefined, properties: ['openFile', 'multiSelections'] }) : null;
    for (const f of r?.canceled ? [] : r?.filePaths ?? []) {
      const tmp = path.join(mods.dir(String(proj)), `in-${Date.now()}.part`); fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.copyFileSync(f, tmp);
      mods.add(String(proj), { key: `file:${path.basename(f)}`, source: 'file', projectId: path.basename(f), fileId: '0', title: path.basename(f) }, tmp, path.basename(f), projGame(proj).id);
    }
    return view(proj);
  }));

  // ───────── «Crear .exe para compartir» (R.E.P.O., 7 Days…) ─────────
  // Antes de armarlo se agregan al proyecto las dependencias de Thunderstore que falten (y BepInExPack), para que al
  // amigo le funcione igual. Solo se baja de thunderstore.io (https). El juego nunca va dentro del .exe.
  const addTsDeps = async (proj: string, g: GameInfo): Promise<{ added: string[]; missing: string[] }> => {
    const added: string[] = []; const missing = new Set<string>(); const tried = new Set<string>();
    if (!g.thunderstore) return { added, missing: [] };
    const list = await ts.list(g.thunderstore);
    const find = (id: string) => list.find(x => `${x.owner}/${x.name}`.toLowerCase() === id.toLowerCase());
    for (let round = 0; round < 15; round++) {
      const items = mods.state(proj, g.id).items;
      const have = new Set(items.filter(i => i.source === 'thunderstore').map(i => i.projectId.toLowerCase()));
      const want: string[] = [];
      if (g.share?.layout === 'bepinex' && round === 0 && !mods.hasLoader(proj)) want.push('BepInEx/BepInExPack');
      if (g.layout === 'melon' && round === 0 && !mods.hasLoader(proj, 'melon')) want.push('LavaGang/MelonLoader');
      for (const it of items) {
        if (it.source !== 'thunderstore') continue;
        const pkg = find(it.projectId); const ver = pkg?.versions.find(v => v.version_number === it.fileId) ?? pkg?.versions[0];
        for (const d of ver?.dependencies ?? pkg?.versions[0]?.dependencies ?? []) { const p = parseTsDep(d); if (p && !have.has(p.id.toLowerCase())) want.push(p.id); }
      }
      const todo = [...new Set(want)].filter(id => !tried.has(id.toLowerCase()));
      if (!todo.length) break;
      for (const id of todo) {
        tried.add(id.toLowerCase());
        const pkg = find(id); const v = pkg?.versions.find(x => /^https:\/\/(gcdn\.)?thunderstore\.io\//.test(x.download_url));
        if (!pkg || !v) { missing.add(id); continue; }
        await downloadOne(proj, g, 'thunderstore', `${pkg.owner}/${pkg.name}`, v.version_number, pkg.name.replace(/_/g, ' '), `${pkg.owner}-${pkg.name}-${v.version_number}.zip`, { version: v.version_number, neededBy: g.loader?.name ?? 'BepInEx' });
        added.push(`${pkg.name.replace(/_/g, ' ')} ${v.version_number}`);
      }
    }
    return { added, missing: [...missing] };
  };
  const shareText = (x: unknown, max: number) => String(x ?? '').replace(/[\u0000-\u001f<>"|?*]/g, '').trim().slice(0, max);
  ipcMain.handle('gameShareExe', safe(async (_e: unknown, proj: string, o?: { name?: string; version?: string; author?: string; configs?: boolean }) => {
    const p = String(proj); const g = projGame(p);
    if (!g.share || g.anticheat) throw new Error('share.notSupported');
    const deps = await addTsDeps(p, g);
    const st = mods.state(p, g.id); if (!st.items.length) throw new Error('share.empty');
    const v = await view(p);
    const configs = o?.configs && v.gameDir ? collectConfigs(v.gameDir, g.share.layout) : [];
    const draft = projDraft(p) as { name?: string };
    const name = shareText(o?.name, 60) || shareText(draft.name, 60) || g.name;
    const version = /^[0-9A-Za-z.\-]{1,20}$/.test(String(o?.version ?? '')) ? String(o!.version) : '1';
    const w = ctx.win(); const def = path.join(app.getPath('desktop'), `${safeFileName(name).replace(/\.[^.]*$/, '') || 'mods'}.exe`);
    const r = w ? await dialog.showSaveDialog(w, { defaultPath: def, filters: [{ name: 'Windows', extensions: ['exe'] }] }) : null;
    if (!r || r.canceled || !r.filePath) return { canceled: true, ...deps };
    const out = /\.exe$/i.test(r.filePath) ? r.filePath : `${r.filePath}.exe`;
    // Carpeta de cada mod en BepInEx/plugins: Thunderstore «Dueño-Nombre»; Nexus/CurseForge «Título-id» (el id solo es un número).
    const sources: ShareSource[] = st.items.map(i => ({ title: i.title, version: i.version ?? (i.source === 'thunderstore' ? i.fileId : ''), file: path.join(mods.filesDir(p), i.file),
      projectId: i.source === 'thunderstore' || i.source === 'file' ? i.projectId : `${i.title}-${i.projectId}` }));
    const res = buildShareExe(shareTemplateExe(), out, { id: shareId(p), name, version, author: shareText(o?.author, 40), gameId: g.id, gameName: g.name,
      appid: g.appid ?? 0, exes: g.share.exes, layout: g.share.layout, branch: g.share.layout === 'melon' && v.gameDir ? gameBranch(v.gameDir) : null }, sources, configs);
    shell.showItemInFolder(out);
    return { ...res, out, ...deps, view: await view(p) };
  }));

  // ───────── Bedrock: activar los add-ons en un mundo ─────────
  // Abrir el .mcpack solo lo importa; para que aparezca hay que ponerlo en el mundo (world_*_packs.json). Ver bedrock.ts.
  const bedrockPacks = (proj: string): BedrockPack[] => mods.state(proj, BEDROCK.id).items.flatMap(i => {
    try { return readPacks(path.join(mods.filesDir(proj), i.file)); } catch { return []; }
  });
  const bedrockRunning = () => new Promise<boolean>(res => execFile('tasklist', ['/FI', 'IMAGENAME eq Minecraft.Windows.exe', '/NH'], { windowsHide: true, timeout: 5000 },
    (err, out) => res(!err && /Minecraft\.Windows\.exe/i.test(String(out)))));
  ipcMain.handle('bedrockWorlds', safe(async (_e: unknown, proj: string) => {
    if (projGame(String(proj)).id !== BEDROCK.id) throw new Error('juegos.onlyBedrock');
    const worlds = listWorlds().map(w => ({ key: `${w.mojang}|${w.id}`, name: w.name, modified: w.modified }));
    return { worlds, analysis: analyze(bedrockPacks(String(proj)), installedUuids()) };
  }));
  ipcMain.handle('bedrockApply', safe(async (_e: unknown, proj: string, key: string) => {
    if (projGame(String(proj)).id !== BEDROCK.id) throw new Error('juegos.onlyBedrock');
    const w = listWorlds().find(x => `${x.mojang}|${x.id}` === String(key)); if (!w) throw new Error('bedrock.noWorld');
    if (await bedrockRunning()) throw new Error('bedrock.closeGame');
    const packs = bedrockPacks(String(proj)); if (!packs.some(p => p.kind === 'bp' || p.kind === 'rp')) throw new Error('bedrock.noPacks');
    return { ...applyToWorld(packs, w), analysis: analyze(packs, installedUuids()) };
  }));

  // ───────── Nexus: llave, Premium y nxm:// ─────────
  const nexusView = async () => {
    const k = nexusKey(ctx.root); let u: NexusUser | null = null; let error = '';
    if (k) try { u = await nexusUser(); } catch (e) { error = (e as Error).message; }
    return { set: !!k, masked: maskKey(k), user: u, error, remaining: nx?.remaining ?? null, nxm: nxmProto('is') };
  };
  ipcMain.handle('nexusStatus', safe(nexusView));
  ipcMain.handle('setNexusKey', safe(async (_e: unknown, key: string) => {
    const k = String(key ?? '').trim();
    if (k) await new Nexus(k, app.getVersion()).validate();   // no guardar una llave que Nexus rechaza
    setNexusKey(ctx.root, k); user = null; return nexusView();
  }));
  // ───────── Steam Web API (opcional: listar el Workshop) y Thunderstore (sin llave) ─────────
  const steamView = async (check = true) => {
    const k = steamKey(ctx.root); let error = '';
    if (k && check) try { await new SteamWorkshop(k).test(); } catch (e) { error = (e as Error).message; }
    return { set: !!k, masked: maskKey(k), error };
  };
  ipcMain.handle('steamStatus', safe(() => steamView()));
  ipcMain.handle('setSteamKey', safe(async (_e: unknown, key: string) => {
    const k = String(key ?? '').trim();
    if (k) await new SteamWorkshop(k).test();   // no guardar una llave que Steam rechaza
    setSteamKey(ctx.root, k); return steamView(false);
  }));
  ipcMain.handle('tsStatus', safe(async () => {
    const r = await fetch('https://thunderstore.io/api/experimental/community/', { headers: { Accept: 'application/json', 'User-Agent': 'LauncherBuilder' }, signal: AbortSignal.timeout(7000) })
      .catch(() => null);
    return { ok: !!r?.ok };
  }));
  ipcMain.handle('nxmRegister', safe(async (_e: unknown, on: boolean) => {
    if (on) ensureNxm(); else nxmProto('remove'); return nexusView();
  }));

  // ───────── «Agregar juego» ─────────
  ipcMain.handle('gameCatalogSearch', safe(async (_e: unknown, q: string) => {
    const n = normName(String(q ?? '')); if (n.length < 2) return [];
    const [cf, nxg] = await Promise.all([cfAllowed(), nexusGames()]);
    const out = new Map<string, { name: string; cfId?: number; nexus?: string; mods?: number }>();
    for (const g of cf ?? []) if (normName(g.name).includes(n)) out.set(normName(g.name), { name: g.name, cfId: g.id });
    for (const g of nxg) if (normName(g.name).includes(n)) { const k = normName(g.name); out.set(k, { ...out.get(k), name: g.name, nexus: g.domain, mods: g.mods }); }
    return [...out.values()].sort((a, b) => (b.mods ?? 0) - (a.mods ?? 0)).slice(0, 20);
  }));
  ipcMain.handle('addCustomGame', safe(async (_e: unknown, g: { name: string; cfId?: number; nexus?: string; appid?: number }) => {
    const name = String(g?.name ?? '').trim().slice(0, 80); if (!name) throw new Error('Falta el nombre.');
    const nexusDomain = g.nexus && /^[a-z0-9]{1,60}$/.test(g.nexus) ? g.nexus : undefined; const cfId = Number.isInteger(g.cfId) ? g.cfId : undefined;
    if (!nexusDomain && !cfId) throw new Error('juegos.noSource');
    const id = `custom-${(nexusDomain ?? `cf${cfId}`)}`.slice(0, 30);
    const list = (loadSettings(ctx.root).customGames ?? []).filter(x => x.id !== id);
    const appid = Number.isInteger(g.appid) ? g.appid : matchGame(name)?.appid;   // p. ej. Palworld: el catálogo sabe su ficha de Steam
    saveSettings(ctx.root, { customGames: [...list, { id, name, cfId, nexus: nexusDomain, ...(appid ? { appid } : {}) }] });
    return { id };
  }));
  ipcMain.handle('removeCustomGame', safe(async (_e: unknown, id: string) => {
    saveSettings(ctx.root, { customGames: (loadSettings(ctx.root).customGames ?? []).filter(x => x.id !== id) }); return { ok: true };
  }));

  /** Al borrar un proyecto: se quita del juego lo que se puso y se borran sus archivos. */
  const forget = (proj: string) => { try { mods.uninstall(String(proj)); fs.rmSync(mods.dir(String(proj)), { recursive: true, force: true }); } catch { /* no era de otro juego */ } };
  /** Un juego detectado solo (auto-...) se guarda al crear un proyecto con él, para que siga existiendo al reabrir la app. */
  const remember = (g: GameInfo) => {
    if (!g.id.startsWith('auto-') || customGames().some(x => x.id === g.id)) return;
    const list = loadSettings(ctx.root).customGames ?? [];
    saveSettings(ctx.root, { customGames: [...list, { id: g.id, name: g.name, ...(g.cfId ? { cfId: g.cfId } : {}), ...(g.nexus ? { nexus: g.nexus } : {}), ...(Number.isInteger(g.appid) ? { appid: g.appid } : {}) }] });
  };
  /** Mods bajados y puestos en el juego de un proyecto (Inicio y Mis proyectos). */
  const modCount = (proj: string, game?: string) => { try { const s = mods.state(String(proj), game); return { mods: s.items.length, inGame: s.installed.length }; } catch { return { mods: 0, inGame: 0 }; } };
  return { handleNxm, forget, remember, modCount, cfIcons: async () => (await cfAllowed()) ?? [], extraGames: () => [...customGames(), ...autoGames] };
}

/** En desarrollo Electron necesita la ruta del script para que Windows lo abra con el nxm://. */
function nxmProto(op: 'is' | 'set' | 'remove'): boolean {
  const dev = process.defaultApp && process.argv[1];
  const f = op === 'is' ? app.isDefaultProtocolClient : op === 'set' ? app.setAsDefaultProtocolClient : app.removeAsDefaultProtocolClient;
  return dev ? f.call(app, 'nxm', process.execPath, [path.resolve(process.argv[1])]) : f.call(app, 'nxm');
}
/** El nxm:// que venga en los argumentos (Windows abre la app con el enlace como argumento). */
export const nxmFromArgv = (argv: string[]) => argv.find(a => /^nxm:\/\//i.test(a)) ?? null;
