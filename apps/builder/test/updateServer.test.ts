// Servidor de actualizaciones del VPS (server/updates/server.mjs): token, rutas, huellas, manifiesto
// y la vuelta completa Builder (uploadUpdate) → servidor → launcher (applyUpdate).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import type { Server } from 'node:http';
// @ts-ignore: módulo JS sin tipos (el servidor no lleva TypeScript para instalarse sin compilar)
import { createUpdateServer, safeRelPath, manifestProblem, tokenOk, newsProblem, MAX_NEWS_BYTES } from '../../../server/updates/server.mjs';
import { uploadUpdate, buildUpdateFolder, applyUpdate, parsePack, uploadNews, fetchNews, visibleNews } from '@lp/core';

const TOKEN = 'x'.repeat(40);
const sha = (s: string | Buffer) => crypto.createHash('sha1').update(s).digest('hex');
let server: Server; let base = ''; let data = '';
const api = (p: string, init: RequestInit = {}, token = TOKEN) =>
  fetch(`${base}${p}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });

beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-vps-'));
  server = createUpdateServer({ dataDir: data, token: TOKEN, maxBlobMb: 1 });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());

describe('servidor de actualizaciones: validaciones', () => {
  it('no arranca con un token corto', () => {
    expect(() => createUpdateServer({ dataDir: data, token: 'corto' })).toThrow();
  });
  it('rutas del manifiesto: nada de «..», absolutas ni «\\»', () => {
    for (const p of ['mods/a.jar', 'config/x/y.toml']) expect(safeRelPath(p)).toBe(true);
    for (const p of ['../x', 'mods/../../x', '/etc/passwd', 'C:/x', 'a\\b', 'a//b', './a', '', 'a\u0000b']) expect(safeRelPath(p)).toBe(false);
    const ok = { format: 1, packVersion: '1.0.1', packJson: { sha1: 'a'.repeat(40), size: 3 }, files: [{ path: 'mods/a.jar', sha1: 'b'.repeat(40), size: 1 }] };
    expect(manifestProblem(ok)).toBeNull();
    expect(manifestProblem({ ...ok, files: [{ path: '../../x', sha1: 'b'.repeat(40), size: 1 }] })).toBe('files');
    expect(manifestProblem({ ...ok, packVersion: '1.0; rm' })).toBe('packVersion');
  });
  it('compara el token sin atajos', () => {
    expect(tokenOk(TOKEN, TOKEN)).toBe(true); expect(tokenOk('x', TOKEN)).toBe(false); expect(tokenOk(TOKEN, '')).toBe(false);
  });
  it('sin token o con token malo: 401 y no guarda nada', async () => {
    expect((await api('/_api/check', {}, 'malo')).status).toBe(401);
    expect((await fetch(`${base}/_api/check`)).status).toBe(401);
    expect((await api('/_api/mi-serie/blob/' + sha('A'), { method: 'PUT', body: 'A' }, 'malo')).status).toBe(401);
    expect(fs.existsSync(path.join(data, 'mi-serie', sha('A')))).toBe(false);
    expect((await api('/_api/check')).status).toBe(200);
  });
  it('rechaza ids y huellas raras y rutas con «..» o «%»', async () => {
    expect((await api('/_api/..%2f..%2fetc/missing', { method: 'POST', body: '{"sha1":[]}' })).status).toBe(400);
    expect((await api('/_api/Mi_Serie/missing', { method: 'POST', body: '{"sha1":[]}' })).status).toBe(400);
    expect((await api('/_api/mi-serie/blob/nohash', { method: 'PUT', body: 'A' })).status).toBe(400);
    expect((await fetch(`${base}/mi-serie/%2e%2e%2fsecret`)).status).toBe(400);
    expect((await fetch(`${base}/mi-serie/server.mjs`)).status).toBe(404);
    expect((await fetch(`${base}/mi-serie/manifest.json`, { method: 'DELETE' })).status).toBe(405);
  });
  it('guarda por huella: si el contenido no da ese sha1, se rechaza', async () => {
    expect((await api(`/_api/mi-serie/blob/${sha('otra cosa')}`, { method: 'PUT', body: 'A' })).status).toBe(400);
    expect((await api(`/_api/mi-serie/blob/${sha('A')}`, { method: 'PUT', body: 'A' })).status).toBe(200);
    const r = await fetch(`${base}/mi-serie/${sha('A')}`);
    expect(await r.text()).toBe('A'); expect(r.headers.get('cache-control')).toContain('immutable');
    const miss = await (await api('/_api/mi-serie/missing', { method: 'POST', body: JSON.stringify({ sha1: [sha('A'), sha('B')] }) })).json();
    expect(miss).toEqual({ missing: [sha('B')] });
  });
  it('limita el tamaño (413)', async () => {
    const big = Buffer.alloc(1024 * 1024 + 10, 1);
    expect((await api(`/_api/mi-serie/blob/${sha(big)}`, { method: 'PUT', body: big })).status).toBe(413);
    expect(fs.readdirSync(path.join(data, 'mi-serie')).filter(n => n.startsWith('.up-'))).toEqual([]);
  });
  it('el manifiesto no se acepta si le faltan archivos', async () => {
    const m = { format: 1, packVersion: '1.0.0', packJson: { sha1: sha('P'), size: 1 }, files: [{ path: 'mods/a.jar', sha1: sha('A'), size: 1 }] };
    const r = await api('/_api/mi-serie/manifest', { method: 'PUT', body: JSON.stringify(m) });
    expect(r.status).toBe(409); expect((await r.json()).missing).toEqual([sha('P')]);
    expect((await fetch(`${base}/mi-serie/manifest.json`)).status).toBe(404);
  });
});

describe('novedades al momento (news.json)', () => {
  const item = { id: 'a1', title: 'test', text: 'hola', at: 1000, hidden: false, until: null };
  it('valida el formato', () => {
    expect(newsProblem({ format: 1, news: [item] })).toBeNull();
    expect(newsProblem({ format: 1, news: [] })).toBeNull();
    expect(newsProblem({ format: 2, news: [] })).toBe('format');
    expect(newsProblem({ format: 1, news: [{ ...item, title: '' }] })).toBe('news');
    expect(newsProblem({ format: 1, news: [{ ...item, until: 'mañana' }] })).toBe('news');
    expect(newsProblem({ format: 1, news: Array.from({ length: 51 }, (_, i) => ({ ...item, id: `n${i}` })) })).toBe('news');
  });
  it('sin token 401; JSON malo 400; muy grande 413; nada queda guardado', async () => {
    expect((await api('/_api/mi-serie/news', { method: 'PUT', body: JSON.stringify({ format: 1, news: [item] }) }, 'malo')).status).toBe(401);
    expect((await api('/_api/mi-serie/news', { method: 'PUT', body: '{no' })).status).toBe(400);
    expect((await api('/_api/mi-serie/news', { method: 'PUT', body: JSON.stringify({ format: 1, news: [{ ...item, id: '' }] }) })).status).toBe(400);
    expect((await api('/_api/mi-serie/news', { method: 'PUT', body: 'x'.repeat(MAX_NEWS_BYTES + 1) })).status).toBe(413);
    expect((await api('/_api/Mi_Serie/news', { method: 'PUT', body: JSON.stringify({ format: 1, news: [] }) })).status).toBe(400);
    expect((await fetch(`${base}/mi-serie/news.json`)).status).toBe(404);
  });
  it('Builder sube news.json y el launcher la lee de la carpeta del manifiesto (sin caché, solo campos conocidos)', async () => {
    const updateUrl = `${base}/serie-news/manifest.json`;
    expect(await fetchNews(updateUrl)).toBeNull();   // aún no hay: el launcher usa las del pack
    await uploadNews({ base, packId: 'serie-news', token: TOKEN, news: [item, { ...item, id: 'b2', title: 'oculta', hidden: true }] });
    const r = await fetch(`${base}/serie-news/news.json`);
    expect(r.headers.get('cache-control')).toBe('no-cache');
    const got = await fetchNews(updateUrl);
    expect(got?.map(n => n.id)).toEqual(['a1', 'b2']);
    expect(visibleNews(got!).map(n => n.id)).toEqual(['a1']);
    // Borrar todas: la lista vacía también se publica (el launcher deja de mostrarlas).
    await uploadNews({ base, packId: 'serie-news', token: TOKEN, news: [] });
    expect(await fetchNews(updateUrl)).toEqual([]);
    expect(fs.readdirSync(path.join(data, 'serie-news')).filter(n => n.startsWith('.news-'))).toEqual([]);
  });
  it('token malo: error de token (no se reintenta en silencio)', async () => {
    await expect(uploadNews({ base, packId: 'serie-news', token: 'y'.repeat(40), news: [] })).rejects.toThrow('vps.err.token');
  });
});

describe('vuelta completa: Builder sube al VPS y el launcher se actualiza', () => {
  it('sube solo lo nuevo en la segunda versión y el launcher baja solo lo cambiado', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-e2e-'));
    const writePack = (dir: string, v: string, files: Record<string, string>) => {
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      for (const [k, x] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), x); }
      const pack = { schema: 1, id: 'serie-e2e', name: 'E2E', packVersion: v, minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 },
        updateUrl: `${base}/serie-e2e/manifest.json` };
      fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack)); return parsePack(pack);
    };
    const src = path.join(root, 'src'); const out = path.join(root, 'update');
    const v1 = writePack(src, '1.0.0', { 'mods/a.jar': 'A1', 'mods/b.jar': 'B1' });
    await buildUpdateFolder(src, out);
    const first = await uploadUpdate({ base, packId: 'serie-e2e', token: TOKEN, dir: out });
    expect(first.uploaded).toBe(3);
    // El jugador tiene la 1.0.0 instalada.
    const payload = path.join(root, '.payload'); fs.cpSync(src, payload, { recursive: true });

    writePack(src, '1.0.1', { 'mods/a.jar': 'A1', 'mods/b.jar': 'B2', 'mods/c.jar': 'C' });
    await buildUpdateFolder(src, out);
    const second = await uploadUpdate({ base, packId: 'serie-e2e', token: TOKEN, dir: out });
    expect(second).toMatchObject({ uploaded: 3, skipped: 1 });   // b.jar nuevo, c.jar, pack.json; a.jar ya estaba

    const next = await applyUpdate(v1, payload);
    expect(next?.packVersion).toBe('1.0.1');
    expect(fs.readFileSync(path.join(payload, 'mods/b.jar'), 'utf8')).toBe('B2');
    expect(fs.readFileSync(path.join(payload, 'mods/c.jar'), 'utf8')).toBe('C');
    expect((await fetch(`${base}/serie-e2e/manifest.json`)).headers.get('cache-control')).toBe('no-cache');
  });
});
