// Otros juegos: lectores de Steam/Epic, enlaces nxm://, fuente correcta por juego, Nexus, Thunderstore e instalar/quitar mods.
// Todo con datos falsos (ninguna llave ni petición real).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { parseAcf, parseEpicItem, parseLibraryFolders, steamGames, epicGames } from '../src/main/games';
import { Nexus, parseNxm, nxmExpired, nexusManagerUrl } from '../src/main/nexus';
import { searchPackages, type TsPackage } from '../src/main/thunderstore';
import { SteamWorkshop } from '../src/main/steamWorkshop';
import { GameMods, checkGameDir, cleanEntry, installDir, safeFileName, zipPrefix } from '../src/main/gameMods';
import { ALL_GAMES, BEDROCK, MINECRAFT, bedrockPart, cleanText, filePlatform, gameById, matchGame, pickSources } from '../src/shared/games';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

describe('Steam: libraryfolders.vdf y appmanifest .acf', () => {
  const vdf = `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t\t"apps"\n\t\t{\n\t\t\t"251570"\t\t"123"\n\t\t}\n\t}\n}`;
  const acf = `"AppState"\n{\n\t"appid"\t\t"251570"\n\t"Universe"\t\t"1"\n\t"name"\t\t"7 Days to Die"\n\t"installdir"\t\t"7 Days To Die"\n\t"StateFlags"\t\t"4"\n}`;
  it('lee las bibliotecas con barras dobles', () => expect(parseLibraryFolders(vdf)).toEqual(['C:\\Program Files (x86)\\Steam', 'D:\\SteamLibrary']));
  it('lee AppID, nombre y carpeta', () => expect(parseAcf(acf)).toEqual({ appid: 251570, name: '7 Days to Die', installdir: '7 Days To Die' }));
  it('un acf sin installdir o sin appid no cuenta', () => {
    expect(parseAcf('"AppState" { "appid" "5" }')).toBeNull();
    expect(parseAcf('"AppState" { "installdir" "X" }')).toBeNull();
  });
  it('steamGames junta todas las bibliotecas y arma la carpeta del juego', () => {
    const root = tmp('lp-steam-'); const lib2 = tmp('lp-lib-');
    fs.mkdirSync(path.join(root, 'steamapps'), { recursive: true }); fs.mkdirSync(path.join(lib2, 'steamapps'), { recursive: true });
    fs.writeFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders" { "1" { "path" "${lib2.replace(/\\/g, '\\\\')}" } }`);
    fs.writeFileSync(path.join(root, 'steamapps', 'appmanifest_105600.acf'), '"AppState" { "appid" "105600" "name" "Terraria" "installdir" "Terraria" }');
    fs.writeFileSync(path.join(lib2, 'steamapps', 'appmanifest_251570.acf'), acf);
    fs.writeFileSync(path.join(lib2, 'steamapps', 'appmanifest_9.acf'), 'basura');
    const g = steamGames(root).sort((a, b) => a.appid - b.appid);
    expect(g.map(x => x.appid)).toEqual([105600, 251570]);
    expect(g[1].dir).toBe(path.join(lib2, 'steamapps', 'common', '7 Days To Die'));
  });
});

describe('Epic: manifiestos .item', () => {
  const item = JSON.stringify({ FormatVersion: 0, AppName: 'Fortnite', DisplayName: 'Fortnite', InstallLocation: 'C:\\Program Files\\Epic Games\\Fortnite', bIsIncompleteInstall: false });
  it('lee nombre, AppName y carpeta', () => expect(parseEpicItem(item)).toEqual({ appName: 'Fortnite', name: 'Fortnite', dir: 'C:\\Program Files\\Epic Games\\Fortnite' }));
  it('ignora instalaciones a medias, JSON roto o sin carpeta', () => {
    expect(parseEpicItem(JSON.stringify({ AppName: 'X', InstallLocation: 'C:\\X', bIsIncompleteInstall: true }))).toBeNull();
    expect(parseEpicItem('{roto')).toBeNull();
    expect(parseEpicItem(JSON.stringify({ AppName: 'X' }))).toBeNull();
  });
  it('epicGames lee solo los .item de la carpeta', () => {
    const d = tmp('lp-epic-'); fs.writeFileSync(path.join(d, 'A.item'), item); fs.writeFileSync(path.join(d, 'B.txt'), item); fs.writeFileSync(path.join(d, 'C.item'), 'x');
    expect(epicGames(d).map(g => g.appName)).toEqual(['Fortnite']);
    expect(epicGames(path.join(d, 'no-existe'))).toEqual([]);
  });
});

