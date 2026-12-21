import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { uploadUpdate, normalizeServerBase, serverUrls, checkServer, UploadError } from '../../src/update/uploadUpdate';
import { buildUpdateFolder } from '../../src/update/buildUpdate';

const sha = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

/** Carpeta update/ real de un pack con 3 archivos (uno vacío) y su pack.json. */
async function updateDir() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upl-'));
  const pack = path.join(root, 'pack'); const out = path.join(root, 'update');
  fs.mkdirSync(path.join(pack, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(pack, 'mods/a.jar'), 'A'); fs.writeFileSync(path.join(pack, 'mods/b.jar'), 'B'); fs.writeFileSync(path.join(pack, 'mods/vacio.txt'), '');
  fs.writeFileSync(path.join(pack, 'pack.json'), JSON.stringify({ schema: 1, id: 'mi-serie', name: 'Mi Serie', packVersion: '1.0.1', minecraft: '1.20.1',
    loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 } }));
  const m = await buildUpdateFolder(pack, out);
  return { out, m };
}

/** fetch falso: el servidor «ya tiene» las huellas de `have`; anota cada petición. */
function fakeServer(have: string[], opts: { failFirst?: number; status?: number } = {}) {
  const calls: { method: string; url: string; auth: string; body?: any }[] = []; let fails = opts.failFirst ?? 0;
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? 'GET', url, auth: (init.headers as any)?.authorization, body: init.body });
    if (opts.status) return new Response('x', { status: opts.status });
    if (fails > 0) { fails--; return new Response('busy', { status: 503 }); }
    if (url.endsWith('/missing')) { const j = JSON.parse(String(init.body)); return Response.json({ missing: j.sha1.filter((s: string) => !have.includes(s)) }); }
    return Response.json({ ok: true });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('subir actualización al servidor propio', () => {
  it('normaliza la URL base: solo https (o local) y sin «/» final', () => {
    expect(normalizeServerBase('https://updates.mexicanland.org/')).toBe('https://updates.mexicanland.org');
    expect(normalizeServerBase('http://updates.mexicanland.org')).toBeNull();
    expect(normalizeServerBase('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(normalizeServerBase('https://u:p@x.org')).toBeNull();
    expect(normalizeServerBase('nada')).toBeNull();
    expect(serverUrls('https://x.org', 'mi-serie')).toEqual({ manifest: 'https://x.org/mi-serie/manifest.json', api: 'https://x.org/_api/mi-serie' });
  });

  it('sube solo las huellas que faltan y el manifiesto al final, con el token', async () => {
    const { out, m } = await updateDir();
    const a = m.files.find(f => f.path === 'mods/a.jar')!.sha1;
    const { f, calls } = fakeServer([a]);
    const prog: number[] = [];
    const r = await uploadUpdate({ base: 'https://x.org/', packId: 'mi-serie', token: 'secreto', dir: out, fetch: f, onProgress: d => prog.push(d) });
    expect(r).toEqual({ uploaded: 2, skipped: 1, manifestUrl: 'https://x.org/mi-serie/manifest.json' });
    // El vacío no se pide nunca (no tiene blob); a.jar ya estaba; b.jar y pack.json sí suben.
    const asked = JSON.parse(String(calls[0].body)).sha1 as string[];
    expect(asked).not.toContain(sha('')); expect(asked).toHaveLength(3);
    const puts = calls.filter(c => c.method === 'PUT').map(c => c.url);
    expect(puts.slice(0, -1).sort()).toEqual([`https://x.org/_api/mi-serie/blob/${sha('B')}`, `https://x.org/_api/mi-serie/blob/${m.packJson.sha1}`].sort());
    expect(puts.at(-1)).toBe('https://x.org/_api/mi-serie/manifest');
    expect(calls.every(c => c.auth === 'Bearer secreto')).toBe(true);
    expect(prog.at(-1)).toBe(3);
  });

  it('reintenta si el servidor falla un momento', async () => {
    const { out } = await updateDir();
    const { f, calls } = fakeServer([], { failFirst: 2 });
    const r = await uploadUpdate({ base: 'https://x.org', packId: 'mi-serie', token: 't', dir: out, fetch: f, sleep: async () => {} });
    expect(r.uploaded).toBe(3); expect(calls.length).toBe(2 + 1 + 3 + 1);
  });

  it('token rechazado: error claro y sin reintentos', async () => {
    const { out } = await updateDir();
    const { f, calls } = fakeServer([], { status: 401 });
    await expect(uploadUpdate({ base: 'https://x.org', packId: 'mi-serie', token: 'malo', dir: out, fetch: f, sleep: async () => {} }))
      .rejects.toMatchObject({ code: 'vps.err.token' });
    expect(calls).toHaveLength(1);
  });

  it('sin token, con id raro o URL http no sube nada', async () => {
    const { out } = await updateDir(); const { f, calls } = fakeServer([]);
    await expect(uploadUpdate({ base: 'https://x.org', packId: 'mi-serie', token: ' ', dir: out, fetch: f })).rejects.toBeInstanceOf(UploadError);
    await expect(uploadUpdate({ base: 'https://x.org', packId: '../etc', token: 't', dir: out, fetch: f })).rejects.toMatchObject({ code: 'vps.err.packId' });
    await expect(uploadUpdate({ base: 'http://x.org', packId: 'mi-serie', token: 't', dir: out, fetch: f })).rejects.toMatchObject({ code: 'vps.err.url' });
    expect(calls).toHaveLength(0);
  });

  it('checkServer distingue token malo de servidor caído', async () => {
    expect(await checkServer('https://x.org', 't', fakeServer([]).f)).toBe('ok');
    expect(await checkServer('https://x.org', 't', fakeServer([], { status: 403 }).f)).toBe('token');
    expect(await checkServer('https://x.org', 't', (async () => { throw new Error('caído'); }) as any)).toBe('noAnswer');
    expect(await checkServer('ftp://x', 't')).toBe('url');
  });
});
