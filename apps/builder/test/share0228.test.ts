// «Crear .exe para compartir» (R.E.P.O.): plan de rutas, armado del .exe y prueba real con el instalador (share-template.exe).
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import AdmZip from 'adm-zip';
import { allowedSharePath, bepinexTarget, cleanRel, isLoaderPack, modsTarget, parseTsDep, pkgFolder, shareId } from '../src/shared/sharePlan';
import { buildShareExe, collectConfigs, planShare, type ShareMeta } from '../src/main/shareExe';
import { gameById } from '../src/shared/games';

const TEMPLATE = path.resolve(__dirname, '../../share-stub/dist/share-template.exe');
const win = process.platform === 'win32';

describe('plan de rutas BepInEx', () => {
  it('el cargador va a la raíz; solo sus archivos permitidos', () => {
    expect(bepinexTarget('BepInExPack/winhttp.dll', 'x', true)).toBe('winhttp.dll');
    expect(bepinexTarget('BepInExPack/BepInEx/core/BepInEx.dll', 'x', true)).toBe('BepInEx/core/BepInEx.dll');
    expect(bepinexTarget('BepInExPack/changelog.txt', 'x', true)).toBeNull();
    expect(bepinexTarget('icon.png', 'x', true)).toBeNull();
    expect(isLoaderPack('BepInEx/BepInExPack')).toBe(true);
    expect(isLoaderPack('Zehs/REPOLib')).toBe(false);
  });
  it('mods: plugins/, config/, dll sueltos y metadatos', () => {
    expect(bepinexTarget('plugins/REPOLib.dll', 'Zehs-REPOLib', false)).toBe('BepInEx/plugins/Zehs-REPOLib/REPOLib.dll');
    expect(bepinexTarget('BepInEx/plugins/A/b.dll', 'P', false)).toBe('BepInEx/plugins/P/A/b.dll');
    expect(bepinexTarget('MoreUpgrades.dll', 'B-MU', false)).toBe('BepInEx/plugins/B-MU/MoreUpgrades.dll');
    expect(bepinexTarget('config/x.cfg', 'P', false)).toBe('BepInEx/config/x.cfg');
    expect(bepinexTarget('patchers/p.dll', 'P', false)).toBe('BepInEx/patchers/P/p.dll');
    expect(bepinexTarget('manifest.json', 'P', false)).toBeNull();
    expect(bepinexTarget('README.md', 'P', false)).toBeNull();
  });
  it('rutas peligrosas no pasan', () => {
    for (const bad of ['../x.dll', 'plugins/../../x.dll', 'C:/Windows/x.dll', '/abs.dll', 'plugins/CON.dll', 'plugins/a:b.dll', 'plugins/x. '])
      expect(bepinexTarget(bad, 'P', false)).toBeNull();
    expect(cleanRel('a/./b')).toBe('a/b');
    expect(allowedSharePath('bepinex', 'evil.dll')).toBe(false);
    expect(allowedSharePath('bepinex', 'REPO_Data/Managed/x.dll')).toBe(false);
    expect(allowedSharePath('bepinex', 'winhttp.dll')).toBe(true);
    expect(allowedSharePath('mods', 'Mods/A/ModInfo.xml')).toBe(true);
    expect(allowedSharePath('mods', 'Data/x.xml')).toBe(false);
  });
  it('7 Days: Mods/<mod>/ o la carpeta que ya trae el zip', () => {
    expect(modsTarget('MyMod/ModInfo.xml', 'x', true)).toBe('Mods/MyMod/ModInfo.xml');
    expect(modsTarget('ModInfo.xml', 'Pkg', false)).toBe('Mods/Pkg/ModInfo.xml');
  });
  it('dependencias, ids y catálogo', () => {
    expect(parseTsDep('BepInEx-BepInExPack-5.4.2305')).toEqual({ id: 'BepInEx/BepInExPack', version: '5.4.2305' });
    expect(parseTsDep('Zehs-REPOLib-3.0.0')).toEqual({ id: 'Zehs/REPOLib', version: '3.0.0' });
    expect(parseTsDep('nada')).toBeNull();
    expect(pkgFolder('Zehs/REPOLib')).toBe('Zehs-REPOLib');
    expect(shareId('Mis_Mods REPO')).toBe('mis-mods-repo');
    const g = gameById('repo')!;
    expect(g.appid).toBe(3241660); expect(g.thunderstore).toBe('repo'); expect(g.share).toEqual({ layout: 'bepinex', exes: ['REPO.exe'] });
  });
});

