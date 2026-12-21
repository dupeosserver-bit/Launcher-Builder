import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import crypto from 'node:crypto';
import { downloadFile, ChecksumError } from '../../src/download/download';

const body = Buffer.from('contenido del mod');
const good = crypto.createHash('sha1').update(body).digest('hex');
let hits = 0; let server: http.Server; let base = '';
beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits++;
    if (req.url === '/flaky' && hits % 2 === 1) { res.destroy(); return; }
    res.end(body);
  });
  await new Promise<void>(r => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());
const dest = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'José dl-')), 'mods', 'a.jar');

describe('downloadFile', () => {
  it('descarga y verifica sha1', async () => {
    const d = dest(); await downloadFile(`${base}/ok`, d, good);
    expect(fs.readFileSync(d)).toEqual(body);
    expect(fs.existsSync(d + '.part')).toBe(false);
  });
  it('reintenta tras conexión cortada', async () => {
    hits = 0; const d = dest(); await downloadFile(`${base}/flaky`, d, good, { retries: 2 });
    expect(fs.existsSync(d)).toBe(true);
  });
  it('sha1 incorrecto: 3 intentos y ChecksumError, sin archivo final ni .part', async () => {
    hits = 0; const d = dest();
    await expect(downloadFile(`${base}/ok`, d, 'f'.repeat(40), { retries: 2 })).rejects.toBeInstanceOf(ChecksumError);
    expect(hits).toBe(3);
    expect(fs.existsSync(d)).toBe(false); expect(fs.existsSync(d + '.part')).toBe(false);
  });
  it('no descarga si ya existe con sha1 correcto', async () => {
    const d = dest(); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, body);
    hits = 0; await downloadFile(`${base}/ok`, d, good); expect(hits).toBe(0);
  });
});
