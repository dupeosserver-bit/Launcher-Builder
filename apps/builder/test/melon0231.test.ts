import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { allowedSharePath, dllBranch, melonPlan, melonPrefix, zipPlan } from '../src/shared/sharePlan';
import { GameMods, gameBranch } from '../src/main/gameMods';
import { gameById, MOD_GAMES } from '../src/shared/games';

// Formas de zip sacadas de los mods reales de Schedule I que Yahir bajó de Nexus (dic 2026).
describe('MelonLoader (Schedule I, 0.2.31)', () => {
  it('Schedule I está en el catálogo con MelonLoader', () => {
    const g = MOD_GAMES.find(x => x.appid === 3164500)!;
    expect(g).toMatchObject({ id: 'schedule1', layout: 'melon', thunderstore: 'schedule-i', loader: { name: 'MelonLoader' } });
  });

  it('reconoce el MelonLoader de Thunderstore y no el instalador .exe de Nexus', () => {
    expect(melonPrefix(['winhttp.dll', 'MelonLoader/net6/MelonLoader.dll', 'MelonLoader/net35/MelonLoader.dll', 'manifest.json'])).toBe('');
    expect(melonPrefix(['ML/version.dll', 'ML/MelonLoader/net6/MelonLoader.dll'])).toBe('ML/');
    expect(melonPrefix(['MelonLoader.Installer.exe'])).toBeNull();
    expect(melonPrefix(['winhttp.dll', 'Mods/X.dll'])).toBeNull();
  });

  it('cada forma de zip va a Mods/ (o Plugins/, UserLibs/, UserData/)', () => {
    const rels = (e: string[]) => melonPlan(e).map(x => x.rel);
    expect(rels(['BankApp/', 'BankApp/BankApp.dll'])).toEqual(['Mods/BankApp.dll']);
    expect(rels(['mods/BetterStackConfig.json', 'mods/BetterStacks.dll'])).toEqual(['Mods/BetterStackConfig.json', 'Mods/BetterStacks.dll']);
    expect(rels(['DynamicOrdersMod.dll'])).toEqual(['Mods/DynamicOrdersMod.dll']);
    expect(rels(['ModManager&PhoneApp/LICENSE.md', 'ModManager&PhoneApp/Mods/ModManager&PhoneApp.dll'])).toEqual(['Mods/ModManager&PhoneApp.dll']);
    expect(rels(['Mods/PhoneWallpaper.dll', 'Mods/Images/phonewallpaper.png'])).toEqual(['Mods/PhoneWallpaper.dll', 'Mods/Images/phonewallpaper.png']);
    expect(rels(['manifest.json', 'icon.png', 'README.md', 'X.dll', 'UserLibs/Lib.dll', 'Plugins/P.dll'])).toEqual(['UserLibs/Lib.dll', 'Plugins/P.dll', 'Mods/X.dll']);
    expect(rels(['MelonLoader.Installer.exe'])).toEqual([]);
  });

  it('el cargador va a la raíz y nada sale de las carpetas permitidas', () => {
    const e = ['winhttp.dll', 'MelonLoader/net6/MelonLoader.dll', 'manifest.json', 'icon.png', 'README.md'].map(entryName => ({ entryName }));
    expect(zipPlan('melon', e, 'LavaGang/MelonLoader').map(x => [x.rel, x.loader])).toEqual([['winhttp.dll', true], ['MelonLoader/net6/MelonLoader.dll', true]]);
    expect(allowedSharePath('melon', 'Schedule I_Data/Managed/x.dll')).toBe(false);
    expect(allowedSharePath('melon', 'evil.exe')).toBe(false);
    expect(zipPlan('melon', [{ entryName: '../x.dll' }, { entryName: 'C:/x.dll' }], 'p')).toEqual([]);
  });

  it('distingue mods IL2CPP de Mono', () => {
    expect(dllBranch('...Il2CppInterop.Runtime...MelonLoader')).toBe('il2cpp');
    expect(dllBranch('...ScheduleOne...MelonLoader...')).toBe('mono');
    expect(dllBranch('nada')).toBeNull();
  });
});

