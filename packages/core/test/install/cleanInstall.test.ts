// 0.2.28: reinstalación limpia marcada por el creador en una versión.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import fsReal from 'node:fs';
import { cleanReinstall, needsCleanInstall, cleanBackupDir } from '../../src/install/cleanInstall';
import { installPack } from '../../src/install/installPack';
import { parsePack } from '../../src/pack/schema';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lp-clean-'));
const put = (f: string, s = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };

/** Carpeta del juego como la deja una versión vieja: mundos, capturas, mods y configs viejos, options.txt y la caché. */
function oldGame(root: string) {
  const g = path.join(root, 'game');
  put(path.join(g, 'saves', 'Mundo', 'level.dat'), 'mundo');
  put(path.join(g, 'screenshots', 'a.png'), 'foto');
  put(path.join(g, 'schematics', 'casa.litematic'), 'casa');
  put(path.join(g, 'servers.dat'), 'srv');
  put(path.join(g, 'XaeroWorldMap', 'm.zip'), 'mapa');
  put(path.join(g, 'journeymap', 'data', 'j.dat'), 'jm');
  put(path.join(g, 'mods', 'viejo.jar'), 'mod');
  put(path.join(g, 'config', 'roto.toml'), 'cfg');
  put(path.join(g, 'options.txt'), 'version:3465\nkey_key.jump:key.keyboard.z\n');
  put(path.join(g, 'versions', '1.20.1', '1.20.1.json'), '{}');
  put(path.join(g, 'assets', 'indexes', '5.json'), '{}');
  put(path.join(g, '.lp-installed.json'), JSON.stringify({ packVersion: '1.7', files: [] }));
  return g;
}

describe('needsCleanInstall', () => {
  it('solo con la casilla y si el jugador venía de otra versión', () => {
    expect(needsCleanInstall({ cleanInstall: true, packVersion: '1.8' }, '1.7')).toBe(true);
    expect(needsCleanInstall({ cleanInstall: true, packVersion: '1.8' }, '1.8')).toBe(false);   // ya hecha
    expect(needsCleanInstall({ cleanInstall: true, packVersion: '1.8' }, null)).toBe(false);    // instalación nueva
    expect(needsCleanInstall({ packVersion: '1.8' }, '1.7')).toBe(false);                       // sin casilla
    expect(needsCleanInstall({ cleanInstall: false, packVersion: '1.8' }, '1.7')).toBe(false);
  });
  it('el pack sin el campo sigue siendo válido (packs viejos)', () => {
    const p = parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 } });
    expect(p.cleanInstall).toBeUndefined();
  });
});

