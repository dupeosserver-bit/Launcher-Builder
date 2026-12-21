// 0.2.35: modpacks de otros juegos (Thunderstore y Colecciones de Nexus).
import { describe, it, expect } from 'vitest';
import { isTsModpack, nexusPackDetail, nexusPackPlan, packProjectName, tsPackDetail } from '../src/shared/modpacks';
import { Nexus } from '../src/main/nexus';

const pkg = (cats: string[], deps: string[], extra: object = {}) => ({ name: 'Cool_Pack', owner: 'Ana', package_url: 'https://thunderstore.io/c/repo/p/Ana/Cool_Pack/',
  date_updated: '2026-12-01T00:00:00Z', rating_score: 12, is_deprecated: false, has_nsfw_content: false, categories: cats,
  versions: [{ version_number: '1.2.0', description: 'Pack chido', icon: 'https://gcdn.thunderstore.io/x.png', dependencies: deps, downloads: 50, file_size: 4096 }], ...extra });

describe('Thunderstore', () => {
  it('modpack = categoría Modpacks y 2+ dependencias', () => {
    expect(isTsModpack(pkg(['Modpacks'], ['BepInEx-BepInExPack-5.4.2100', 'Zehs-REPOLib-2.1.0']))).toBe(true);
    expect(isTsModpack(pkg(['Modpacks'], ['BepInEx-BepInExPack-5.4.2100']))).toBe(false);
    expect(isTsModpack(pkg(['Mods'], ['a-b-1.0.0', 'c-d-1.0.0']))).toBe(false);
    expect(isTsModpack(pkg(['Modpacks'], ['a-b-1.0.0', 'c-d-1.0.0'], { has_nsfw_content: true }))).toBe(false);
  });
  it('detalle: dependencias = lista de mods', () => {
    const d = tsPackDetail(pkg(['Modpacks'], ['BepInEx-BepInExPack-5.4.2100', 'Zehs-REPOLib-2.1.0', 'basura']), '# Hola\nTexto');
    expect(d.id).toBe('Ana/Cool_Pack'); expect(d.name).toBe('Cool Pack'); expect(d.items.map(i => i.name)).toEqual(['BepInExPack', 'REPOLib']);
    expect(d.blocks[0]).toMatchObject({ t: 'h' }); expect(d.likeKind).toBe('likes'); expect(d.sizeKb).toBe(4);
  });
});

describe('Nexus', () => {
  const col = { slug: 'abc123', name: 'Mi pack', summary: 'resumen', description: 'Hola **mundo**', endorsements: 7, downloads: 100, rating: 90, ratingCount: 10,
    images: ['https://media.nexusmods.com/a.webp'], author: 'Yo', updated: null, revision: 3, sizeKb: 10, pageUrl: 'https://www.nexusmods.com/games/x/collections/abc123',
    files: [{ modId: 1, fileId: 10, modName: 'A', name: 'A file', version: '1', optional: false }, { modId: 2, fileId: 20, modName: 'B', name: 'B', version: '1', optional: true },
      { modId: 1, fileId: 11, modName: 'A', name: 'A otra', version: '2', optional: false }, { modId: 3, fileId: 0, modName: 'C', name: 'C', version: '', optional: false }] };
  it('plan: solo obligatorios, sin repetir mod ni ids malos', () => {
    expect(nexusPackPlan(col.files).map(f => f.fileId)).toEqual([10]);
  });
  it('detalle con respaldos y opcionales', () => {
    const d = nexusPackDetail(col, 'schedule1');
    expect(d.likeKind).toBe('endorsements'); expect(d.items).toHaveLength(4); expect(d.items[1].optional).toBe(true);
    expect(d.items[0].url).toBe('https://www.nexusmods.com/schedule1/mods/1');
  });
  it('nombre del proyecto limpio', () => {
    expect(packProjectName('  "Mi/pack": v2  ')).toBe('Mi pack v2'); expect(packProjectName('')).toBe('Modpack');
  });
  it('colecciones: consulta pública sin adultos y slug validado', async () => {
    let body: any = null;
    const f = (async (_u: string, o: any) => { body = JSON.parse(o.body); return new Response(JSON.stringify({ data: { collectionsV2: { nodes: [
      { slug: 'dfwuhl', name: 'QoL', summary: 's', totalDownloads: 5, tileImage: { url: 'https://media.nexusmods.com/t.webp' }, user: { name: 'J' }, latestPublishedRevision: { modCount: 44 } },
      { slug: '../malo', name: 'x' }] } } }), { status: 200 }); }) as typeof fetch;
    const r = await new Nexus('', '0', f).collections('schedule1', 'qol', 0, 'downloads');
    expect(body.variables.f.adultContent).toEqual([{ value: false, op: 'EQUALS' }]); expect(body.variables.s).toEqual([{ downloads: { direction: 'DESC' } }]);
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ projectId: 'dfwuhl', pageUrl: 'https://www.nexusmods.com/games/schedule1/collections/dfwuhl' });
    expect(() => new Nexus('', '0', f).collection('schedule1', '../x')).toThrow();
  });
});