describe('«Poner en el juego» con MelonLoader', () => {
  let root = ''; let game = ''; let mods: GameMods;
  const zip = (files: Record<string, string>) => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v)); return z.toBuffer(); };
  const add = (key: string, projectId: string, name: string, data: Buffer, source: 'nexus' | 'thunderstore' = 'nexus') => {
    const tmp = path.join(root, name); fs.writeFileSync(tmp, data);
    mods.add('s1', { key, source, projectId, fileId: '1', title: name.replace(/\.zip$/, '') }, tmp, name, 'schedule1');
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-melon-')); game = path.join(root, 'Schedule I'); fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, 'Schedule I.exe'), 'x'); fs.writeFileSync(path.join(game, 'GameAssembly.dll'), 'il2cpp');
    mods = new GameMods(path.join(root, 'data'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('pone MelonLoader en la raíz y los mods en Mods/; salta el instalador y los mods Mono; quitar lo deja limpio', () => {
    expect(gameBranch(game)).toBe('il2cpp');
    add('nexus:1196', '1196', 'MelonLoader-1196.zip', zip({ 'MelonLoader.Installer.exe': 'exe' }));
    add('nexus:678', '678', 'BankApp.zip', zip({ 'BankApp/BankApp.dll': 'Il2CppInterop MelonLoader' }));
    add('nexus:9', '9', 'MonoMod.zip', zip({ 'Mono.dll': 'ScheduleOne MelonLoader' }));
    add('thunderstore:LavaGang/MelonLoader', 'LavaGang/MelonLoader', 'LavaGang-MelonLoader-0.7.4.zip',
      zip({ 'winhttp.dll': 'w', 'MelonLoader/net6/MelonLoader.dll': 'm', 'manifest.json': '{}' }), 'thunderstore');
    expect(mods.hasLoader('s1', 'melon')).toBe(true);
    const r = mods.install('s1', gameById('schedule1')!, path.join(game, 'Mods'), game);
    expect(r).toMatchObject({ installed: 2, loader: true, skipped: ['MelonLoader-1196.zip'], wrongBranch: ['MonoMod'] });
    for (const f of ['winhttp.dll', 'MelonLoader/net6/MelonLoader.dll', 'Mods/BankApp.dll']) expect(fs.existsSync(path.join(game, f)), f).toBe(true);
    expect(fs.existsSync(path.join(game, 'manifest.json'))).toBe(false);
    expect(fs.existsSync(path.join(game, 'Mods', 'Mono.dll'))).toBe(false);
    mods.uninstall('s1');
    expect(fs.readdirSync(game).sort()).toEqual(['GameAssembly.dll', 'Schedule I.exe']);
  });

  it('un mod de Mono sí se pone en la rama «alternate» (Mono)', () => {
    fs.rmSync(path.join(game, 'GameAssembly.dll')); fs.mkdirSync(path.join(game, 'Schedule I_Data', 'Managed'), { recursive: true });
    fs.writeFileSync(path.join(game, 'Schedule I_Data', 'Managed', 'Assembly-CSharp.dll'), 'x');
    add('nexus:9', '9', 'MonoMod.zip', zip({ 'Mono.dll': 'ScheduleOne MelonLoader' }));
    add('nexus:8', '8', 'Il2.zip', zip({ 'Il2.dll': 'Il2CppScheduleOne MelonLoader' }));
    const r = mods.install('s1', gameById('schedule1')!, path.join(game, 'Mods'), game);
    expect(r).toMatchObject({ installed: 1, wrongBranch: ['Il2'] });
    expect(fs.existsSync(path.join(game, 'Mods', 'Mono.dll'))).toBe(true);
  });

  it('un proyecto creado con el juego «detectado» (auto-3164500) sigue teniendo sus mods', () => {
    const tmp = path.join(root, 'a.zip'); fs.writeFileSync(tmp, zip({ 'A.dll': 'Il2Cpp' }));
    mods.add('s2', { key: 'nexus:1', source: 'nexus', projectId: '1', fileId: '1', title: 'A' }, tmp, 'a.zip', 'auto-3164500');
    expect(mods.state('s2', 'schedule1').items).toHaveLength(0);
    mods.renameGame('s2', 'auto-3164500', 'schedule1');
    expect(mods.state('s2', 'schedule1').items).toHaveLength(1);
  });
});

describe('.exe para compartir con MelonLoader (0.2.32)', () => {
  let root = '';
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-mshare-')); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const zipFile = (name: string, files: Record<string, string>) => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v)); const f = path.join(root, name); z.writeZip(f); return f; };

  it('mete MelonLoader en la raíz, los mods en Mods/ y deja fuera los de la otra versión', async () => {
    const { planShare, collectConfigs } = await import('../src/main/shareExe');
    const sources = [
      { title: 'BankApp', version: '2', projectId: 'BankApp-678', file: zipFile('b.zip', { 'BankApp/BankApp.dll': 'Il2CppInterop MelonLoader' }) },
      { title: 'MonoMod', version: '1', projectId: 'MonoMod-9', file: zipFile('m.zip', { 'Mono.dll': 'ScheduleOne MelonLoader' }) },
      { title: 'Doble', version: '1', projectId: 'Doble-5', file: zipFile('d.zip', { 'Mods/Doble.Il2Cpp.dll': 'Il2Cpp MelonLoader', 'Mods/Doble.Mono.dll': 'MelonLoader' }) },
      { title: 'MelonLoader', version: '0.7.4', projectId: 'LavaGang/MelonLoader', file: zipFile('l.zip', { 'winhttp.dll': 'w', 'MelonLoader/net6/MelonLoader.dll': 'm', 'icon.png': 'i' }) },
    ];
    const { files, skipped } = planShare('melon', sources, [], 'il2cpp');
    expect([...files.keys()].sort()).toEqual(['MelonLoader/net6/MelonLoader.dll', 'Mods/BankApp.dll', 'Mods/Doble.Il2Cpp.dll', 'winhttp.dll']);
    expect(skipped).toEqual(['MonoMod']);
    const game = path.join(root, 'g'); fs.mkdirSync(path.join(game, 'UserData'), { recursive: true });
    fs.writeFileSync(path.join(game, 'UserData', 'MelonPreferences.cfg'), 'x'); fs.writeFileSync(path.join(game, 'UserData', 'algo.exe'), 'x');
    expect(collectConfigs(game, 'melon').map(c => c.rel)).toEqual(['UserData/MelonPreferences.cfg']);
  });

  it('Schedule I se puede compartir', () => {
    expect(gameById('schedule1')!.share).toEqual({ layout: 'melon', exes: ['Schedule I.exe'] });
  });
});

describe('juego sin reglas: se adivina el cargador (0.2.33)', () => {
  let root = '';
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-infer-')); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const zipFile = (name: string, files: Record<string, string>) => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v)); const f = path.join(root, name); z.writeZip(f); return f; };

  it('por la carpeta del juego o por los .dll de los mods', async () => {
    const { inferLayout } = await import('../src/main/gameMods');
    const game = path.join(root, 'g'); fs.mkdirSync(game);
    const melonMod = zipFile('a.zip', { 'A.dll': 'xx MelonLoader yy' }); const bepMod = zipFile('b.zip', { 'plugins/B.dll': 'BepInEx.BaseUnityPlugin' });
    const pack = zipFile('c.zip', { 'BepInExPack/BepInEx/core/BepInEx.dll': 'x', 'BepInExPack/winhttp.dll': 'w' });
    expect(inferLayout(game, [melonMod])).toBe('melon');
    expect(inferLayout(game, [bepMod, pack])).toBe('bepinex');
    expect(inferLayout(game, [zipFile('d.zip', { 'readme.txt': 'hola' })])).toBeNull();
    fs.mkdirSync(path.join(game, 'BepInEx', 'core'), { recursive: true });
    expect(inferLayout(game, [melonMod])).toBe('bepinex');      // lo que ya tiene el juego manda
  });
});
