import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto';
import { compareVersions, choosePayload, diffFiles, blobUrl } from '../../src/update/manifest';
import { buildUpdateFolder } from '../../src/update/buildUpdate';
import { applyUpdate, updateErrorReason } from '../../src/update/applyUpdate';
import { parsePack } from '../../src/pack/schema';

const sha = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

describe('manifiesto', () => {
  it('compareVersions y choosePayload', () => {
    expect(compareVersions('1.0.10', '1.0.9')).toBeGreaterThan(0); expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.9.0', '1.0.0')).toBeLessThan(0);
    // Distinto número de segmentos: los que faltan valen 0.
    expect(compareVersions('1.0', '1.0.0')).toBe(0); expect(compareVersions('1.0.1.2', '1.0.1')).toBeGreaterThan(0);
    expect(compareVersions('2.0', '1.9.9.9')).toBeGreaterThan(0); expect(compareVersions('0.1.0', '0.0.9')).toBeGreaterThan(0);
    expect(compareVersions('1.2', '1.10')).toBeLessThan(0);
    expect(choosePayload('1.0.0', '1.0.1')).toBe('current');
    expect(choosePayload('1.1.0', '1.0.1')).toBe('embedded');
    expect(choosePayload('1.0.0', '1.0.0')).toBe('current');
  });
  it('diffFiles reutiliza lo igual y baja lo distinto', () => {
    const r = diffFiles({ 'mods/a.jar': 'a'.repeat(40), 'mods/b.jar': 'b'.repeat(40) },
      [{ path: 'mods/a.jar', sha1: 'a'.repeat(40), size: 1 }, { path: 'mods/b.jar', sha1: 'c'.repeat(40), size: 1 }, { path: 'mods/n.jar', sha1: 'd'.repeat(40), size: 1 }]);
    expect(r.reuse.map(f => f.path)).toEqual(['mods/a.jar']); expect(r.download.map(f => f.path)).toEqual(['mods/b.jar', 'mods/n.jar']);
  });
  it('updateErrorReason da el código real (fetch solo dice «fetch failed»)', () => {
    const dns = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo ENOTFOUND updates.x.org'), { code: 'ENOTFOUND' }) });
    expect(updateErrorReason(dns)).toBe('ENOTFOUND');
    expect(updateErrorReason(Object.assign(new Error('x'), { name: 'TimeoutError' }))).toBe('TIMEOUT');
    expect(updateErrorReason(new Error('No se pudo comprobar actualizaciones (HTTP 404)'))).toBe('No se pudo comprobar actualizaciones (HTTP 404)');
  });
  it('blobUrl resuelve junto al manifiesto (GitHub Releases)', () => {
    expect(blobUrl('https://github.com/u/r/releases/latest/download/manifest.json', 'ab')).toBe('https://github.com/u/r/releases/latest/download/ab');
  });
});

