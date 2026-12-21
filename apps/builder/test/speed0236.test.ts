// 0.2.36: optimización (lista de Thunderstore recortada y guardada en disco, caché de listas de juegos).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Thunderstore, slimPackages, fetchSlimList, searchPackages, type TsPackage } from '../src/main/thunderstore';
import { diskCached, tagOf } from '../src/main/diskCache';

const ver = (n: string, extra: object = {}) => ({ version_number: n, download_url: `https://thunderstore.io/package/download/A/P/${n}/`, downloads: 10,
  date_created: '2026-01-01', file_size: 2048, description: `desc ${n}`, icon: `https://gcdn.thunderstore.io/${n}.png`,
  dependencies: [`BepInEx-BepInExPack-5.4.2100`], uuid4: 'x', website_url: 'https://e.com', is_active: true, ...extra });
const pkg = (name: string, versions = [ver('2.0.0'), ver('1.0.0')]) => ({ name, full_name: `A-${name}`, owner: 'A', package_url: `https://thunderstore.io/c/repo/p/A/${name}/`,
  date_updated: '2026-02-01', date_created: '2026-01-01', rating_score: 3, is_deprecated: false, has_nsfw_content: false, categories: ['Mods'],
  donation_link: 'https://e.com', uuid4: 'y', is_pinned: false, versions }) as unknown as TsPackage;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lb-speed-'));

describe('slimPackages', () => {
  it('deja solo lo que usa el Builder; descripción, ícono y dependencias solo en la última versión', () => {
    const [p] = slimPackages([pkg('Cart')]);
    expect(Object.keys(p)).not.toContain('donation_link'); expect(Object.keys(p)).not.toContain('uuid4');
    expect(p.versions[0]).toMatchObject({ version_number: '2.0.0', description: 'desc 2.0.0', dependencies: ['BepInEx-BepInExPack-5.4.2100'] });
    expect(p.versions[1].dependencies).toBeUndefined(); expect(p.versions[1].description).toBe('');
    expect(p.versions[1].download_url).toContain('/1.0.0/'); expect((p.versions[0] as any).uuid4).toBeUndefined();
  });
  it('ignora basura y sigue buscando igual', () => {
    const list = slimPackages([pkg('Cart'), null as any, { name: 'x' } as any, pkg('Other')]);
    expect(list.map(p => p.name)).toEqual(['Cart', 'Other']);
    expect(searchPackages(list, 'cart')[0]).toMatchObject({ projectId: 'A/Cart', downloads: 20, description: 'desc 2.0.0' });
    expect(slimPackages('nada' as any)).toEqual([]);
  });
  it('fetchSlimList valida la comunidad y recorta', async () => {
    await expect(fetchSlimList('../x', (async () => new Response('[]')) as typeof fetch)).rejects.toThrow();
    const l = await fetchSlimList('repo', (async () => new Response(JSON.stringify([pkg('Cart')]))) as typeof fetch);
    expect(l[0].versions[1].dependencies).toBeUndefined();
  });
});

describe('Thunderstore con caché en disco', () => {
  it('la segunda app (otro objeto) lee el disco sin bajar nada; dos pedidos a la vez bajan una sola vez', async () => {
    const dir = tmp(); let calls = 0;
    const load = async () => { calls++; await new Promise(r => setTimeout(r, 20)); return slimPackages([pkg('Cart')]); };
    const a = new Thunderstore(fetch, 3600_000, dir, load);
    const [x, y] = await Promise.all([a.list('repo'), a.list('repo')]);
    expect(calls).toBe(1); expect(x).toBe(y);
    for (let i = 0; i < 20 && !fs.existsSync(path.join(dir, 'thunderstore-repo.json')); i++) await new Promise(r => setTimeout(r, 10));
    const b = new Thunderstore(async () => { throw new Error('no debe bajar'); }, 3600_000, dir, async () => { throw new Error('no debe bajar'); });
    expect((await b.list('repo'))[0].name).toBe('Cart'); expect(calls).toBe(1);
  });
  it('si el proceso de tareas falla, baja directo', async () => {
    const t = new Thunderstore((async () => new Response(JSON.stringify([pkg('Cart')]))) as typeof fetch, 3600_000, undefined, async () => { throw new Error('se cerró'); });
    expect((await t.list('repo'))[0].name).toBe('Cart');
  });
  it('copia vieja en disco: se baja de nuevo', async () => {
    const dir = tmp(); const f = path.join(dir, 'thunderstore-repo.json');
    fs.writeFileSync(f, JSON.stringify(slimPackages([pkg('Viejo')]))); const old = new Date(Date.now() - 2 * 3600_000); fs.utimesSync(f, old, old);
    const t = new Thunderstore(fetch, 3600_000, dir, async () => slimPackages([pkg('Nuevo')]));
    expect((await t.list('repo'))[0].name).toBe('Nuevo');
  });
});

describe('diskCached', () => {
  it('usa la copia si es de la misma llave y no venció; si no, la pide', async () => {
    const f = path.join(tmp(), 'c.json'); let n = 0; let now = 1_000_000; const clock = () => now;
    expect(await diskCached(f, 1000, tagOf('k1'), async () => ++n, clock)).toBe(1);
    expect(await diskCached(f, 1000, tagOf('k1'), async () => ++n, clock)).toBe(1);
    expect(await diskCached(f, 1000, tagOf('k2'), async () => ++n, clock)).toBe(2);   // otra llave
    now += 5000; expect(await diskCached(f, 1000, tagOf('k2'), async () => ++n, clock)).toBe(3);   // venció
    expect(fs.readFileSync(f, 'utf8')).not.toContain('k2');   // la llave no se guarda
    fs.writeFileSync(f, '{dañado'); expect(await diskCached(f, 1000, tagOf('k2'), async () => ++n, clock)).toBe(4);
  });
  it('sin archivo funciona igual y los errores suben', async () => {
    expect(await diskCached(undefined, 1000, '', async () => 7)).toBe(7);
    await expect(diskCached(undefined, 1000, '', async () => { throw new Error('x'); })).rejects.toThrow('x');
  });
});
