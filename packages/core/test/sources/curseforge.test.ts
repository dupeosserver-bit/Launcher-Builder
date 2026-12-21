import { describe, it, expect } from 'vitest';
import { CurseForge, pickFile, cfEntry, edgeCurseforgeKey } from '../../src/sources/curseforge';
import { fakeFetch } from './fakeFetch';

const KEY = 'clave-de-prueba'; // nunca la real
const file = (id: number, releaseType: number, date: string, extra: any = {}) => ({ id, modId: 5, fileName: `f${id}.jar`, fileDate: date, releaseType,
  downloadUrl: `https://edge.forgecdn.net/files/${id}/f${id}.jar`, hashes: [{ algo: 2, value: 'md5' }, { algo: 1, value: String(id % 10).repeat(40) }], dependencies: [], ...extra });
const t = { minecraft: '1.20.1', loader: 'forge' as const, kind: 'mods' as const };

describe('CurseForge', () => {
  it('modpacks con versión elegida filtran por versión y loader', async () => {
    const { f, calls } = fakeFetch({ '/v1/mods/search': { data: [] }, '/files': { data: [] } });
    await new CurseForge(KEY, f).search('', { ...t, kind: 'modpacks' });
    let u = new URL(calls[0].url); expect([u.searchParams.get('gameVersion'), u.searchParams.get('modLoaderType')]).toEqual(['1.20.1', '1']);
    await new CurseForge(KEY, f).versions('5', { ...t, kind: 'modpacks' });
    u = new URL(calls[1].url); expect([u.searchParams.get('gameVersion'), u.searchParams.get('modLoaderType')]).toEqual(['1.20.1', '1']);
    await new CurseForge(KEY, f).search('', { minecraft: '', loader: 'vanilla', kind: 'modpacks' });
    u = new URL(calls[2].url); expect([u.searchParams.get('gameVersion'), u.searchParams.get('modLoaderType')]).toEqual([null, null]);
  });
  it('sin key no se puede crear', () => { expect(() => new CurseForge('')).toThrow(/key de CurseForge/); });
  it('search usa classId, versión, loader y la key en cabecera', async () => {
    const { f, calls } = fakeFetch({ '/v1/mods/search': { data: [{ id: 238222, name: 'JEI', summary: 's', classId: 6, downloadCount: 9,
      authors: [{ name: 'mezz' }], logo: { thumbnailUrl: 'https://media/l.png' }, links: { websiteUrl: 'https://www.curseforge.com/minecraft/mc-mods/jei' } }] } });
    const hits = await new CurseForge(KEY, f).search('jei', t);
    const u = new URL(calls[0].url);
    expect([u.searchParams.get('gameId'), u.searchParams.get('classId'), u.searchParams.get('gameVersion'), u.searchParams.get('modLoaderType')]).toEqual(['432', '6', '1.20.1', '1']);
    expect((calls[0].init!.headers as any)['x-api-key']).toBe(KEY);
    expect(hits[0]).toEqual({ source: 'curseforge', projectId: '238222', title: 'JEI', author: 'mezz', description: 's', iconUrl: 'https://media/l.png',
      downloads: 9, pageUrl: 'https://www.curseforge.com/minecraft/mc-mods/jei' });
  });
  it('shaders usan classId 6552 y no filtran loader', async () => {
    const { f, calls } = fakeFetch({ '/v1/mods/search': { data: [] } });
    await new CurseForge(KEY, f).search('', { ...t, kind: 'shaderpacks' });
    const u = new URL(calls[0].url); expect(u.searchParams.get('classId')).toBe('6552'); expect(u.searchParams.get('modLoaderType')).toBeNull();
  });
  it('best: release más nueva; sin descarga de terceros → url null; dependencias 3 y 5', async () => {
    const { f } = fakeFetch({ '/v1/mods/5/files': { data: [file(13, 2, '2024-03-01'), file(11, 1, '2024-01-01'),
        file(12, 1, '2024-02-01', { downloadUrl: null, dependencies: [{ modId: 7, relationType: 3 }, { modId: 8, relationType: 2 }, { modId: 9, relationType: 5 }] })] },
      '/v1/mods/5': { data: { id: 5, name: 'Mod X' } } });
    expect(await new CurseForge(KEY, f).best('5', t)).toEqual({ source: 'curseforge', projectId: '5', title: 'Mod X',
      entry: { source: 'curseforge', projectId: 5, fileId: 12, file: 'mods/f12.jar', url: null, sha1: '2'.repeat(40) },
      deps: [{ projectId: '7', type: 'required' }, { projectId: '9', type: 'incompatible' }] });
  });
  it('NeoForge 1.20.1 reintenta con archivos de Forge', async () => {
    const { f, calls } = fakeFetch({ 'modLoaderType=6': { data: [] }, 'modLoaderType=1': { data: [file(11, 1, '2024-01-01')] }, '/v1/mods/5': { data: { id: 5, name: 'X' } } });
    expect((await new CurseForge(KEY, f).best('5', { ...t, loader: 'neoforge' }))!.entry).toMatchObject({ fileId: 11 });
    expect(calls.map(c => new URL(c.url).searchParams.get('modLoaderType')).slice(0, 2)).toEqual(['6', '1']);
  });
  it('filesByIds y modsByIds usan POST en bloque', async () => {
    const { f, calls } = fakeFetch({ '/v1/mods/files': { data: [file(11, 1, 'x')] }, '/v1/mods': { data: [{ id: 5, classId: 12 }] } });
    const cf = new CurseForge(KEY, f);
    expect((await cf.filesByIds([11]))[0].id).toBe(11); expect((await cf.modsByIds([5]))[0].classId).toBe(12);
    expect(JSON.parse(calls[0].init!.body as string)).toEqual({ fileIds: [11] }); expect(JSON.parse(calls[1].init!.body as string)).toEqual({ modIds: [5] });
  });
  it('key rechazada → mensaje claro', async () => {
    const { f } = fakeFetch({ '/v1/games/432': {} }, 403);
    await expect(new CurseForge(KEY, f).test()).rejects.toThrow(/no es válida/);
  });
  it('pickFile ignora no disponibles; cfEntry exige sha1', () => {
    expect(pickFile([file(11, 1, '2024', { isAvailable: false })])).toBeNull();
    expect(() => cfEntry(file(11, 1, 'x', { hashes: [] }), 'mods')).toThrow(/sha1/);
  });
});

