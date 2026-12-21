// Servidor de actualizaciones 0.2.22: token por pack (tokens.json), freno de intentos con tope y limpieza,
// y el manifiesto firmado pasa tal cual.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import type { Server } from 'node:http';
// @ts-ignore: módulo JS sin tipos
import { createUpdateServer, createLimiter, hashToken, manifestProblem } from '../../../server/updates/server.mjs';

const GLOBAL = 'g'.repeat(40); const PACK_A = 'a'.repeat(64); const PACK_B = 'b'.repeat(64);
let server: Server; let base = ''; let data = ''; let tokensFile = '';
const check = (p: string, token: string, init: RequestInit = {}) => fetch(`${base}${p}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } }).then(r => r.status);
const missing = (pack: string, token: string) => check(`/_api/${pack}/missing`, token, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sha1: [] }) });

beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-tok-'));
  tokensFile = path.join(data, 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ 'pack-a': hashToken(PACK_A), 'pack-b': hashToken(PACK_B) }));
  server = createUpdateServer({ dataDir: path.join(data, 'data'), token: GLOBAL, tokensFile });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());

describe('token por pack', () => {
  it('cada token solo sirve para su pack; el global sigue valiendo para los packs sin token propio', async () => {
    expect(await missing('pack-a', PACK_A)).toBe(200);
    expect(await missing('pack-b', PACK_A)).toBe(401);   // el token de A no toca B
    expect(await missing('pack-a', GLOBAL)).toBe(401);   // pack con token propio: solo el suyo
    expect(await missing('viejo', GLOBAL)).toBe(200);    // packs existentes: el token de siempre
    expect(await missing('viejo', PACK_A)).toBe(401);
    expect(await check('/_api/check', PACK_B)).toBe(200);
    expect(await check('/_api/check', GLOBAL)).toBe(200);
    expect(await check('/_api/check', 'malo'.repeat(10))).toBe(401);
  });
  it('tokens.json guarda huellas, no tokens', () => {
    expect(fs.readFileSync(tokensFile, 'utf8')).not.toContain(PACK_A);
    expect(hashToken(PACK_A)).toMatch(/^sha256:[a-f0-9]{64}$/);
  });
  it('lee tokens.json de nuevo si cambia (sin reiniciar)', async () => {
    const C = 'c'.repeat(64);
    fs.writeFileSync(tokensFile, JSON.stringify({ 'pack-a': hashToken(PACK_A), 'pack-b': hashToken(PACK_B), 'pack-c': hashToken(C) }));
    const t = new Date(Date.now() + 5000); fs.utimesSync(tokensFile, t, t);
    expect(await missing('pack-c', C)).toBe(200);
  });
});

describe('freno de intentos', () => {
  it('bloquea tras el límite, se limpia al pasar la ventana y no crece sin tope', () => {
    let now = 0; const l = createLimiter({ max: 3, windowMs: 1000, maxEntries: 100, now: () => now });
    for (let i = 0; i < 3; i++) l.failed('1.1.1.1');
    expect(l.blocked('1.1.1.1')).toBe(true); expect(l.blocked('2.2.2.2')).toBe(false);
    now = 1500; expect(l.blocked('1.1.1.1')).toBe(false);
    for (let i = 0; i < 1000; i++) l.failed(`10.0.${i >> 8}.${i & 255}`);
    expect(l.size()).toBeLessThanOrEqual(100);
    now = 5000; l.sweep(); expect(l.size()).toBe(0);
  });
});

describe('manifiesto firmado', () => {
  it('acepta la firma y rechaza una firma con forma rara', () => {
    const m = { format: 1, packVersion: '1.0.1', packJson: { sha1: 'a'.repeat(40), size: 3 }, files: [] };
    expect(manifestProblem({ ...m, signature: { alg: 'ed25519', value: crypto.randomBytes(64).toString('base64') } })).toBeNull();
    expect(manifestProblem({ ...m, signature: { alg: 'rsa', value: 'x' } })).toBe('signature');
  });
});
