import { describe, it, expect } from 'vitest';
import { newsUrl, visibleNews, fetchNews, uploadNews } from '../../src/update/news';

const n = (id: string, at: number, more: object = {}) => ({ id, title: id, text: '', at, hidden: false, until: null, ...more });

describe('novedades (news.json)', () => {
  it('news.json va en la misma carpeta que el manifiesto', () => {
    expect(newsUrl('https://updates.x.org/los-panas/manifest.json')).toBe('https://updates.x.org/los-panas/news.json');
  });
  it('solo las visibles y no vencidas, la más nueva primero', () => {
    const list = [n('vieja', 1), n('nueva', 3), n('oculta', 5, { hidden: true }), n('vencida', 4, { until: 999 }), n('vigente', 2, { until: 2000 })];
    expect(visibleNews(list, 1000).map(x => x.id)).toEqual(['nueva', 'vigente', 'vieja']);
    expect(visibleNews(list, 3000).map(x => x.id)).toEqual(['nueva', 'vieja']);   // «Mostrar hasta» ya pasó
  });
  it('lee del servidor; 404 = no hay (se usan las del pack); error de red lanza', async () => {
    const ok = (async (url: string) => {
      expect(url).toMatch(/^https:\/\/u\.org\/p\/news\.json\?t=\d+$/);
      return new Response(JSON.stringify({ format: 1, news: [n('a', 1)] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect((await fetchNews('https://u.org/p/manifest.json', ok))?.map(x => x.id)).toEqual(['a']);
    const none = (async () => new Response('not found', { status: 404 })) as unknown as typeof fetch;
    expect(await fetchNews('https://u.org/p/manifest.json', none)).toBeNull();
    const down = (async () => { throw new Error('fetch failed'); }) as unknown as typeof fetch;
    await expect(fetchNews('https://u.org/p/manifest.json', down)).rejects.toThrow();
    const bad = (async () => new Response('{"format":9}', { status: 200 })) as unknown as typeof fetch;
    await expect(fetchNews('https://u.org/p/manifest.json', bad)).rejects.toThrow();
  });
  it('no lee por http (salvo local)', async () => {
    await expect(fetchNews('http://u.org/p/manifest.json', (async () => new Response('{}')) as unknown as typeof fetch)).rejects.toThrow('https');
  });
  it('sube con el token a /_api/<pack>/news; servidor viejo (404) da su propio aviso', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response('{"ok":true}', { status: 200 }); }) as unknown as typeof fetch;
    await uploadNews({ base: 'https://u.org/', packId: 'los-panas', token: ' abc ', news: [n('a', 1)], fetch: f });
    expect(seen!.url).toBe('https://u.org/_api/los-panas/news');
    expect(seen!.init.method).toBe('PUT');
    expect((seen!.init.headers as Record<string, string>).authorization).toBe('Bearer abc');
    expect(JSON.parse(String(seen!.init.body))).toEqual({ format: 1, news: [n('a', 1)] });
    const old = (async () => new Response('not found', { status: 404 })) as unknown as typeof fetch;
    await expect(uploadNews({ base: 'https://u.org', packId: 'los-panas', token: 'abc', news: [], fetch: old })).rejects.toThrow('vps.err.oldServer');
    await expect(uploadNews({ base: 'http://u.org', packId: 'los-panas', token: 'abc', news: [], fetch: f })).rejects.toThrow('vps.err.url');
  });
});
