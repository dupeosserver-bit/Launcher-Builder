import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { loaderPrefix, modInfoV2, modsPlan } from '../src/shared/sharePlan';
import { GameMods } from '../src/main/gameMods';
import { gameById } from '../src/shared/games';

const V1 = `<?xml version="1.0" encoding="UTF-8" ?>\n<xml>\n\t<ModInfo>\n\t\t<Name value="30K-itemstack" />\n\t\t<Description value="30000 Item Stack Size" />\n\t\t<Version value="1.1" />\n\t</ModInfo>\n</xml>`;

describe('reglas de instalación (0.2.28)', () => {
  it('reconoce BepInEx de Nexus (doorstop + core) aunque venga en una carpeta', () => {
    expect(loaderPrefix(['BepInEx Pack for TCG/winhttp.dll', 'BepInEx Pack for TCG/BepInEx/core/BepInEx.dll'])).toBe('BepInEx Pack for TCG/');
    expect(loaderPrefix(['winhttp.dll', 'doorstop_config.ini', 'BepInEx/core/BepInEx.Preloader.dll'])).toBe('');
    expect(loaderPrefix(['plugins/Mod.dll', 'winhttp.dll'])).toBeNull();   // sin core no es el cargador
  });

  it('7 Days: cada ModInfo.xml marca su mod, sin anidar dos veces', () => {
    const r = modsPlan(['Mods/MiMod/MiMod/ModInfo.xml', 'Mods/MiMod/MiMod/Config/items.xml', 'LEEME.txt'], 'pkg').map(x => x.rel);
    expect(r).toEqual(['Mods/MiMod/ModInfo.xml', 'Mods/MiMod/Config/items.xml']);
    expect(modsPlan(['ModInfo.xml', 'Config/items.xml'], '30K').map(x => x.rel)).toEqual(['Mods/30K/ModInfo.xml', 'Mods/30K/Config/items.xml']);
    expect(modsPlan(['z30K-itemstack/ModInfo.XML', 'z30K-itemstack/Config/items.xml'], 'p').map(x => x.rel)).toEqual(['Mods/z30K-itemstack/ModInfo.XML', 'Mods/z30K-itemstack/Config/items.xml']);
  });

  it('pasa un ModInfo.xml viejo (V1) a V2 y deja igual uno V2', () => {
    const v2 = modInfoV2(V1)!;
    expect(v2).not.toMatch(/<ModInfo>/i);
    expect(v2).toMatch(/<Name value="30K-itemstack" \/>\n\t<DisplayName value="30K-itemstack" \/>/);
    expect(v2).toContain('<Version value="1.1" />');
    expect(modInfoV2(v2)).toBeNull();
  });
});

