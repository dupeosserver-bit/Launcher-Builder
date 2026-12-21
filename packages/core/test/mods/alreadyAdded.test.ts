import { describe, expect, it } from 'vitest';
import { alreadyAdded, nameKey, needsModrinthLink, withModrinthLinks } from '../../src/mods/alreadyAdded';
import { addGameMod, readGameMods, removeGameMod } from '../../src/cloud/gameModRefs';
import type { PackFile } from '../../src/pack/schema';

const S = 'a'.repeat(40); const S2 = 'b'.repeat(40);
const appleskinCf: PackFile = { source: 'curseforge', projectId: 248787, fileId: 1, file: 'mods/appleskin-fabric-mc1.21-3.0.5.jar', url: null, sha1: S,
  links: { modrinth: 'EsAfCjCV', curseforge: 248787 } };
const modmenuCf: PackFile = { source: 'curseforge', projectId: 308702, fileId: 2, file: 'mods/modmenu-11.0.1.jar', url: null, sha1: S2 };
const sodium: PackFile = { source: 'modrinth', projectId: 'AANobbMI', versionId: 'v', file: 'mods/sodium-fabric-0.6.0+mc1.21.1.jar', url: 'https://cdn.modrinth.com/x.jar', sha1: S };

describe('alreadyAdded', () => {
  it('reconoce el mismo mod por id propio y por el enlace a la otra página', () => {
    expect(alreadyAdded([appleskinCf], { source: 'curseforge', id: '248787' })).toBe('curseforge');
    expect(alreadyAdded([appleskinCf], { source: 'modrinth', id: 'EsAfCjCV' })).toBe('curseforge');
    expect(alreadyAdded([sodium], { source: 'modrinth', id: 'AANobbMI' })).toBe('modrinth');
  });
  it('sin enlace, lo reconoce por el nombre del archivo', () => {
    expect(alreadyAdded([modmenuCf], { source: 'modrinth', id: 'mOgUt4GM', slug: 'modmenu', title: 'Mod Menu' })).toBe('curseforge');
  });
  it('no confunde mods con nombres parecidos', () => {
    expect(alreadyAdded([sodium], { source: 'modrinth', id: 'x', slug: 'sodium-extra', title: 'Sodium Extra' })).toBeNull();
    expect(alreadyAdded([modmenuCf], { source: 'modrinth', id: 'y', slug: 'mod', title: 'Mod' })).toBeNull();
  });
  it('nameKey quita la versión y los signos', () => {
    expect(nameKey('mods/fabric-api-0.92.2+1.20.1.jar')).toBe('fabricapi');
    expect(nameKey('Mod Menu')).toBe('modmenu');
  });
  it('enlaza con Modrinth los archivos que encuentra por sha1', () => {
    expect(needsModrinthLink([appleskinCf, modmenuCf, sodium]).map(f => f.file)).toEqual([modmenuCf.file]);
    const out = withModrinthLinks([modmenuCf], { [S2]: { projectId: 'mOgUt4GM' } });
    expect(alreadyAdded(out, { source: 'modrinth', id: 'mOgUt4GM' })).toBe('curseforge');
  });
});

describe('gameModRefs', () => {
  it('no deja guardar dos veces el mismo mod', () => {
    const a = addGameMod([], { source: 'nexus', projectId: '123', title: 'Mod' });
    expect(a.added).toBe(true);
    const b = addGameMod(a.list, { source: 'nexus', projectId: '123', title: 'Mod' });
    expect(b.added).toBe(false); expect(b.list).toHaveLength(1);
    expect(removeGameMod(b.list, 'nexus:123')).toHaveLength(0);
  });
  it('ignora lo que no es una referencia válida', () => {
    expect(readGameMods({ gameMods: [{ source: 'nexus', projectId: '1', title: 'A', pageUrl: 'javascript:x' }, { source: 'x', projectId: '2' },
      { source: 'thunderstore', projectId: 'Owner/Name', title: 'B' }, { source: 'nexus', projectId: '1', title: 'dup' }] }))
      .toEqual([{ source: 'nexus', projectId: '1', title: 'A', addedAt: '' }, { source: 'thunderstore', projectId: 'Owner/Name', title: 'B', addedAt: '' }]);
    expect(readGameMods(null)).toEqual([]);
  });
});
