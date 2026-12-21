import { describe, it, expect } from 'vitest';
import { resolveAdd, findDuplicate, stem, toExisting } from '../../src/sources/resolve';
import type { Candidate, Dep } from '../../src/sources/types';

const mr = (id: string, file: string, deps: Dep[] = [], sha = id[0].repeat(40)): Candidate => ({ source: 'modrinth', projectId: id, title: id,
  entry: { source: 'modrinth', projectId: id, versionId: 'v' + id, file: `mods/${file}`, url: `https://cdn.modrinth.com/${file}`, sha1: sha }, deps });
const getter = (all: Record<string, Candidate>) => async (_s: string, d: Dep) => all[d.projectId!] ?? null;

describe('resolveAdd', () => {
  it('añade el elegido y sus dependencias requeridas recursivamente, sin repetir las que ya están', async () => {
    const c = mr('c', 'c-1.0.jar');
    const all = { b: mr('b', 'b-1.0.jar', [{ projectId: 'c', type: 'required' }]), c };
    const r = await resolveAdd([toExisting(c.entry)], mr('a', 'a-1.0.jar', [{ projectId: 'b', type: 'required' }]), getter(all));
    expect(r.add.map(x => x.projectId)).toEqual(['a', 'b']); expect(r.warnings).toEqual([]);
  });
  it('avisa si el elegido ya está y no lo añade', async () => {
    const a = mr('a', 'a-1.0.jar');
    const r = await resolveAdd([toExisting(a.entry)], a, getter({}));
    expect(r.add).toEqual([]); expect(r.warnings[0]).toMatch(/ya está en el pack/);
  });
  it('dependencia ya presente desde CurseForge con el mismo jar no se duplica (Review Focus 4)', async () => {
    const cfSame = { source: 'curseforge' as const, projectId: 238222, fileId: 1, file: 'mods/arch.jar', url: 'https://edge.forgecdn.net/x', sha1: 'd'.repeat(40) };
    const all = { arch: mr('arch', 'architectury-9.jar', [], 'd'.repeat(40)) };
    const r = await resolveAdd([toExisting(cfSame)], mr('a', 'a.jar', [{ projectId: 'arch', type: 'required' }]), getter(all));
    expect(r.add.map(x => x.projectId)).toEqual(['a']);
  });
  it('avisos: incompatible presente, dependencia no encontrada, CurseForge sin descarga', async () => {
    const bad = mr('bad', 'bad.jar');
    const cf: Candidate = { source: 'curseforge', projectId: '9', title: 'Manual', deps: [{ projectId: 'nope', type: 'required' }, { projectId: 'x', type: 'incompatible' }],
      entry: { source: 'curseforge', projectId: 9, fileId: 2, file: 'mods/m.jar', url: null, sha1: 'e'.repeat(40) } };
    const r1 = await resolveAdd([toExisting(bad.entry)], mr('a', 'a.jar', [{ projectId: 'bad', type: 'incompatible' }]), getter({}));
    expect(r1.warnings[0]).toMatch(/incompatible con bad.jar/);
    const r2 = await resolveAdd([], cf, getter({}));
    expect(r2.add).toHaveLength(1);
    expect(r2.warnings.join('\n')).toMatch(/descarga automática/); expect(r2.warnings.join('\n')).toMatch(/dependencia de "Manual"/);
  });
  it('una dependencia que no se puede resolver (404, sin ids) no impide añadir el mod', async () => {
    const boom = async () => { throw new Error('Modrinth respondió 404'); };
    const r = await resolveAdd([], mr('a', 'a.jar', [{ projectId: 'borrado', type: 'required' }, { type: 'required' }]), boom);
    expect(r.add.map(x => x.projectId)).toEqual(['a']);
    expect(r.warnings.join('\n')).toMatch(/No se pudo resolver una dependencia de "a"/);
  });
  it('ciclos de dependencias no cuelgan', async () => {
    const all: Record<string, Candidate> = {};
    all.a = mr('a', 'a.jar', [{ projectId: 'b', type: 'required' }]); all.b = mr('b', 'b.jar', [{ projectId: 'a', type: 'required' }]);
    expect((await resolveAdd([], all.a, getter(all))).add.map(x => x.projectId)).toEqual(['a', 'b']);
  });
});

describe('duplicados', () => {
  it('stem quita versión y extensión', () => {
    expect(stem('mods/sodium-fabric-0.5.11+mc1.20.1.jar')).toBe('sodiumfabric');
    expect(stem('JEI_1.20.1-15.2.jar')).toBe('jei');
  });
  it('findDuplicate por proyecto, sha1, nombre de archivo y nombre base', () => {
    const e = [toExisting({ source: 'embedded', file: 'mods/jei-1.20.1-15.2.jar', sha1: 'a'.repeat(40) })];
    expect(findDuplicate(e, mr('x', 'jei-1.20.1-15.3.jar'))!.by).toBe('name');
    expect(findDuplicate(e, mr('a', 'otro.jar'))!.by).toBe('sha1');
    expect(findDuplicate(e, mr('z', 'zzz.jar'))).toBeNull();
  });
});

describe('mismo mod desde la otra página', () => {
  it('un mod de CurseForge enlazado a Modrinth cuenta como ya instalado al elegirlo en Modrinth', () => {
    const cfApple = toExisting({ source: 'curseforge', projectId: 248787, fileId: 1, file: 'mods/appleskin-forge-2.5.1.jar', url: null,
      sha1: 'f'.repeat(40), links: { modrinth: 'EsAfCjCV', curseforge: 248787 } });
    expect(findDuplicate([cfApple], mr('EsAfCjCV', 'otro-nombre.jar'))!.by).toBe('project');
  });
});