describe('«Poner en el juego» con BepInEx y Mods/', () => {
  let root = ''; let game = ''; let mods: GameMods;
  const zip = (files: Record<string, string>) => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v)); return z.toBuffer(); };
  const add = (proj: string, key: string, projectId: string, name: string, data: Buffer, source: 'nexus' | 'thunderstore' = 'nexus') => {
    const tmp = path.join(root, name); fs.writeFileSync(tmp, data);
    mods.add(proj, { key, source, projectId, fileId: '1', title: name.replace(/\.zip$/, '') }, tmp, name, proj.startsWith('t') ? 'tcg' : '7dtd');
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-inst-')); game = path.join(root, 'juego'); fs.mkdirSync(game);
    mods = new GameMods(path.join(root, 'data'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('TCG: BepInEx de Nexus va a la raíz y los mods a plugins/<paquete>; quitar deja todo como estaba', () => {
    fs.writeFileSync(path.join(game, 'Card Shop Simulator.exe'), 'x');
    add('tcg1', 'nexus:1', '1', 'BepInExPack.zip', zip({ 'BepInEx Pack for TCG/winhttp.dll': 'w', 'BepInEx Pack for TCG/doorstop_config.ini': 'd', 'BepInEx Pack for TCG/version.dll': 'v',
      'BepInEx Pack for TCG/BepInEx/core/BepInEx.Preloader.dll': 'p', 'BepInEx Pack for TCG/BepInEx/config/BepInEx.cfg': 'c' }));
    add('tcg1', 'nexus:2', '2', 'Pack.zip', zip({ 'BepInEx/plugins/Phone/Phone.dll': 'ph', 'BepInEx/config/phone.cfg': 'cfg' }));
    const r = mods.install('tcg1', gameById('tcg')!, path.join(game, 'BepInEx', 'plugins'), game);
    expect(r).toMatchObject({ installed: 2, skipped: [], loader: true });
    for (const f of ['winhttp.dll', 'doorstop_config.ini', 'BepInEx/core/BepInEx.Preloader.dll', 'BepInEx/config/BepInEx.cfg', 'BepInEx/plugins/2/Phone/Phone.dll', 'BepInEx/config/phone.cfg'])
      expect(fs.existsSync(path.join(game, f)), f).toBe(true);
    expect(fs.existsSync(path.join(game, 'version.dll'))).toBe(false);          // solo un doorstop en la raíz
    expect(fs.existsSync(path.join(game, 'BepInEx', 'plugins', '1'))).toBe(false); // el cargador ya no queda dentro de plugins
    fs.writeFileSync(path.join(game, 'BepInEx', 'LogOutput.log'), 'del juego');   // lo que crea el juego se queda
    mods.uninstall('tcg1');
    expect(fs.readdirSync(game).sort()).toEqual(['BepInEx', 'Card Shop Simulator.exe']);
    expect(fs.readdirSync(path.join(game, 'BepInEx'))).toEqual(['LogOutput.log']);
  });

  it('no pisa lo que no es nuestro: la config del jugador se queda y un mod que choca no se pone', () => {
    fs.mkdirSync(path.join(game, 'BepInEx', 'config'), { recursive: true }); fs.writeFileSync(path.join(game, 'BepInEx', 'config', 'phone.cfg'), 'MIA');
    fs.mkdirSync(path.join(game, 'BepInEx', 'plugins', '3'), { recursive: true }); fs.writeFileSync(path.join(game, 'BepInEx', 'plugins', '3', 'A.dll'), 'ajeno');
    add('tcg2', 'nexus:2', '2', 'Pack.zip', zip({ 'plugins/Phone.dll': 'ph', 'config/phone.cfg': 'nueva' }));
    add('tcg2', 'nexus:3', '3', 'A.zip', zip({ 'A.dll': 'nuestro' }));
    const r = mods.install('tcg2', gameById('tcg')!, '', game);
    expect(r.skipped).toEqual(['A.zip']); expect(r.loader).toBe(false);
    expect(fs.readFileSync(path.join(game, 'BepInEx', 'config', 'phone.cfg'), 'utf8')).toBe('MIA');
    expect(fs.readFileSync(path.join(game, 'BepInEx', 'plugins', '3', 'A.dll'), 'utf8')).toBe('ajeno');
    expect(fs.existsSync(path.join(game, 'BepInEx', 'plugins', '2', 'Phone.dll'))).toBe(true);
  });

  it('7 Days: el mod viejo queda en Mods/<mod>/ con ModInfo.xml V2 y se avisa', () => {
    fs.writeFileSync(path.join(game, '7DaysToDie.exe'), 'x');
    add('dias', 'nexus:157', '157', '30KStacks.zip', zip({ 'z30K-itemstack/ModInfo.XML': V1, 'z30K-itemstack/Config/items.xml': '<configs/>' }));
    const r = mods.install('dias', gameById('7dtd')!, path.join(game, 'Mods'), game);
    expect(r).toMatchObject({ installed: 1, legacy: ['30KStacks'] });
    const info = fs.readFileSync(path.join(game, 'Mods', 'z30K-itemstack', 'ModInfo.XML'), 'utf8');
    expect(info).not.toMatch(/<ModInfo>/); expect(info).toContain('<DisplayName value="30K-itemstack" />');
    mods.uninstall('dias'); expect(fs.readdirSync(game)).toEqual(['7DaysToDie.exe']);
  });
});