describe('nxm://', () => {
  const ok = 'nxm://tcgcardshopsimulator/mods/8/files/20?key=AbC-12_x&expires=1900000000&user_id=55';
  it('lee juego, mod, archivo, key y expires', () =>
    expect(parseNxm(ok)).toEqual({ game: 'tcgcardshopsimulator', modId: 8, fileId: 20, key: 'AbC-12_x', expires: 1900000000, userId: 55 }));
  it('rechaza lo que no es un enlace de descarga', () => {
    for (const bad of ['https://tcg/mods/8/files/20?key=a&expires=1', 'nxm://tcg/mods/8?key=a&expires=1', 'nxm://tcg/mods/8/files/20?expires=1',
      'nxm://tcg/mods/8/files/20?key=a', 'nxm://../mods/8/files/20?key=a&expires=1', 'nxm://tcg/mods/8/files/20?key=a%20b&expires=1', 'no es url'])
      expect(parseNxm(bad)).toBeNull();
  });
  it('sabe si caducó', () => {
    const l = parseNxm(ok)!;
    expect(nxmExpired(l, 1900000000 * 1000 - 1)).toBe(false); expect(nxmExpired(l, 1900000000 * 1000)).toBe(true);
  });
  it('la página del mod abre «Download with Manager»', () =>
    expect(nexusManagerUrl('7daystodie', 3, 9)).toBe('https://www.nexusmods.com/7daystodie/mods/3?tab=files&file_id=9&nmm=1'));
});

describe('Fuente correcta por juego', () => {
  const allowed = new Set([432, 78022, 83374, 431, 87986]);   // como la llave de Yahir (sin 7 Days, Rust ni TCG)
  const src = (id: string, a: Set<number> | null = allowed) => pickSources(gameById(id)!, a);
  it('7 Days to Die, Rust y TCG nunca ofrecen CurseForge', () => {
    expect(src('7dtd')).toEqual(['nexus']); expect(src('rust')).toEqual(['nexus']); expect(src('tcg')).toEqual(['nexus', 'thunderstore']);
  });
  it('ARK, Terraria y Hogwarts: CurseForge (si la llave lo permite) y Nexus', () => {
    expect(src('ark')).toEqual(['curseforge', 'nexus']); expect(src('terraria')).toEqual(['curseforge', 'nexus']); expect(src('hogwarts')).toEqual(['curseforge', 'nexus']);
  });
  it('si la llave no tiene el juego, CurseForge desaparece', () => expect(src('ark', new Set([432]))).toEqual(['nexus']));
  it('sin saber qué permite la llave: CurseForge solo si no hay otra fuente', () => {
    expect(src('ark', null)).toEqual(['nexus']); expect(src('bedrock', null)).toEqual(['curseforge']);
  });
  it('Minecraft sigue con Modrinth y CurseForge; Bedrock es CurseForge 78022', () => {
    expect(pickSources(MINECRAFT, allowed)).toEqual(['modrinth', 'curseforge']); expect(src('bedrock')).toEqual(['curseforge']); expect(BEDROCK.cfId).toBe(78022);
  });
  it('los ids del catálogo son únicos y válidos para el pack', () => {
    const ids = ALL_GAMES.map(g => g.id); expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,30}$/);
  });
  it('reconoce un juego por AppID o por nombre', () => {
    expect(matchGame('cualquiera', 3070070)?.id).toBe('tcg'); expect(matchGame('HOGWARTS LEGACY')?.id).toBe('hogwarts'); expect(matchGame('Juego X')).toBeUndefined();
  });
});