describe('CurseForge en Explorar (otros juegos)', () => {
  it('gameId busca el juego por slug en /games', async () => {
    const { f } = fakeFetch({ '/v1/games': { data: [{ id: 432, slug: 'minecraft' }, { id: 83374, slug: 'ark-survival-ascended' }] } });
    expect(await new CurseForge(KEY, f).gameId('ark-survival-ascended')).toBe(83374);
    expect(await new CurseForge(KEY, f).gameId('no-existe')).toBeNull();
  });
  it('searchGame usa el gameId pedido, sin versión ni loader', async () => {
    const { f, calls } = fakeFetch({ '/v1/mods/search': { data: [{ id: 9, name: 'Super Structures', summary: 's', classId: 1, downloadCount: 5 }] } });
    const hits = await new CurseForge(KEY, f).searchGame(83374, 'struct', 1, 'downloads');
    const u = new URL(calls[0].url);
    expect([u.searchParams.get('gameId'), u.searchParams.get('gameVersion'), u.searchParams.get('index'), u.searchParams.get('sortField')]).toEqual(['83374', null, '20', '6']);
    expect(hits[0]).toMatchObject({ source: 'curseforge', projectId: '9', title: 'Super Structures' });
  });
});

describe('CurseForge por el servidor (la llave vive solo en Supabase)', () => {
  const FN = 'https://ejemplo.supabase.co/functions/v1/curseforge-search';
  const edge = (status: number, json: unknown) => { const calls: { url: string; init: any }[] = [];
    const f = (async (url: string, init: any) => { calls.push({ url, init }); return { status, ok: status < 300, json: async () => json } as any; }) as any;
    return { f, calls }; };
  it('manda la ruta y el cuerpo a la función, con la sesión y sin la llave de CurseForge', async () => {
    const { f, calls } = edge(200, { data: [{ id: 1 }] });
    const cf = new CurseForge(async () => edgeCurseforgeKey(FN, 'llave-publica', 'token-sesion'), f);
    await cf.filesByIds([7]);
    expect(calls[0].url).toBe(FN); expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(calls[0].init.body)).toEqual({ path: '/mods/files', body: { fileIds: [7] } });
    expect(calls[0].init.headers).toMatchObject({ Authorization: 'Bearer token-sesion', apikey: 'llave-publica' });
    expect(JSON.stringify(calls[0].init.headers)).not.toMatch(/x-api-key/);
    await cf.test(); expect(JSON.parse(calls[1].init.body)).toEqual({ path: '/games/432' });
  });
  it('explica sin sesión o sin llave en el servidor', async () => {
    await expect(new CurseForge(edgeCurseforgeKey(FN, 'p', 't'), edge(401, {}).f).test()).rejects.toThrow(/Inicia sesión/);
    await expect(new CurseForge(edgeCurseforgeKey(FN, 'p', 't'), edge(503, {}).f).test()).rejects.toThrow(/no está activado/);
    await expect(new CurseForge(async () => '', edge(200, {}).f).test()).rejects.toThrow(/inicia sesión/);
  });
});
