import { describe, it, expect } from 'vitest';
import { Modrinth, pickVersion } from '../../src/sources/modrinth';
import { fakeFetch } from './fakeFetch';

const ver = (id: string, type: string, date: string, deps: any[] = []) => ({ id, project_id: 'P', version_type: type, date_published: date,
  files: [{ primary: true, filename: `mod-${id}.jar`, url: `https://cdn.modrinth.com/data/P/versions/${id}/mod-${id}.jar`, hashes: { sha1: id.repeat(20) } }],
  dependencies: deps });
const t = { minecraft: '1.20.1', loader: 'fabric' as const, kind: 'mods' as const };

describe('Modrinth', () => {
  it('search filtra por tipo, versión y loader; manda User-Agent', async () => {
    const { f, calls } = fakeFetch({ '/v2/search': { hits: [{ project_id: 'AANobbMI', slug: 'sodium', title: 'Sodium', author: 'jellysquid3',
      description: 'rápido', icon_url: 'https://cdn/i.png', downloads: 5, project_type: 'mod' }] } });
    const hits = await new Modrinth(f).search('sodium', t);
    expect(JSON.parse(new URL(calls[0].url).searchParams.get('facets')!)).toEqual([['project_type:mod'], ['versions:1.20.1'], ['categories:fabric']]);
    expect((calls[0].init!.headers as any)['User-Agent']).toMatch(/^LauncherBuilder/);
    expect(hits).toEqual([{ source: 'modrinth', projectId: 'AANobbMI', title: 'Sodium', author: 'jellysquid3', description: 'rápido',
      iconUrl: 'https://cdn/i.png', downloads: 5, pageUrl: 'https://modrinth.com/mod/sodium' }]);
  });
  it('modpacks: con versión elegida solo los de esa versión y loader; sin versión, todos', async () => {
    const { f, calls } = fakeFetch({ '/v2/search': { hits: [] }, '/version': [] });
    await new Modrinth(f).search('', { ...t, kind: 'modpacks' });
    expect(JSON.parse(new URL(calls[0].url).searchParams.get('facets')!)).toEqual([['project_type:modpack'], ['versions:1.20.1'], ['categories:fabric']]);
    await new Modrinth(f).search('', { minecraft: '', loader: 'vanilla', kind: 'modpacks' });
    expect(JSON.parse(new URL(calls[1].url).searchParams.get('facets')!)).toEqual([['project_type:modpack']]);
    await new Modrinth(f).versions('P', { ...t, kind: 'modpacks' });
    const u = new URL(calls[2].url); expect([u.searchParams.get('game_versions'), u.searchParams.get('loaders')]).toEqual(['["1.20.1"]', '["fabric"]']);
  });
  it('resource packs no filtran por loader', async () => {
    const { f, calls } = fakeFetch({ '/v2/search': { hits: [] } });
    await new Modrinth(f).search('', { ...t, kind: 'resourcepacks' });
    expect(JSON.parse(new URL(calls[0].url).searchParams.get('facets')!)).toEqual([['project_type:resourcepack'], ['versions:1.20.1']]);
  });
  it('best elige la release más nueva aunque haya una beta posterior y mapea dependencias', async () => {
    const { f } = fakeFetch({
      '/v2/project/P/version': [ver('cc', 'beta', '2024-03-01'), ver('aa', 'release', '2024-01-01'),
        ver('bb', 'release', '2024-02-01', [{ project_id: 'DEP', dependency_type: 'required' }, { project_id: 'OPT', dependency_type: 'optional' },
          { project_id: 'BAD', dependency_type: 'incompatible' }, { project_id: null, version_id: 'VV', dependency_type: 'required' }])],
      '/v2/project/P': { title: 'Mi Mod' } });
    expect(await new Modrinth(f).best('P', t)).toEqual({ source: 'modrinth', projectId: 'P', title: 'Mi Mod',
      entry: { source: 'modrinth', projectId: 'P', versionId: 'bb', file: 'mods/mod-bb.jar', url: 'https://cdn.modrinth.com/data/P/versions/bb/mod-bb.jar', sha1: 'bb'.repeat(20) },
      deps: [{ projectId: 'DEP', type: 'required' }, { projectId: 'BAD', type: 'incompatible' }, { versionId: 'VV', type: 'required' }] });
  });
  it('sin versiones compatibles → null; NeoForge 1.20.1 acepta Forge', async () => {
    const { f, calls } = fakeFetch({ '/v2/project/P/version': [], '/v2/project/P': { title: 'X' } });
    expect(await new Modrinth(f).best('P', { ...t, loader: 'neoforge' })).toBeNull();
    expect(new URL(calls[0].url).searchParams.get('loaders')).toBe('["neoforge","forge"]');
  });
  it('byHashes consulta por sha1 en bloque', async () => {
    const { f, calls } = fakeFetch({ '/v2/version_files': { ['aa'.repeat(20)]: ver('aa', 'release', '2024-01-01') } });
    const r = await new Modrinth(f).byHashes(['aa'.repeat(20), 'ff'.repeat(20)]);
    expect(JSON.parse(calls[0].init!.body as string)).toEqual({ hashes: ['aa'.repeat(20), 'ff'.repeat(20)], algorithm: 'sha1' });
    expect(r).toEqual({ ['aa'.repeat(20)]: { projectId: 'P', versionId: 'aa', url: 'https://cdn.modrinth.com/data/P/versions/aa/mod-aa.jar' } });
  });
  it('pickVersion prefiere release, luego beta, luego alpha', () => {
    expect(pickVersion([ver('a1', 'alpha', '2024-05-01'), ver('b1', 'beta', '2024-01-01')])!.id).toBe('b1');
    expect(pickVersion([])).toBeNull();
  });
  it('error HTTP → mensaje claro', async () => {
    const { f } = fakeFetch({ '/v2/search': {} }, 500);
    await expect(new Modrinth(f).search('x', t)).rejects.toThrow(/Modrinth respondió 500/);
  });
});