describe('Nexus (fetch falso)', () => {
  type Call = { url: string; init: any };
  const fake = (routes: Record<string, { status?: number; body: unknown }>, calls: Call[] = []) => (async (url: string, init: any) => {
    calls.push({ url, init }); const k = Object.keys(routes).find(r => url.includes(r)); const r = k ? routes[k] : { status: 404, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'x-rl-daily-remaining': '19990' } });
  }) as unknown as typeof fetch;
  it('manda las cabeceras de la app y detecta Premium', async () => {
    const calls: Call[] = [];
    const n = new Nexus('LLAVE-FALSA', '1.2.3', fake({ '/users/validate.json': { body: { name: 'yo', is_premium: true } } }, calls));
    expect(await n.validate()).toEqual({ name: 'yo', premium: true });
    expect(calls[0].init.headers).toMatchObject({ apikey: 'LLAVE-FALSA', 'Application-Name': 'LauncherBuilder', 'Application-Version': '1.2.3' });
    expect(n.remaining).toBe(19990);
  });
  it('Premium también con «is_premium?» o membership_roles (Nexus manda varias formas)', async () => {
    const v = (body: unknown) => new Nexus('K', '1', fake({ '/users/validate.json': { body } })).validate().then(u => u.premium);
    expect(await v({ name: 'a', 'is_premium?': true, is_premium: false })).toBe(true);
    expect(await v({ name: 'a', membership_roles: ['member', 'premium'] })).toBe(true);
    expect(await v({ name: 'a', 'is_premium?': false, is_premium: false, is_supporter: true })).toBe(false);
  });
  it('la descripción de la búsqueda llega sin HTML', async () => {
    const n = new Nexus('K', '1', fake({ 'v2/graphql': { body: { data: { mods: { nodes: [{ modId: 1, name: 'x', summary: 'Uno<br />dos &amp; tres', author: 'a', downloads: 1 }] } } } } }));
    expect((await n.search('terraria', ''))[0].description).toBe('Uno dos & tres');
  });
  it('cuenta gratis: sin Premium', async () => {
    const n = new Nexus('K', '1', fake({ '/users/validate.json': { body: { name: 'yo', is_premium: false } } }));
    expect((await n.validate()).premium).toBe(false);
  });
  it('Premium baja directo; gratis manda key y expires del nxm', async () => {
    const calls: Call[] = [];
    const n = new Nexus('K', '1', fake({ 'download_link.json': { body: [{ short_name: 'CDN', URI: 'https://cf-files.nexusmods.com/a.zip' }] } }, calls));
    expect(await n.downloadLink('7daystodie', 3, 9)).toBe('https://cf-files.nexusmods.com/a.zip');
    expect(calls[0].url).toBe('https://api.nexusmods.com/v1/games/7daystodie/mods/3/files/9/download_link.json');
    await n.downloadLink('7daystodie', 3, 9, { key: 'abc', expires: 99 });
    expect(calls[1].url).toBe('https://api.nexusmods.com/v1/games/7daystodie/mods/3/files/9/download_link.json?key=abc&expires=99');
  });
  it('sin Premium y sin nxm, Nexus responde 403 y se avisa', async () => {
    const n = new Nexus('K', '1', fake({ 'download_link.json': { status: 403, body: { code: 403 } } }));
    await expect(n.downloadLink('tcgcardshopsimulator', 8, 20)).rejects.toThrow('nexus.forbidden');
  });
  it('busca por GraphQL sin contenido para adultos y guarda en caché', async () => {
    const calls: Call[] = [];
    const n = new Nexus('K', '1', fake({ 'v2/graphql': { body: { data: { mods: { nodes: [{ modId: 168, name: 'Zombie Loot', summary: 's', author: 'a', downloads: 5, thumbnailUrl: null }] } } } } }, calls));
    const r = await n.search('7daystodie', 'zombie', 1, 'downloads');
    expect(r[0]).toMatchObject({ source: 'nexus', projectId: '168', pageUrl: 'https://www.nexusmods.com/7daystodie/mods/168' });
    const body = JSON.parse(calls[0].init.body);
    expect(body.variables).toMatchObject({ o: 20, c: 20, f: { adultContent: [{ value: false, op: 'EQUALS' }], name: [{ value: 'zombie', op: 'WILDCARD' }] } });
    await n.search('7daystodie', 'zombie', 1, 'downloads'); expect(calls).toHaveLength(1);
  });
  it('archivos: sin los viejos, el principal primero', async () => {
    const n = new Nexus('K', '1', fake({ 'files.json': { body: { files: [
      { file_id: 1, name: 'viejo', category_name: 'OLD_VERSION', uploaded_timestamp: 3 },
      { file_id: 2, name: 'extra', category_name: 'OPTIONAL', uploaded_timestamp: 9 },
      { file_id: 3, name: 'main', category_name: 'MAIN', is_primary: true, uploaded_timestamp: 1 }] } } }));
    expect((await n.files('7daystodie', 5)).map(f => f.fileId)).toEqual([3, 2]);
  });
  it('sin llave no llama a la API v1', async () => {
    await expect(new Nexus('', '1', fake({})).validate()).rejects.toThrow('nexus.needKey');
  });
});