describe('buildUpdateFolder + applyUpdate (servidor local)', () => {
  let server: http.Server; let served: string; let base: string; const hits: string[] = [];
  beforeAll(async () => {
    served = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-srv-'));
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

  const writePack = (dir: string, version: string, files: Record<string, string>, id = 'mi-serie') => {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    for (const [k, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), v); }
    const pack = { schema: 1, id, name: 'Mi Serie', packVersion: version, minecraft: '1.20.1', loader: { type: 'forge', version: '47.3.0' },
      memory: { minMb: 1024, maxMb: 2048 }, updateUrl: `${base}/manifest.json`,
      mods: Object.keys(files).filter(k => k.startsWith('mods/')).map(k => ({ source: 'embedded', file: k, sha1: sha(files[k]) })) };
    fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack)); return parsePack(pack);
  };

  it('baja solo lo cambiado, borra lo quitado y no repite si ya está al día', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload');
    const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A', 'mods/b.jar': 'B', 'mods/d.jar': 'D' });
    writePack(path.join(root, 'src'), '1.0.1', { 'mods/a.jar': 'A', 'mods/b.jar': 'B2', 'mods/c.jar': 'C', 'overrides/config/x.toml': 'x' });
    const m = await buildUpdateFolder(path.join(root, 'src'), served);
    expect(m.packVersion).toBe('1.0.1'); expect(fs.existsSync(path.join(served, 'manifest.json'))).toBe(true);
    hits.length = 0;
    const next = await applyUpdate(v1, payload);
    expect(next!.packVersion).toBe('1.0.1');
    expect(hits).not.toContain(sha('A'));
    expect(hits).toEqual(expect.arrayContaining(['manifest.json', sha('B2'), sha('C'), sha('x'), m.packJson.sha1]));
    expect(fs.readFileSync(path.join(payload, 'mods', 'b.jar'), 'utf8')).toBe('B2');
    expect(fs.existsSync(path.join(payload, 'mods', 'd.jar'))).toBe(false);
    expect(fs.existsSync(payload + '.new')).toBe(false);
    expect(await applyUpdate(next!, payload)).toBeNull();
  });

  it('archivos vacíos: no se publican como blob (GitHub los rechaza) y el launcher los crea sin descargarlos', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-empty-'));
    const payload = path.join(root, '.payload');
    const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A' });
    writePack(path.join(root, 'src'), '1.0.1', { 'mods/a.jar': 'A', 'overrides/config/vacio.toml': '' });
    await buildUpdateFolder(path.join(root, 'src'), served);
    expect(fs.existsSync(path.join(served, sha('')))).toBe(false);
    hits.length = 0;
    const next = await applyUpdate(v1, payload);
    expect(next!.packVersion).toBe('1.0.1');
    expect(hits).not.toContain(sha(''));
    expect(fs.readFileSync(path.join(payload, 'overrides', 'config', 'vacio.toml'), 'utf8')).toBe('');
  });

  it('corte a mitad (blob 404): la versión instalada queda intacta (Review Focus 2)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload'); const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A' });
    writePack(path.join(root, 'src'), '2.0.0', { 'mods/a.jar': 'A3', 'mods/z.jar': 'Z' });
    await buildUpdateFolder(path.join(root, 'src'), served); fs.rmSync(path.join(served, sha('Z')));
    await expect(applyUpdate(v1, payload)).rejects.toThrow();
    expect(JSON.parse(fs.readFileSync(path.join(payload, 'pack.json'), 'utf8')).packVersion).toBe('1.0.0');
    expect(fs.readFileSync(path.join(payload, 'mods', 'a.jar'), 'utf8')).toBe('A');
    expect(fs.existsSync(payload + '.new')).toBe(false);
  });

  it('rechaza una actualización de otro pack (id distinto)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload'); const v1 = writePack(payload, '1.0.0', {});
    writePack(path.join(root, 'src'), '3.0.0', {}, 'otro-pack'); await buildUpdateFolder(path.join(root, 'src'), served);
    await expect(applyUpdate(v1, payload)).rejects.toThrow(/otro pack/);
  });

  it('si falla el cambio de carpeta (antivirus), se restaura la versión instalada', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload'); const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A' });
    writePack(path.join(root, 'src'), '4.0.0', { 'mods/a.jar': 'A4' }); await buildUpdateFolder(path.join(root, 'src'), served);
    const real = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((a: any, b: any) => {
      if (String(a) === payload + '.new') throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return real(a, b); });
    try { await expect(applyUpdate(v1, payload)).rejects.toThrow(/EBUSY/); } finally { spy.mockRestore(); }
    expect(JSON.parse(fs.readFileSync(path.join(payload, 'pack.json'), 'utf8')).packVersion).toBe('1.0.0');
    expect(fs.existsSync(payload + '.old')).toBe(false); expect(fs.existsSync(payload + '.new')).toBe(false);
  });

  it('0.2.38: si el antivirus bloquea la carpeta un momento (EPERM), se reintenta y la actualización se aplica', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload'); const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A' });
    writePack(path.join(root, 'src'), '4.1.0', { 'mods/a.jar': 'A41' }); await buildUpdateFolder(path.join(root, 'src'), served);
    const real = fs.renameSync; let fails = 2;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((a: any, b: any) => {
      if (String(a) === payload + '.new' && fails-- > 0) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(a, b); });
    let next; try { next = await applyUpdate(v1, payload); } finally { spy.mockRestore(); }
    expect(next!.packVersion).toBe('4.1.0');
    expect(fs.readFileSync(path.join(payload, 'mods', 'a.jar'), 'utf8')).toBe('A41');
    expect(fs.existsSync(payload + '.new')).toBe(false);
  });

  it('si solo falla borrar la carpeta vieja, la actualización cuenta como hecha', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload'); const v1 = writePack(payload, '1.0.0', { 'mods/a.jar': 'A' });
    writePack(path.join(root, 'src'), '5.0.0', { 'mods/a.jar': 'A5' }); await buildUpdateFolder(path.join(root, 'src'), served);
    const real = fs.rmSync;
    const spy = vi.spyOn(fs, 'rmSync').mockImplementation((p: any, o: any) => { if (String(p).endsWith('.old') && fs.existsSync(p)) throw new Error('EBUSY'); return real(p, o); });
    let next; try { next = await applyUpdate(v1, payload); } finally { spy.mockRestore(); }
    expect(next!.packVersion).toBe('5.0.0');
    expect(JSON.parse(fs.readFileSync(path.join(payload, 'pack.json'), 'utf8')).packVersion).toBe('5.0.0');
  });

  it('rechaza updateUrl http:// que no sea local (MITM)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    const payload = path.join(root, '.payload'); const v1 = writePack(payload, '1.0.0', {});
    await expect(applyUpdate({ ...v1, updateUrl: 'http://ejemplo.com/manifest.json' }, payload)).rejects.toThrow(/https/);
  });

  it('sin updateUrl no hace nada', async () => {
    const p = parsePack({ schema: 1, id: 'xx', name: 'X', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 } });
    expect(await applyUpdate(p, '/no/existe')).toBeNull();
  });
});