// ───── Archivos de prueba: zips con la misma forma que los de Thunderstore ─────
function fixtures(root: string) {
  const mk = (name: string, files: Record<string, string>) => { const z = new AdmZip(); for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v)); const f = path.join(root, name); z.writeZip(f); return f; };
  const bep = mk('BepInEx-BepInExPack-5.4.2305.zip', { 'BepInExPack/winhttp.dll': 'WINHTTP', 'BepInExPack/doorstop_config.ini': 'ini', 'BepInExPack/.doorstop_version': '4.3',
    'BepInExPack/BepInEx/core/BepInEx.dll': 'CORE', 'BepInExPack/BepInEx/config/BepInEx.cfg': 'pack-default', 'BepInExPack/changelog.txt': 'x', 'icon.png': 'png', 'manifest.json': '{}' });
  const lib = mk('Zehs-REPOLib-4.5.2.zip', { 'plugins/REPOLib.dll': 'REPOLIB', 'manifest.json': '{}', 'README.md': 'r', 'icon.png': 'p' });
  const mu = mk('BULLETBOT-MoreUpgrades-1.7.3.zip', { 'MoreUpgrades.dll': 'MU-v1', 'manifest.json': '{}' });
  const myGame = path.join(root, 'mi-juego'); fs.mkdirSync(path.join(myGame, 'BepInEx', 'config', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(myGame, 'BepInEx', 'config', 'BepInEx.cfg'), 'MIS-AJUSTES');
  fs.writeFileSync(path.join(myGame, 'BepInEx', 'config', 'sub', 'MoreUpgrades.cfg'), 'upgrades=99');
  fs.writeFileSync(path.join(myGame, 'BepInEx', 'config', 'virus.exe'), 'MZ');
  return { bep, lib, mu, myGame };
}
/** Steam de mentira: SteamPath con libraryfolders.vdf que apunta a otra biblioteca donde está R.E.P.O. */
function fakeSteam(root: string) {
  const steam = path.join(root, 'Steam'); const lib = path.join(root, 'Biblioteca 2');
  fs.mkdirSync(path.join(steam, 'steamapps'), { recursive: true });
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "0"\n {\n  "path"  "${steam.replace(/\\/g, '\\\\')}"\n }\n "1"\n {\n  "path"  "${lib.replace(/\\/g, '\\\\')}"\n }\n}\n`);
  fs.mkdirSync(path.join(lib, 'steamapps', 'common', 'REPO', 'REPO_Data'), { recursive: true });
  fs.writeFileSync(path.join(lib, 'steamapps', 'appmanifest_3241660.acf'), `"AppState"\n{\n "appid" "3241660"\n "name" "R.E.P.O."\n "installdir" "REPO"\n}\n`);
  const game = path.join(lib, 'steamapps', 'common', 'REPO');
  fs.writeFileSync(path.join(game, 'REPO.exe'), 'juego legal del amigo');
  // Lo que el amigo ya tenía: un mod propio y su BepInEx.cfg (se respalda y vuelve al quitar).
  fs.mkdirSync(path.join(game, 'BepInEx', 'plugins', 'DelAmigo'), { recursive: true });
  fs.writeFileSync(path.join(game, 'BepInEx', 'plugins', 'DelAmigo', 'suyo.dll'), 'SUYO');
  fs.mkdirSync(path.join(game, 'BepInEx', 'config'), { recursive: true });
  fs.writeFileSync(path.join(game, 'BepInEx', 'config', 'BepInEx.cfg'), 'DEL-AMIGO');
  return { steam, game };
}
const meta = (v: string): ShareMeta => ({ id: 'mis-mods-repo', name: 'Mis mods de REPO', version: v, author: 'Yahir', gameId: 'repo', gameName: 'R.E.P.O.', appid: 3241660, exes: ['REPO.exe'], layout: 'bepinex' });
const run = (exe: string, args: string[], log: string) => { fs.rmSync(log, { force: true }); const r = spawnSync(exe, ['--silent', '--log', log, ...args], { timeout: 60_000 }); return { code: r.status, err: String(r.stderr ?? '') + String(r.error ?? ''), log: fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '' }; };
const read = (f: string) => fs.readFileSync(f, 'utf8');

// Arranca .exe de verdad (y Defender puede bloquearlos y sacar ventanas «could not be started» en la pantalla).
// Solo corre si se pide: LB_SHARE_REAL=1 npx vitest run test/share0228.test.ts
describe.runIf(win && process.env.LB_SHARE_REAL === '1')('instalador real (share-template.exe)', () => {
  let root = '';
  beforeAll(() => {
    if (!fs.existsSync(TEMPLATE)) execFileSync(process.execPath, [path.resolve(__dirname, '../../share-stub/build.cjs')], { stdio: 'ignore' });
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-share-'));
  });

  it('configs: solo archivos de configuración', () => {
    const { myGame } = fixtures(fs.mkdtempSync(path.join(root, 'c-')));
    expect(collectConfigs(myGame, 'bepinex').map(c => c.rel).sort()).toEqual(['BepInEx/config/BepInEx.cfg', 'BepInEx/config/sub/MoreUpgrades.cfg']);
  });

  it('genera el .exe, encuentra el juego en Steam, instala, quita y vuelve a instalar', () => {
    const fx = fixtures(fs.mkdtempSync(path.join(root, 'f-'))); const { steam, game } = fakeSteam(fs.mkdtempSync(path.join(root, 's-')));
    const sources = [
      { title: 'REPOLib', version: '4.5.2', projectId: 'Zehs/REPOLib', file: fx.lib },
      { title: 'BepInExPack', version: '5.4.2305', projectId: 'BepInEx/BepInExPack', file: fx.bep },
      { title: 'MoreUpgrades', version: '1.7.3', projectId: 'BULLETBOT/MoreUpgrades', file: fx.mu }];
    const exe = path.join(root, 'Mis mods de REPO.exe');
    const res = buildShareExe(TEMPLATE, exe, meta('1'), sources, collectConfigs(fx.myGame, 'bepinex'));
    expect(res.configs).toBe(2); expect(res.skipped).toEqual([]);
    expect(fs.statSync(exe).size).toBeLessThan(fs.statSync(TEMPLATE).size + 64 * 1024);   // no trae ningún juego: solo plantilla + mods
    const log = path.join(root, 'log1.txt');

    let r = run(exe, ['--install', '--steam-root', steam], log);
    expect(r.log).toContain('OK'); expect(r.code).toBe(0);
    expect(r.log).toContain(`GAME ${game}`);
    expect(read(path.join(game, 'winhttp.dll'))).toBe('WINHTTP');
    expect(read(path.join(game, 'BepInEx', 'core', 'BepInEx.dll'))).toBe('CORE');
    expect(read(path.join(game, 'BepInEx', 'plugins', 'Zehs-REPOLib', 'REPOLib.dll'))).toBe('REPOLIB');
    expect(read(path.join(game, 'BepInEx', 'plugins', 'BULLETBOT-MoreUpgrades', 'MoreUpgrades.dll'))).toBe('MU-v1');
    expect(read(path.join(game, 'BepInEx', 'config', 'BepInEx.cfg'))).toBe('MIS-AJUSTES');   // tus configs ganan al del pack
    expect(read(path.join(game, 'BepInEx', 'config', 'sub', 'MoreUpgrades.cfg'))).toBe('upgrades=99');
    expect(fs.existsSync(path.join(game, 'BepInEx', 'config', 'virus.exe'))).toBe(false);
    expect(fs.existsSync(path.join(game, 'changelog.txt'))).toBe(false);
    expect(fs.existsSync(path.join(game, 'manifest.json'))).toBe(false);
    expect(read(path.join(game, 'BepInEx', 'plugins', 'DelAmigo', 'suyo.dll'))).toBe('SUYO');
    expect(read(path.join(game, 'REPO.exe'))).toBe('juego legal del amigo');   // el juego no se toca

    // Quitar: el juego queda como estaba (su BepInEx.cfg vuelve, su mod sigue, lo nuestro se va).
    r = run(exe, ['--uninstall', '--steam-root', steam], log); expect(r.code).toBe(0);
    expect(fs.existsSync(path.join(game, 'winhttp.dll'))).toBe(false);
    expect(fs.existsSync(path.join(game, 'BepInEx', 'core'))).toBe(false);
    expect(fs.existsSync(path.join(game, 'BepInEx', 'plugins', 'Zehs-REPOLib'))).toBe(false);
    expect(fs.existsSync(path.join(game, 'BepInEx', 'config', 'sub'))).toBe(false);
    expect(read(path.join(game, 'BepInEx', 'config', 'BepInEx.cfg'))).toBe('DEL-AMIGO');
    expect(read(path.join(game, 'BepInEx', 'plugins', 'DelAmigo', 'suyo.dll'))).toBe('SUYO');
    expect(fs.existsSync(path.join(game, '.lb-share'))).toBe(false);

    // Volver a instalar y luego actualizar con un .exe v2 (con --game-dir): quita lo de v1 y pone lo nuevo.
    expect(run(exe, ['--install', '--game-dir', game], log).code).toBe(0);
    const mu2 = path.join(path.dirname(fx.mu), 'mu2.zip'); const z = new AdmZip(); z.addFile('MoreUpgrades.dll', Buffer.from('MU-v2')); z.writeZip(mu2);
    const exe2 = path.join(root, 'v2.exe');
    buildShareExe(TEMPLATE, exe2, meta('2'), [sources[1], { ...sources[2], version: '1.8.0', file: mu2 }], []);
    r = run(exe2, ['--install', '--game-dir', game], log); expect(r.code).toBe(0);
    expect(read(path.join(game, 'BepInEx', 'plugins', 'BULLETBOT-MoreUpgrades', 'MoreUpgrades.dll'))).toBe('MU-v2');
    expect(fs.existsSync(path.join(game, 'BepInEx', 'plugins', 'Zehs-REPOLib'))).toBe(false);   // ya no está en v2
    expect(read(path.join(game, 'BepInEx', 'config', 'BepInEx.cfg'))).toBe('pack-default');
    expect(read(path.join(game, '.lb-share', 'mis-mods-repo', 'installed.txt'))).toContain('V\t2');
    expect(run(exe2, ['--uninstall', '--game-dir', game], log).code).toBe(0);
    expect(read(path.join(game, 'BepInEx', 'config', 'BepInEx.cfg'))).toBe('DEL-AMIGO');
  });

  it('carpeta que no es del juego y juego no encontrado: no escribe nada', () => {
    const fx = fixtures(fs.mkdtempSync(path.join(root, 'g-')));
    const exe = path.join(root, 'otro.exe'); buildShareExe(TEMPLATE, exe, meta('1'), [{ title: 'MU', version: '1', projectId: 'B/MU', file: fx.mu }], []);
    const notGame = fs.mkdtempSync(path.join(root, 'nogame-'));
    const r = run(exe, ['--install', '--game-dir', notGame], path.join(root, 'log2.txt'));
    expect(r.code).toBe(1); expect(fs.readdirSync(notGame)).toEqual([]);
    const empty = fs.mkdtempSync(path.join(root, 'nosteam-'));
    expect(run(exe, ['--install', '--steam-root', empty], path.join(root, 'log3.txt')).code).toBe(1);
  });

  it('un paquete armado a mano con rutas malas se rechaza entero (nada escrito)', () => {
    const { game } = fakeSteam(fs.mkdtempSync(path.join(root, 'm-')));
    const before = fs.readdirSync(game).sort();
    for (const bad of ['../fuera.txt', 'BepInEx/../../fuera.txt', 'evil.dll', 'REPO_Data/Managed/Assembly-CSharp.dll', 'C:/Windows/x.dll']) {
      const z = new AdmZip();
      z.addFile('files/BepInEx/plugins/ok.dll', Buffer.from('ok'));
      z.addFile(`files/${bad}`, Buffer.from('mal'));
      const sha = (s: string) => require('node:crypto').createHash('sha256').update(s).digest('hex');
      z.addFile('share.json', Buffer.from(JSON.stringify({ format: 1, ...meta('1'), mods: [], files: [{ path: 'BepInEx/plugins/ok.dll', sha256: sha('ok'), size: 2 }, { path: bad, sha256: sha('mal'), size: 3 }] })));
      const tpl = fs.readFileSync(TEMPLATE); const body = z.toBuffer(); const t = Buffer.alloc(16); t.write('LBSH', 0, 'ascii'); t.writeUInt32LE(1, 4); t.writeBigInt64LE(BigInt(tpl.length), 8);
      const exe = path.join(root, 'malo.exe'); fs.writeFileSync(exe, Buffer.concat([tpl, body, t]));
      const r = run(exe, ['--install', '--game-dir', game], path.join(root, 'log4.txt'));
      expect(r.code, bad + ' ' + r.err + r.log).toBe(1); expect(r.log).toContain('ERROR');
      expect(fs.readdirSync(game).sort(), bad).toEqual(before);
      expect(fs.existsSync(path.join(game, 'BepInEx', 'plugins', 'ok.dll'))).toBe(false);
      expect(fs.existsSync(path.join(path.dirname(game), 'fuera.txt'))).toBe(false);
    }
  });

  it('archivo dañado (sha256 distinto): deshace lo que alcanzó a poner', () => {
    const { game } = fakeSteam(fs.mkdtempSync(path.join(root, 'd-')));
    const z = new AdmZip(); const crypto = require('node:crypto');
    z.addFile('files/BepInEx/plugins/a/1.dll', Buffer.from('uno')); z.addFile('files/BepInEx/plugins/a/2.dll', Buffer.from('dos'));
    z.addFile('share.json', Buffer.from(JSON.stringify({ format: 1, ...meta('1'), mods: [], files: [
      { path: 'BepInEx/plugins/a/1.dll', sha256: crypto.createHash('sha256').update('uno').digest('hex'), size: 3 },
      { path: 'BepInEx/plugins/a/2.dll', sha256: 'f'.repeat(64), size: 3 }] })));
    const tpl = fs.readFileSync(TEMPLATE); const t = Buffer.alloc(16); t.write('LBSH', 0, 'ascii'); t.writeUInt32LE(1, 4); t.writeBigInt64LE(BigInt(tpl.length), 8);
    const exe = path.join(root, 'danado.exe'); fs.writeFileSync(exe, Buffer.concat([tpl, z.toBuffer(), t]));
    expect(run(exe, ['--install', '--game-dir', game], path.join(root, 'log5.txt')).code).toBe(1);
    expect(fs.existsSync(path.join(game, 'BepInEx', 'plugins', 'a'))).toBe(false);
    expect(fs.existsSync(path.join(game, '.lb-share'))).toBe(false);
  });

  it('planShare: orden cargador → mods → configs', () => {
    const fx = fixtures(fs.mkdtempSync(path.join(root, 'p-')));
    const { files } = planShare('bepinex', [{ title: 'x', version: '', projectId: 'BepInEx/BepInExPack', file: fx.bep }], collectConfigs(fx.myGame, 'bepinex'));
    expect(files.get('BepInEx/config/BepInEx.cfg')!().toString()).toBe('MIS-AJUSTES');
  });
});