describe('Archivos: texto limpio, plataforma y partes de Bedrock', () => {
  it('quita etiquetas y entidades', () => {
    expect(cleanText('<p>Hola<br/>mundo</p> &lt;3 &#39;x&#39; &#x41;')).toBe("Hola mundo <3 'x' A");
    expect(cleanText('')).toBe('');
  });
  it('reconoce la plataforma de los archivos de ARK', () => {
    expect(filePlatform('cybers-structures-qol-crossplay-windowsserver-513.zip')).toBe('server');
    expect(filePlatform('cybers-structures-qol-crossplay-ps5-513.zip')).toBe('ps5');
    expect(filePlatform('cybers-structures-qol-crossplay-xboxxs-513.zip')).toBe('xbox');
    expect(filePlatform('cybers-structures-qol-crossplay-windows-513.zip')).toBe('pc');
    expect(filePlatform('MiMod-1.2.zip')).toBeNull();
  });
  it('sabe si un .mcpack es la parte RP o BP', () => {
    expect(bedrockPart('Pet Furniture WE 3.3.3 RP.mcpack')).toBe('rp');
    expect(bedrockPart('Pet Furniture WE 3.3.3 BP.mcpack')).toBe('bp');
    expect(bedrockPart('cool_addon_behavior_pack.mcpack')).toBe('bp');
    expect(bedrockPart('cool-addon-resource-pack.mcpack')).toBe('rp');
    expect(bedrockPart('cool addon.mcaddon')).toBeNull();
    expect(bedrockPart('grape.mcpack')).toBeNull();
  });
});

describe('Steam Workshop (llave opcional, fetch falso)', () => {
  it('lista mods de tModLoader sin BBCode y con la página pública', async () => {
    const calls: string[] = [];
    const f = (async (url: string) => { calls.push(url); return new Response(JSON.stringify({ response: { publishedfiledetails: [
      { publishedfileid: '2824688072', title: 'Calamity', short_description: '[b]Gran[/b] mod &amp; más', preview_url: 'https://steamuserimages-a.akamaihd.net/x.jpg', lifetime_subscriptions: 900 },
      { publishedfileid: '1', title: 'Baneado', banned: true }] } }), { status: 200 }); }) as unknown as typeof fetch;
    const r = await new SteamWorkshop('LLAVE', f).search(1281930, 'calamity', 1, 'downloads');
    expect(r).toEqual([{ source: 'workshop', projectId: '2824688072', title: 'Calamity', author: '', description: 'Gran mod & más',
      iconUrl: 'https://steamuserimages-a.akamaihd.net/x.jpg', downloads: 900, pageUrl: 'https://steamcommunity.com/sharedfiles/filedetails/?id=2824688072' }]);
    expect(calls[0]).toContain('appid=1281930'); expect(calls[0]).toContain('page=2'); expect(calls[0]).toContain('search_text=calamity');
  });
  it('llave rechazada o sin llave', async () => {
    const f403 = (async () => new Response('Forbidden', { status: 403 })) as unknown as typeof fetch;
    await expect(new SteamWorkshop('MALA', f403).test()).rejects.toThrow('juegos.steam.badKey');
    await expect(new SteamWorkshop('', f403).search(1281930, '')).rejects.toThrow('juegos.steam.needKey');
  });
  it('Terraria ofrece el Workshop solo si hay llave de Steam', () => {
    expect(pickSources(gameById('terraria')!, new Set([431]))).toEqual(['curseforge', 'nexus']);
    expect(pickSources(gameById('terraria')!, new Set([431]), true)).toEqual(['curseforge', 'nexus', 'workshop']);
  });
});