describe('cleanReinstall', () => {
  it('mueve todo a game.antes-<versión> y devuelve solo lo del jugador (más la caché del juego)', () => {
    const root = tmp(); const g = oldGame(root);
    const r = cleanReinstall(g, '1.8');
    expect(r.backup).toBe(path.join(root, 'game.antes-1.8'));
    expect(r.kept).toEqual(['saves', 'screenshots', 'schematics', 'servers.dat', 'XaeroWorldMap', 'journeymap']);
    expect(fs.readFileSync(path.join(g, 'servers.dat'), 'utf8')).toBe('srv');
    expect(fs.existsSync(path.join(g, 'XaeroWorldMap', 'm.zip'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'journeymap', 'data', 'j.dat'))).toBe(true);
    expect(fs.readFileSync(path.join(g, 'saves', 'Mundo', 'level.dat'), 'utf8')).toBe('mundo');
    expect(fs.existsSync(path.join(g, 'screenshots', 'a.png'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'schematics', 'casa.litematic'))).toBe(true);
    for (const gone of ['mods', 'config', 'options.txt', '.lp-installed.json']) expect(fs.existsSync(path.join(g, gone))).toBe(false);
    expect(fs.existsSync(path.join(g, 'versions', '1.20.1', '1.20.1.json'))).toBe(true);   // no se baja Minecraft otra vez
    // El respaldo conserva lo viejo (los mundos se movieron, no se copian).
    expect(fs.existsSync(path.join(r.backup, 'mods', 'viejo.jar'))).toBe(true);
    expect(fs.existsSync(path.join(r.backup, 'options.txt'))).toBe(true);
    expect(fs.readdirSync(root).sort()).toEqual(['game', 'game.antes-1.8']);
  });
  it('si un paso falla a la mitad, se deshace todo: mundos en su sitio y el respaldo viejo sigue', () => {
    const root = tmp(); const g = oldGame(root);
    put(path.join(root, 'game.antes-1.7', 'saves', 'Viejo', 'level.dat'), 'viejo');
    // Falla al mover «versions» (después de mover saves, screenshots…), como un EBUSY del antivirus.
    const flaky = (a: string, b: string) => { if (path.basename(a) === 'versions') throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); fsReal.renameSync(a, b); };
    expect(() => cleanReinstall(g, '1.8', flaky)).toThrow(/EBUSY/);
    expect(fs.readdirSync(root).sort()).toEqual(['game', 'game.antes-1.7']);
    expect(fs.readFileSync(path.join(g, 'saves', 'Mundo', 'level.dat'), 'utf8')).toBe('mundo');
    expect(fs.existsSync(path.join(g, 'mods', 'viejo.jar'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'versions', '1.20.1', '1.20.1.json'))).toBe(true);
    expect(fs.existsSync(path.join(g, '.lp-installed.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'game.antes-1.7', 'saves', 'Viejo', 'level.dat'))).toBe(true);
  });
  it('si la carpeta está en uso (EPERM) no se toca nada, tampoco el respaldo viejo', () => {
    const root = tmp(); const g = oldGame(root); put(path.join(root, 'game.antes-1.7', 'x.txt'));
    expect(() => cleanReinstall(g, '1.8', () => { throw new Error('EPERM'); })).toThrow(/EPERM/);
    expect(fs.readdirSync(root).sort()).toEqual(['game', 'game.antes-1.7']);
    expect(fs.existsSync(path.join(g, 'saves', 'Mundo', 'level.dat'))).toBe(true);
  });
  it('deja solo el último respaldo', () => {
    const root = tmp(); const g = oldGame(root);
    put(path.join(root, 'game.antes-1.5', 'x.txt'));
    cleanReinstall(g, '1.8'); put(path.join(g, 'mods', 'b.jar'));
    cleanReinstall(g, '1.9');
    expect(fs.readdirSync(root).sort()).toEqual(['game', 'game.antes-1.9']);
    expect(fs.existsSync(path.join(root, 'game.antes-1.9', 'mods', 'b.jar'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'saves', 'Mundo', 'level.dat'))).toBe(true);
  });
  it('nombre del respaldo sin caracteres raros', () => {
    expect(path.basename(cleanBackupDir('/x/game', '1.8 beta/2'))).toBe('game.antes-1.8_beta_2');
  });
});

describe('installPack con y sin la casilla', () => {
  // Minecraft que no existe: installPack se detiene al buscar la versión, después del paso de limpieza.
  const pack = (cleanInstall?: boolean) => parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.8', minecraft: '0.0.0-no-existe',
    loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 }, ...(cleanInstall ? { cleanInstall } : {}) });
  const run = async (p: ReturnType<typeof pack>, root: string) => {
    const realFetch = globalThis.fetch; globalThis.fetch = (() => { throw new Error('sin red'); }) as any;
    try { await installPack(p, { gameDir: path.join(root, 'game'), payloadDir: path.join(root, '.payload'), javaDir: path.join(root, 'java') }, () => {}); }
    catch { /* esperado */ } finally { globalThis.fetch = realFetch; }
  };
  it('con la casilla: respaldo .antes- y mundos de vuelta', async () => {
    const root = tmp(); const g = oldGame(root);
    await run(pack(true), root);
    expect(fs.existsSync(path.join(root, 'game.antes-1.8', 'mods', 'viejo.jar'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'saves', 'Mundo', 'level.dat'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'mods', 'viejo.jar'))).toBe(false);
  });
  it('sin la casilla: actualización normal, no se mueve nada', async () => {
    const root = tmp(); const g = oldGame(root);
    await run(pack(), root);
    expect(fs.readdirSync(root)).toEqual(['game']);
    expect(fs.existsSync(path.join(g, 'mods', 'viejo.jar'))).toBe(true);
    expect(fs.existsSync(path.join(g, 'options.txt'))).toBe(true);
  });
});
