import { describe, it, expect, vi } from 'vitest';
import AdmZip from 'adm-zip';
import { cfFingerprint, installedKeys, linkFiles, lookalikes, type LinkIo } from '../../src/mods/crossSource';
import { CurseForge } from '../../src/sources/curseforge';
import type { PackFile } from '../../src/pack/schema';

const enc = (s: string) => new TextEncoder().encode(s);
const jar = (modId: string) => { const z = new AdmZip(); z.addFile('fabric.mod.json', Buffer.from(JSON.stringify({ id: modId }))); return new Uint8Array(z.toBuffer()); };

describe('cfFingerprint (murmur2 de CurseForge)', () => {
  // Vectores sacados con esta misma función, que el 12-nov-2026 dio exactamente el fileFingerprint de CurseForge
  // para appleskin-forge-mc1.20.1-2.5.1.jar (1671637789), appleskin-fabric-mc1.20.1-2.5.1.jar (3598082303)
  // y appleskin-fabric-mc1.20.1-2.5.2.jar (1278481270).
  it('vectores conocidos', () => {
    expect(cfFingerprint(enc('Hello world'))).toBe(1423925525);
    expect(cfFingerprint(new Uint8Array())).toBe(1540447798);
    expect(cfFingerprint(enc('abc \n d'))).toBe(3376380438);
  });
  it('ignora tabs, saltos de línea, retornos y espacios (bytes 9, 10, 13, 32)', () => {
    expect(cfFingerprint(enc('Hello world'))).toBe(cfFingerprint(enc('Helloworld')));
    expect(cfFingerprint(enc('a\tb\r\nc d'))).toBe(cfFingerprint(enc('abcd')));
    expect(cfFingerprint(enc('abcd'))).not.toBe(cfFingerprint(enc('abce')));
  });
  it('siempre da un entero sin signo de 32 bits', () => {
    for (const s of ['x', 'xy', 'xyz', 'xyzw', 'xyzwv']) { const n = cfFingerprint(enc(s)); expect(Number.isInteger(n) && n >= 0 && n < 2 ** 32).toBe(true); }
  });
});

const mr = (over: Partial<PackFile> = {}): PackFile => ({ source: 'modrinth', projectId: 'EsAfCjCV', versionId: 'v1', file: 'mods/appleskin-mr.jar', url: 'https://cdn.modrinth.com/a.jar', sha1: 'a'.repeat(40), ...over } as PackFile);
const cf = (over: Partial<PackFile> = {}): PackFile => ({ source: 'curseforge', projectId: 248787, fileId: 1, file: 'mods/appleskin-cf.jar', url: 'https://edge.forgecdn.net/a.jar', sha1: 'b'.repeat(40), ...over } as PackFile);

describe('installedKeys', () => {
  it('cuenta la página propia y la otra', () => {
    expect(installedKeys(cf({ links: { modrinth: 'EsAfCjCV', curseforge: 248787 } }))).toEqual(['curseforge:248787', 'modrinth:EsAfCjCV']);
    expect(installedKeys({ source: 'embedded', file: 'mods/x.jar', sha1: 'c'.repeat(40) })).toEqual([]);
  });
});

describe('linkFiles', () => {
  const io = (over: Partial<LinkIo> = {}): LinkIo => ({
    bytes: vi.fn(async () => jar('appleskin')),
    modrinthBySha1: vi.fn(async (s: string[]) => Object.fromEntries(s.map(h => [h, { projectId: 'EsAfCjCV' }]))),
    curseforgeByFingerprint: vi.fn(async (fps: number[]) => new Map(fps.map(n => [n, { projectId: 248787 }]))),
    ...over });

  it('mod de CurseForge: pregunta a Modrinth por sha1 y guarda ambos ids y el modId', async () => {
    const i = io(); const r = await linkFiles([cf()], i);
    expect(r.files[0]).toMatchObject({ links: { modrinth: 'EsAfCjCV', curseforge: 248787 }, modIds: ['appleskin'] });
    expect(i.modrinthBySha1).toHaveBeenCalledWith(['b'.repeat(40)]);
    expect(i.curseforgeByFingerprint).not.toHaveBeenCalled();
    expect(r.changed).toEqual(['mods/appleskin-cf.jar']);
  });
  it('mod de Modrinth: calcula la huella del jar y pregunta a CurseForge', async () => {
    const i = io(); const r = await linkFiles([mr()], i);
    expect(r.files[0]).toMatchObject({ links: { modrinth: 'EsAfCjCV', curseforge: 248787 } });
    expect(i.curseforgeByFingerprint).toHaveBeenCalledWith([cfFingerprint(jar('appleskin'))]);
    expect(i.modrinthBySha1).not.toHaveBeenCalled();
  });
  it('sin llave de CurseForge solo enlaza Modrinth y no vuelve a revisar', async () => {
    const r = await linkFiles([mr()], io({ curseforgeByFingerprint: null }));
    expect(r.files[0].links).toEqual({ modrinth: 'EsAfCjCV' });
  });
  it('si falla la red no marca el archivo como revisado (se reintenta)', async () => {
    const r = await linkFiles([cf()], io({ modrinthBySha1: async () => { throw new Error('sin red'); } }));
    expect(r.files[0].links).toBeUndefined();
    expect(r.files[0].modIds).toEqual(['appleskin']);
  });
  it('no repite trabajo con archivos ya revisados', async () => {
    const i = io(); const done = cf({ links: { modrinth: 'EsAfCjCV' }, modIds: ['appleskin'] });
    const r = await linkFiles([done], i);
    expect(r.changed).toEqual([]); expect(r.files[0]).toBe(done); expect(i.bytes).not.toHaveBeenCalled();
  });
  it('resource pack de Modrinth: no lo baja (puede pesar mucho)', async () => {
    const i = io(); const r = await linkFiles([mr({ file: 'resourcepacks/faithful.zip' })], i);
    expect(i.bytes).not.toHaveBeenCalled(); expect(r.files[0].links).toEqual({ modrinth: 'EsAfCjCV' });
  });
});

describe('lookalikes («Parece el mismo mod»)', () => {
  it('mismo modId en archivos distintos sin enlace → aviso', () => {
    const files = [cf({ modIds: ['appleskin'], links: {} }), mr({ projectId: 'otro', modIds: ['appleskin'], links: {} })];
    expect(lookalikes(files, 'mods/appleskin-mr.jar')).toEqual([{ file: 'appleskin-cf.jar', modId: 'appleskin' }]);
  });
  it('no avisa por ids genéricos ni si ya es el mismo proyecto', () => {
    expect(lookalikes([cf({ modIds: ['minecraft'] }), mr({ modIds: ['minecraft'] })], 'mods/appleskin-mr.jar')).toEqual([]);
    expect(lookalikes([cf({ modIds: ['appleskin'], links: { modrinth: 'EsAfCjCV' } }), mr({ modIds: ['appleskin'] })], 'mods/appleskin-mr.jar')).toEqual([]);
  });
});

describe('CurseForge.byFingerprints', () => {
  it('manda POST /fingerprints/432 y devuelve proyecto por huella', async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => new Response(JSON.stringify({ data: { exactMatches: [{ id: 248787, file: { id: 4770828, modId: 248787, fileFingerprint: 1671637789 } }] } })));
    const r = await new CurseForge('k', f as any).byFingerprints([1671637789, 5]);
    expect(f.mock.calls[0][0]).toBe('https://api.curseforge.com/v1/fingerprints/432');
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toEqual({ fingerprints: [1671637789, 5] });
    expect([...r.entries()]).toEqual([[1671637789, { projectId: 248787, fileId: 4770828 }]]);
  });
});