describe('Thunderstore', () => {
  const pkg = (owner: string, name: string, dl: number, extra: Partial<TsPackage> = {}): TsPackage => ({ name, full_name: `${owner}-${name}`, owner,
    package_url: `https://thunderstore.io/c/x/p/${owner}/${name}/`, date_updated: '2026-01-01', date_created: '2025-01-01', rating_score: 1,
    is_deprecated: false, has_nsfw_content: false, versions: [{ version_number: '1.0.0', download_url: 'https://thunderstore.io/package/download/a/b/1.0.0/',
      downloads: dl, date_created: '2025-01-01', file_size: 1, description: `${name} desc`, icon: '' }], ...extra });
  const list = [pkg('BepInEx', 'BepInExPack', 900), pkg('ana', 'MoreCards', 50), pkg('old', 'Viejo', 5000, { is_deprecated: true }), pkg('x', 'Nsfw', 9999, { has_nsfw_content: true })];
  it('quita obsoletos y NSFW, ordena por descargas', () => expect(searchPackages(list, '').map(h => h.projectId)).toEqual(['BepInEx/BepInExPack', 'ana/MoreCards']));
  it('busca por texto', () => expect(searchPackages(list, 'cards').map(h => h.title)).toEqual(['MoreCards']));
  it('los programas para manejar mods (r2modman, Gale) no salen como mods', () =>
    expect(searchPackages([...list, pkg('ebkr', 'r2modman', 99999), pkg('Kesomannen', 'GaleModManager', 88888)], '').map(h => h.projectId)).toEqual(['BepInEx/BepInExPack', 'ana/MoreCards']));
});

describe('Elegir otra carpeta del juego (servidor dedicado)', () => {
  it('reconoce cliente y servidor de 7 Days; rechaza carpetas que no son de un juego', () => {
    const cli = tmp('lp-7d-'); fs.writeFileSync(path.join(cli, '7DaysToDie.exe'), '');
    const srv = tmp('lp-7ds-'); fs.writeFileSync(path.join(srv, '7DaysToDieServer.exe'), ''); fs.writeFileSync(path.join(srv, '7DaysToDie.exe'), '');
    const other = tmp('lp-x-'); fs.mkdirSync(path.join(other, 'Juego_Data'));
    const empty = tmp('lp-e-');
    expect(checkGameDir('7dtd', cli)).toEqual({ ok: true, kind: 'client' });
    expect(checkGameDir('7dtd', srv)).toEqual({ ok: true, kind: 'server' });
    expect(checkGameDir('tcg', other)).toEqual({ ok: true, kind: 'unknown' });
    expect(checkGameDir('7dtd', empty)).toEqual({ ok: false, reason: 'notGame' });
    expect(checkGameDir('7dtd', path.join(empty, 'no-existe'))).toEqual({ ok: false, reason: 'missing' });
    expect(checkGameDir('7dtd', path.parse(empty).root)).toEqual({ ok: false, reason: 'system' });
  });
  it('lo bajado en Explorar pasa al proyecto nuevo (se mueve, no queda dos veces)', () => {
    const root = tmp('lp-ad-'); const m = new GameMods(root);
    const src = path.join(root, 'a.mcpack'); fs.writeFileSync(src, 'x');
    m.add('explore-bedrock', { key: 'curseforge:1:2', source: 'curseforge', projectId: '1', fileId: '2', title: 'Pet' }, src, 'a.mcpack');
    expect(m.adopt('explore-bedrock', 'mi-pack', 'bedrock')).toBe(1);
    expect(m.state('mi-pack').items.map(i => i.key)).toEqual(['curseforge:1:2']);
    expect(fs.existsSync(path.join(m.filesDir('mi-pack'), 'a.mcpack'))).toBe(true);
    expect(fs.existsSync(m.dir('explore-bedrock'))).toBe(false);
    expect(m.adopt('explore-bedrock', 'mi-pack', 'bedrock')).toBe(0);
  });
  it('cambiar de carpeta quita lo que se había puesto en la anterior', () => {
    const root = tmp('lp-gm-'); const a = tmp('lp-ga-'); const m = new GameMods(root);
    const src = path.join(root, 'x.dll'); fs.writeFileSync(src, 'x');
    m.add('p1', { key: 'file:x.dll', source: 'file', projectId: 'x.dll', fileId: '0', title: 'x' }, src, 'x.dll');
    m.install('p1', gameById('valheim')!, a); expect(fs.existsSync(path.join(a, 'x.dll'))).toBe(true);
    m.setGameDir('p1', 'D:\\Servidor'); expect(m.gameDir('p1')).toBe('D:\\Servidor');
    expect(fs.existsSync(path.join(a, 'x.dll'))).toBe(false); expect(m.state('p1').installed).toEqual([]);
    m.setGameDir('p1', null); expect(m.gameDir('p1')).toBeNull();
  });
});

