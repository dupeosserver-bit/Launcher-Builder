import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { appendPayload, readPayload, extractPayload, readPayloadPackJson, payloadHash } from '../../src/payload/payload';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lp payload ñ-'));

describe('payload', () => {
  it('ida y vuelta: anexar y extraer', () => {
    const d = tmp();
    const exe = path.join(d, 'template.exe'); fs.writeFileSync(exe, Buffer.from('MZfake-exe'));
    const pack = path.join(d, 'pack'); fs.mkdirSync(path.join(pack, 'mods'), { recursive: true });
    fs.writeFileSync(path.join(pack, 'pack.json'), '{"id":"x"}');
    fs.writeFileSync(path.join(pack, 'mods', 'a.jar'), 'jar');
    const out = path.join(d, 'MiSerie.exe');
    appendPayload(exe, pack, out);
    expect(fs.readFileSync(out).subarray(0, 10).toString()).toBe('MZfake-exe');
    const dest = path.join(d, 'out'); extractPayload(readPayload(out)!, dest);
    expect(fs.readFileSync(path.join(dest, 'mods', 'a.jar'), 'utf8')).toBe('jar');
  });
  it('devuelve null sin payload', () => {
    const d = tmp(); const exe = path.join(d, 'a.exe'); fs.writeFileSync(exe, 'MZ' + 'x'.repeat(100));
    expect(readPayload(exe)).toBeNull();
  });
  it('rechaza entradas con ../ en el zip', () => {
    const bad = new AdmZip(); bad.addFile('x.txt', Buffer.from('2'));
    bad.getEntries()[0].entryName = '../evil.txt';
    expect(() => extractPayload(bad.toBuffer(), tmp())).toThrow(/insegura/);
  });
});

describe('payload sin descomprimir', () => {
  const zipOf = (files: Record<string, string>) => { const z = new AdmZip(); for (const [n, c] of Object.entries(files)) z.addFile(n, Buffer.from(c)); return z.toBuffer(); };
  it('lee solo pack.json del zip', () => {
    expect(readPayloadPackJson(zipOf({ 'pack.json': '{"id":"x","v":2}', 'mods/a.jar': 'jar' }))).toEqual({ id: 'x', v: 2 });
  });
  it('falla claro si el zip no trae pack.json', () => {
    expect(() => readPayloadPackJson(zipOf({ 'mods/a.jar': 'jar' }))).toThrow(/pack.json/);
  });
  it('la huella cambia solo si cambia el contenido', () => {
    const a = Buffer.from('mismo'); expect(payloadHash(a)).toBe(payloadHash(Buffer.from('mismo')));
    expect(payloadHash(a)).not.toBe(payloadHash(Buffer.from('otro'))); expect(payloadHash(a)).toMatch(/^[0-9a-f]{64}$/);
  });
});
