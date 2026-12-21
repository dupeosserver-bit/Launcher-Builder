// A1: las actualizaciones van firmadas con la llave ed25519 del creador; el launcher con llave rechaza lo demás.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto';
import { buildUpdateFolder } from '../../src/update/buildUpdate';
import { applyUpdate, updateErrorReason } from '../../src/update/applyUpdate';
import { generateSigningKey, signUpdateFolder, signManifest, verifyManifest, publicKeyOf } from '../../src/update/sign';
import { parsePack } from '../../src/pack/schema';

const sha = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

describe('firma del manifiesto', () => {
  const m = { format: 1 as const, packVersion: '1.0.1', packJson: { sha1: 'a'.repeat(40), size: 3 }, files: [{ path: 'mods/a.jar', sha1: 'b'.repeat(40), size: 1 }] };
  const k = generateSigningKey();
  it('firma y comprueba; cualquier cambio, otra llave u otro pack la rompen', () => {
    const s = signManifest(m, 'mi-serie', k.privateKey);
    expect(verifyManifest(s, 'mi-serie', k.publicKey)).toBe(true);
    expect(verifyManifest({ ...s, packVersion: '9.9.9' }, 'mi-serie', k.publicKey)).toBe(false);
    expect(verifyManifest({ ...s, files: [{ path: 'mods/a.jar', sha1: 'c'.repeat(40), size: 1 }] }, 'mi-serie', k.publicKey)).toBe(false);
    expect(verifyManifest(s, 'otro-pack', k.publicKey)).toBe(false);
    expect(verifyManifest(s, 'mi-serie', generateSigningKey().publicKey)).toBe(false);
    expect(verifyManifest(m, 'mi-serie', k.publicKey)).toBe(false);
    expect(publicKeyOf(k.privateKey)).toBe(k.publicKey);
    expect(k.publicKey).toMatch(/^[A-Za-z0-9+/]{43}=$/);
  });
});

describe('applyUpdate con llave (servidor local)', () => {
  let server: http.Server; let served: string; let base: string; const hits: string[] = [];
  beforeAll(async () => {
    served = fs.mkdtempSync(path.join(os.tmpdir(), 'sig-srv-'));
    server = http.createServer((req, res) => {
      const name = decodeURIComponent((req.url ?? '/').split('?')[0].slice(1)); hits.push(name);
      const p = path.join(served, name);
      if (name.includes('..') || !fs.existsSync(p)) { res.statusCode = 404; return res.end(); }
      res.end(fs.readFileSync(p));
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterAll(() => server.close());
  const key = generateSigningKey();

  const writePack = (dir: string, version: string, files: Record<string, string>, updateKey?: string) => {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    for (const [k, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), v); }
    const pack = { schema: 1, id: 'mi-serie', name: 'Mi Serie', packVersion: version, minecraft: '1.20.1', loader: { type: 'forge', version: '47.3.0' },
      memory: { minMb: 1024, maxMb: 2048 }, updateUrl: `${base}/manifest.json`, ...(updateKey ? { updateKey } : {}),
      mods: Object.keys(files).filter(k => k.startsWith('mods/')).map(k => ({ source: 'embedded', file: k, sha1: sha(files[k]) })) };
    fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack)); return parsePack(pack);
  };
  const setup = (name: string, nextKey: string | null = key.publicKey) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `sig-${name}-`)); const payload = path.join(root, '.payload');
    const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A' }, key.publicKey);
    writePack(path.join(root, 'src'), '1.0.1', { 'mods/a.jar': 'A2' }, nextKey ?? undefined);
    return { v1, payload, src: path.join(root, 'src') };
  };

  it('firma buena: actualiza', async () => {
    const { v1, payload, src } = setup('ok');
    await buildUpdateFolder(src, served); signUpdateFolder(served, 'mi-serie', key.privateKey);
    const next = await applyUpdate(v1, payload);
    expect(next!.packVersion).toBe('1.0.1'); expect(next!.updateKey).toBe(key.publicKey);
    expect(fs.readFileSync(path.join(payload, 'mods', 'a.jar'), 'utf8')).toBe('A2');
  });

  it('sin firma: rechaza antes de bajar nada', async () => {
    const { v1, payload, src } = setup('unsigned');
    await buildUpdateFolder(src, served); hits.length = 0;
    const e = await applyUpdate(v1, payload).catch(x => x);
    expect(updateErrorReason(e)).toBe('UNSIGNED');
    expect(hits).toEqual(['manifest.json']);
    expect(fs.readFileSync(path.join(payload, 'mods', 'a.jar'), 'utf8')).toBe('A');
  });

  it('firma de otra llave (token robado): rechaza antes de bajar nada', async () => {
    const { v1, payload, src } = setup('bad');
    await buildUpdateFolder(src, served); signUpdateFolder(served, 'mi-serie', generateSigningKey().privateKey); hits.length = 0;
    const e = await applyUpdate(v1, payload).catch(x => x);
    expect(updateErrorReason(e)).toBe('BAD_SIGNATURE'); expect(hits).toEqual(['manifest.json']);
  });

  it('firma alterada a mano: rechaza', async () => {
    const { v1, payload, src } = setup('tamper');
    await buildUpdateFolder(src, served); signUpdateFolder(served, 'mi-serie', key.privateKey);
    const f = path.join(served, 'manifest.json'); const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    j.files.push({ path: 'mods/malo.jar', sha1: 'e'.repeat(40), size: 5 }); fs.writeFileSync(f, JSON.stringify(j));
    expect(updateErrorReason(await applyUpdate(v1, payload).catch(x => x))).toBe('BAD_SIGNATURE');
  });

  it('un pack.json nuevo que cambia o quita la llave se rechaza y deja la versión instalada', async () => {
    for (const other of [generateSigningKey().publicKey, null]) {
      const { v1, payload, src } = setup('swap', other);
      await buildUpdateFolder(src, served); signUpdateFolder(served, 'mi-serie', key.privateKey);
      expect(updateErrorReason(await applyUpdate(v1, payload).catch(x => x))).toBe('KEY_CHANGED');
      expect(JSON.parse(fs.readFileSync(path.join(payload, 'pack.json'), 'utf8')).packVersion).toBe('1.0.0');
    }
  });

  it('la llave del .exe manda aunque el pack instalado no la tenga', async () => {
    const { v1, payload, src } = setup('trust');
    await buildUpdateFolder(src, served);
    const { updateKey: _k, ...noKey } = v1;
    expect(updateErrorReason(await applyUpdate(noKey, payload, undefined, undefined, { publicKey: key.publicKey }).catch(x => x))).toBe('UNSIGNED');
  });

  it('pack viejo sin llave: sigue actualizando sin firma (como antes)', async () => {
    const { v1, payload, src } = setup('legacy', null);
    await buildUpdateFolder(src, served);
    const { updateKey: _k, ...noKey } = v1;
    expect((await applyUpdate(noKey, payload))!.packVersion).toBe('1.0.1');
  });
});
