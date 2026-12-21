// Fallas de la ronda 2 (0.2.15): mods de un proyecto descartado que pasaban al siguiente proyecto nuevo.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { InstanceStore } from '../src/main/instances';
import { GameMods } from '../src/main/gameMods';
import { gameById } from '../src/shared/games';

let root: string; let s: InstanceStore; let m: GameMods;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-r2-')); s = new InstanceStore(root); m = new GameMods(root); });
const file = (name: string) => { const p = path.join(root, `src-${Math.random().toString(36).slice(2)}`); fs.writeFileSync(p, 'x'); return p; };
const bedrockMod = { key: 'curseforge:1:2', source: 'curseforge' as const, projectId: '1', fileId: '2', title: 'Ore Boost V2' };

describe('los mods de un proyecto descartado no pasan al siguiente', () => {
  it('el id de un proyecto que dejó mods no se vuelve a usar', async () => {
    const a = s.create('New series');
    m.add(a, bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', 'bedrock');
    // Se descarta el borrador (sin guardar) y los restos de game-mods se quedan, p. ej. de una versión anterior.
    fs.rmSync(path.join(root, 'drafts', a), { recursive: true, force: true });
    const b = s.create('New series');
    expect(b).not.toBe(a);
    expect(m.state(b).items).toEqual([]);
  });
  it('un proyecto nuevo con mods bajados no cuenta como vacío: se guarda al salir', async () => {
    const a = s.create('New series');
    expect(s.isDirty(a)).toBe(false);
    m.add(a, bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', 'bedrock');
    expect(s.isDirty(a)).toBe(true);
  });
  it('lo descartado sin guardar no deja carpeta de mods', async () => {
    const a = s.create('New series');
    await s.discard(a);
    expect(s.leftoverGameMods(a)).toBe(false);
    m.add(a, bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', 'bedrock');
    expect(s.leftoverGameMods(a)).toBe(true);
  });
});

describe('cada mod pertenece a su juego', () => {
  it('un .mcaddon no entra en un proyecto de ARK ni de 7 Days', () => {
    expect(() => m.add('mi-ark', bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', 'ark')).toThrow('juegos.wrongGameFile');
    expect(() => m.add('mi-7d', bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', '7dtd')).toThrow('juegos.wrongGameFile');
    expect(m.state('mi-ark').items).toEqual([]);
  });
  it('un proyecto de Bedrock acepta .mcaddon y .mcpack', () => {
    m.add('mi-be', bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', 'bedrock');
    expect(m.state('mi-be', 'bedrock').items).toHaveLength(1);
  });
  it('los mods guardados para otro juego no se muestran ni se ponen en este', () => {
    const game = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-r2g-'));
    m.add('p', bedrockMod, file('x'), 'Ore_Boost_V2.mcaddon', 'bedrock');
    expect(m.state('p', '7dtd').items).toEqual([]);
    expect(() => m.install('p', gameById('7dtd')!, path.join(game, 'Mods'))).toThrow('juegos.wrongGameFile');
    expect(fs.existsSync(path.join(game, 'Mods', 'Ore_Boost_V2.mcaddon'))).toBe(false);
  });
});

describe('lo bajado en Explorar va solo al proyecto elegido', () => {
  it('pasarlo a un proyecto es a mano y solo del mismo juego', () => {
    m.add('explore-bedrock', bedrockMod, file('x'), 'a.mcpack', 'bedrock');
    expect(m.state('explore-bedrock').items).toHaveLength(1);
    expect(m.adopt('explore-bedrock', 'cozy-pets', 'bedrock')).toBe(1);
    expect(m.state('cozy-pets').items).toHaveLength(1);
    m.add('explore-bedrock', bedrockMod, file('x'), 'b.mcpack', 'bedrock');
    expect(m.adopt('explore-bedrock', 'mi-ark', 'ark')).toBe(0);
    expect(m.state('mi-ark').items).toEqual([]);
    expect(m.state('explore-bedrock').items).toHaveLength(1);   // no se pierde: sigue en Explorar
  });
});

import { missingBedrockPart, bedrockPart } from '../src/shared/games';
import { createLog, loggedHandler } from '../src/main/log';
import { diagnosticsText } from '../src/main/support';

describe('Bedrock RP/BP', () => {
  it('tras bajar el BP no dice «falta el RP» si el proyecto ya lo tiene', () => {
    const have = ['Pet Furniture WE 3.3.2 RP.mcpack', 'Pet Furniture 3.3 BP.mcpack'].map(bedrockPart);
    expect(missingBedrockPart('bp', have)).toBeNull();
    expect(missingBedrockPart('bp', ['bp'])).toBe('rp');
    expect(missingBedrockPart('rp', ['rp'])).toBe('bp');
  });
});

describe('registro y diagnóstico', () => {
  it('los errores de los IPC quedan en el registro con su canal y sin datos sensibles', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-r2l-')); const log = createLog(dir);
    const ok = loggedHandler(log, 'gameInstall', async () => ({ error: `No se pudo escribir en ${os.homedir()}/x para yo@correo.mx` }));
    await ok();
    const bad = loggedHandler(log, 'create', () => { throw new Error('se rompió'); });
    await expect(bad()).rejects.toThrow('se rompió');
    const t = log.tail(5).join('\n');
    expect(t).toMatch(/WARN gameInstall: No se pudo escribir en ~\/x para \[correo\]/);
    expect(t).toMatch(/ERROR create: se rompió/);
  });
  it('el diagnóstico dice el proyecto abierto: juego, loader y versión de Minecraft', () => {
    const base = { version: '0.2.16', os: 'Windows', arch: 'x64', lang: 'en', dataDir: 'D', isolated: true, java: [], games: [], minecraft: false,
      conn: { curseforge: false, nexus: false, microsoft: false, supabase: false }, log: [] };
    expect(diagnosticsText({ ...base, project: { open: true, game: 'Minecraft', loader: 'fabric', loaderVersion: '0.16.9', minecraft: '1.21.1', mods: 3 } }))
      .toContain('Open project: Minecraft · Minecraft 1.21.1 · fabric 0.16.9 · mods 3');
    expect(diagnosticsText({ ...base, lang: 'es', project: { open: false, game: 'ARK', mods: 1 } })).toContain('Último proyecto: ARK · mods 1');
  });
});

import { vi } from 'vitest';
describe('un cambio hecho mientras se guarda no se marca como guardado', () => {
  it('la versión recomendada puesta durante un guardado sigue «sin guardar» y se guarda después', async () => {
    const id = s.create('Mi pack'); s.save(id, { ...s.load(id).draft, name: 'Mi pack 2' });
    const copy = fs.promises.copyFile; let once = false;
    vi.spyOn(fs.promises, 'copyFile').mockImplementation(async (a, b2, m2) => {
      if (!once) { once = true; s.save(id, { ...s.load(id).draft, minecraft: '1.21.1' }); }   // llega la recomendada a medio guardar
      return copy(a, b2, m2);
    });
    await s.commit(id); vi.restoreAllMocks();
    expect(s.isDirty(id)).toBe(true);
    await s.commit(id);
    expect(s.list()[0].minecraft).toBe('1.21.1');
  });
});

describe('proyecto nuevo: solo se guarda cuando tiene nombre propio o algo real', () => {
  it('con el nombre de ejemplo, elegir loader o versión ya lo guarda (decisión de Yahir, 12 nov)', async () => {
    const id = s.create('Nueva serie', true);
    s.save(id, { ...s.load(id).draft, minecraft: '1.21.1', loader: { type: 'fabric', version: '0.16.9' } }, 'version');
    expect(s.isDirty(id)).toBe(true);
    expect(await new InstanceStore(root).recoverDrafts()).toEqual(['Nueva serie']);
  });
  it('sin ningún cambio sigue sin guardarse', async () => {
    s.create('Nueva serie', true);
    expect(await new InstanceStore(root).recoverDrafts()).toEqual([]);
    expect(s.list()).toEqual([]);
  });
  it('al ponerle nombre sí se guarda', async () => {
    const id = s.create('Nueva serie', true);
    s.save(id, { ...s.load(id).draft, name: 'El launcher de Mateo' });
    expect(s.isDirty(id)).toBe(true);
    expect(await new InstanceStore(root).recoverDrafts()).toEqual(['El launcher de Mateo']);
  });
  it('con un logo o un mod (aunque siga el nombre de ejemplo) también se guarda', () => {
    const id = s.create('Nueva serie', true);
    fs.mkdirSync(path.join(root, 'drafts', id, 'pack', 'mods'), { recursive: true });
    fs.writeFileSync(path.join(root, 'drafts', id, 'pack', 'mods', 'a.jar'), 'x');
    expect(s.isDirty(id)).toBe(true);
  });
});

import { switchIssues } from '../src/main/switchCheck';
import AdmZip from 'adm-zip';
describe('cambiar de loader o versión con mods dentro avisa', () => {
  it('dice qué mods ya no sirven y si tienen versión para lo nuevo', async () => {
    const pack = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-r2s-')); fs.mkdirSync(path.join(pack, 'mods'));
    const z = new AdmZip(); z.addFile('META-INF/mods.toml', Buffer.from('modId="minecraft"\nversionRange="[1.20.1,1.21)"')); z.writeZip(path.join(pack, 'mods', 'mio.jar'));
    const sha1 = 'a'.repeat(40);
    const mods: any[] = [
      { source: 'embedded', file: 'mods/mio.jar', sha1 },
      { source: 'modrinth', projectId: 'jei', versionId: 'v1', file: 'mods/jei.jar', url: 'https://x/jei.jar', sha1 },
      { source: 'curseforge', projectId: 7, fileId: 70, file: 'mods/old.jar', url: null, sha1 },
    ];
    const best = async (source: string, projectId: string) => projectId === 'jei'
      ? { source, projectId, title: 'JEI', deps: [], entry: { source: 'modrinth', projectId: 'jei', versionId: 'v2', file: 'mods/jei2.jar', url: 'https://x/2', sha1 } } as any
      : null;
    const r = await switchIssues(mods, pack, '1.19.2', 'neoforge', best);
    expect(r).toEqual([
      { file: 'mods/mio.jar', fix: 'remove' },
      { file: 'mods/jei.jar', fix: 'update', source: 'modrinth', projectId: 'jei' },
      { file: 'mods/old.jar', fix: 'remove', source: 'curseforge', projectId: '7' },
    ]);
    expect(await switchIssues(mods, pack, '1.19.2', 'vanilla', best)).toEqual([]);
  });
  it('sin internet no inventa avisos', async () => {
    const mods: any[] = [{ source: 'modrinth', projectId: 'jei', versionId: 'v1', file: 'mods/jei.jar', url: 'https://x', sha1: 'a'.repeat(40) }];
    expect(await switchIssues(mods, os.tmpdir(), '1.21.1', 'fabric', async () => { throw new Error('offline'); })).toEqual([]);
  });
});

import { filterVersions } from '../src/shared/wizard';
import { fabricVersions, neoforgeVersions } from '@lp/core/src/versions/recommend';
describe('listas de versiones con buscador y «solo estables»', () => {
  it('filtra por texto y esconde las beta, sin perder la elegida', () => {
    const lv = neoforgeVersions(['21.1.5', '21.1.10', '21.1.11-beta'], '1.21.1');
    expect(filterVersions(lv, '', true).map(v => v.version)).toEqual(['21.1.10', '21.1.5']);
    expect(filterVersions(lv, '', false)).toHaveLength(3);
    expect(filterVersions(lv, '10', true).map(v => v.version)).toEqual(['21.1.10']);
    expect(filterVersions(lv, '10', true, '21.1.11-beta').map(v => v.version)).toEqual(['21.1.10', '21.1.11-beta'].sort((a, b) => lv.findIndex(x => x.version === a) - lv.findIndex(x => x.version === b)));
    expect(fabricVersions([{ loader: { version: '0.16.9', stable: true } }, { loader: { version: '0.17.0', stable: false } }]).map(v => v.stable)).toEqual([true, false]);
    const mcs = ['26.3', '1.21.1', '1.20.1'].map(version => ({ version }));
    expect(filterVersions(mcs, '1.21', false).map(v => v.version)).toEqual(['1.21.1']);
  });
});