describe('Poner y quitar mods en la carpeta del juego', () => {
  const g7 = gameById('7dtd')!; const tcg = gameById('tcg')!;
  it('carpeta destino por juego', () => {
    expect(installDir(g7, 'C:\\G', 'C:\\Docs')).toBe(path.join('C:\\G', 'Mods'));
    expect(installDir(gameById('terraria')!, null, 'C:\\Docs')).toBe(path.join('C:\\Docs', 'My Games', 'Terraria', 'tModLoader', 'Mods'));
    expect(installDir(gameById('rust')!, 'C:\\G', 'C:\\Docs')).toBeNull();   // anticheat
    expect(installDir(gameById('ark')!, 'C:\\G', 'C:\\Docs')).toBeNull();    // se instalan desde el juego
    expect(installDir(g7, null, 'C:\\Docs')).toBeNull();                      // juego no encontrado
  });
  it('entradas de zip peligrosas se ignoran', () => {
    expect(cleanEntry('../x.dll')).toBeNull(); expect(cleanEntry('C:/x')).toBeNull(); expect(cleanEntry('a\\b.xml')).toBe('a/b.xml');
    expect(safeFileName('..\\..\\evil:name.zip')).toBe('evil_name.zip');
  });
  it('un zip con una sola carpeta se extrae tal cual; si no, va en una carpeta con el nombre del mod', () => {
    expect(zipPrefix(['MiMod/', 'MiMod/ModInfo.xml', 'MiMod/Config/x.xml'], 'Mi Mod', true)).toBe('');
    expect(zipPrefix(['ModInfo.xml', 'Config/x.xml'], 'Mi Mod', true)).toBe('Mi Mod');
    expect(zipPrefix(['a.pak'], 'x', false)).toBe('');
  });
  it('instala, no pisa lo ajeno y al quitar deja la carpeta como estaba', () => {
    const root = tmp('lp-gm-'); const game = tmp('lp-game-'); const mods = new GameMods(root);
    fs.mkdirSync(path.join(game, 'BepInEx', 'plugins', 'DelUsuario'), { recursive: true });
    const z = new AdmZip(); z.addFile('manifest.json', Buffer.from('{}')); z.addFile('plugins/A.dll', Buffer.from('dll')); const zp = path.join(root, 'a.zip'); z.writeZip(zp);
    mods.add('mi-tcg', { key: 'thunderstore:ana/MoreCards:1.0.0', source: 'thunderstore', projectId: 'ana/MoreCards', fileId: '1.0.0', title: 'MoreCards' }, zp, 'ana-MoreCards-1.0.0.zip');
    const target = path.join(game, 'BepInEx', 'plugins');
    expect(mods.install('mi-tcg', tcg, target)).toMatchObject({ installed: 1, skipped: [] });
    expect(fs.existsSync(path.join(target, 'MoreCards', 'plugins', 'A.dll'))).toBe(true);
    expect(mods.install('mi-tcg', tcg, target).installed).toBe(0);   // ya estaba
    mods.uninstall('mi-tcg');
    expect(fs.readdirSync(target)).toEqual(['DelUsuario']);
  });
  it('un archivo suelto que ya existe y no es nuestro no se toca', () => {
    const root = tmp('lp-gm-'); const docs = tmp('lp-docs-'); const mods = new GameMods(root); const ter = gameById('terraria')!;
    const target = installDir(ter, null, docs)!; fs.mkdirSync(target, { recursive: true }); fs.writeFileSync(path.join(target, 'Calamity.tmod'), 'suyo');
    const f = path.join(root, 'c.tmod'); fs.writeFileSync(f, 'nuevo');
    mods.add('ter', { key: 'nexus:1:2', source: 'nexus', projectId: '1', fileId: '2', title: 'Calamity' }, f, 'Calamity.tmod');
    expect(mods.install('ter', ter, target)).toMatchObject({ installed: 0, skipped: ['Calamity.tmod'] });
    expect(fs.readFileSync(path.join(target, 'Calamity.tmod'), 'utf8')).toBe('suyo');
  });
  it('quitar un mod de la lista lo quita también del juego', () => {
    const root = tmp('lp-gm-'); const game = tmp('lp-game-'); const mods = new GameMods(root);
    const f = path.join(root, 'm.pak'); fs.writeFileSync(f, 'pak');
    mods.add('hl', { key: 'curseforge:1:2', source: 'curseforge', projectId: '1', fileId: '2', title: 'Pak' }, f, 'm.pak');
    const target = path.join(game, 'Phoenix', 'Content', 'Paks', '~mods');
    mods.install('hl', gameById('hogwarts')!, target); expect(fs.existsSync(path.join(target, 'm.pak'))).toBe(true);
    expect(mods.remove('hl', 'curseforge:1:2').items).toEqual([]); expect(fs.existsSync(path.join(target, 'm.pak'))).toBe(false);
  });
  it('rechaza ids de proyecto raros', () => expect(() => new GameMods(tmp('lp-gm-')).dir('../x')).toThrow());
});

