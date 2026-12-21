import fs from 'node:fs'; import path from 'node:path';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { safeJoin } from '../fsutil/safePath';

const MAGIC = 'LPBK'; const FORMAT = 1; const TRAILER = 16;
export class NoPayloadError extends Error { constructor() { super('Este launcher no contiene un pack'); } }

export function appendPayload(exePath: string, packDir: string, outPath: string): void {
  const exe = fs.readFileSync(exePath);
  const zip = new AdmZip(); zip.addLocalFolder(packDir);
  const t = Buffer.alloc(TRAILER);
  t.write(MAGIC, 0, 'ascii'); t.writeUInt32LE(FORMAT, 4); t.writeBigUInt64LE(BigInt(exe.length), 8);
  fs.writeFileSync(outPath, Buffer.concat([exe, zip.toBuffer(), t]));
}

export function readPayload(exePath: string): Buffer | null {
  const fd = fs.openSync(exePath, 'r');
  try {
    const size = fs.fstatSync(fd).size; if (size < TRAILER) return null;
    const t = Buffer.alloc(TRAILER); fs.readSync(fd, t, 0, TRAILER, size - TRAILER);
    if (t.subarray(0, 4).toString('ascii') !== MAGIC || t.readUInt32LE(4) !== FORMAT) return null;
    const off = Number(t.readBigUInt64LE(8)); const len = size - TRAILER - off;
    if (off <= 0 || len <= 0) return null;
    const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, off); return b;
  } finally { fs.closeSync(fd); }
}

export function extractPayload(zip: Buffer, destDir: string): void {
  for (const e of new AdmZip(zip).getEntries()) {
    const target = safeJoin(destDir, e.entryName);
    if (e.isDirectory) { fs.mkdirSync(target, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, e.getData());
  }
}

/** Solo el pack.json del zip, sin descomprimir lo demás (rápido aunque el pack pese cientos de MB). */
export function readPayloadPackJson(zip: Buffer): unknown {
  const e = new AdmZip(zip).getEntry('pack.json'); if (!e) throw new Error('El pack no tiene pack.json');
  return JSON.parse(e.getData().toString('utf8'));
}

/** Huella del zip incrustado: si no cambió desde la última vez, no hace falta volver a descomprimirlo. */
export function payloadHash(zip: Buffer): string {
  return createHash('sha256').update(zip).digest('hex');
}