describe('Textos de juegos y Nexus en los 8 idiomas', () => {
  const dir = path.join(__dirname, '../src/renderer/locales');
  const flat = (o: any, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]);
  const load = (l: string) => JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), 'utf8'));
  const es = load('es'); const want = [...flat(es.juegos, 'juegos.'), ...flat(es.nexus, 'nexus.')].sort();
  it.each(['en', 'de', 'fr', 'it', 'pt-BR', 'ru', 'zh-CN'])('%s tiene las mismas llaves', l => {
    const j = load(l); expect([...flat(j.juegos, 'juegos.'), ...flat(j.nexus, 'nexus.')].sort()).toEqual(want);
  });
  it('las llaves juegos./nexus. que usa el código existen', () => {
    const src = ['src/renderer/components/GameMods.tsx', 'src/renderer/components/GamePicker.tsx', 'src/renderer/screens/Explore.tsx', 'src/renderer/screens/Settings.tsx',
      'src/main/gamesIpc.ts', 'src/main/nexus.ts', 'src/main/steamWorkshop.ts', 'src/renderer/steps/GameBrand.tsx', 'src/renderer/screens/Home.tsx',
      'src/renderer/screens/Instances.tsx', 'src/renderer/screens/Extras.tsx', 'src/renderer/screens/Wizard.tsx'].map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
    const used = [...src.matchAll(/'((?:juegos|nexus)\.[a-zA-Z.]+)'/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThan(30);
    for (const k of used) expect(want, k).toContain(k);
    for (const g of ['ark', 'rust', 'terraria', 'bedrock']) expect(want).toContain(`juegos.note.${g}`);
    // Llaves armadas con plantilla (`juegos.dir.${…}`, `juegos.plat.${…}`…): todas sus variantes existen.
    for (const r of ['missing', 'system', 'notGame']) expect(want).toContain(`juegos.dir.${r}`);
    for (const p of ['all', 'pc', 'server', 'ps5', 'xbox']) expect(want).toContain(`juegos.plat.${p}`);
    for (const s of ['brand', 'mods', 'bedrock']) expect(want).toContain(`juegos.stepHelp.${s}`);
    for (const w of ['logo', 'background', 'logoHelp', 'backgroundHelp']) expect(want).toContain(`juegos.brand.${w}`);
  });
});
