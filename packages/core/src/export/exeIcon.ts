import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(buf: Buffer, crc = 0): number {
  crc = ~crc >>> 0;
  for (let i = 0; i < buf.length; i++) crc = TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return ~crc >>> 0;
}

/** Fin de la última sección PE = inicio del overlay (datos NSIS). */
export function peOverlayStart(exe: Buffer): number {
  const pe = exe.readUInt32LE(0x3c); const nSec = exe.readUInt16LE(pe + 6); const optSize = exe.readUInt16LE(pe + 20);
  let end = 0;
  for (let i = 0; i < nSec; i++) {
    const s = pe + 24 + optSize + 40 * i;
    end = Math.max(end, exe.readUInt32LE(s + 20) + exe.readUInt32LE(s + 16)); // PointerToRawData + SizeOfRawData
  }
  return end;
}

// firstheader de NSIS: flags, 0xDEADBEEF, "NullsoftInst", length_of_header, length_of_all_following_data. Alineado a 512.
export function findNsisHeader(exe: Buffer, from: number) {
  for (let o = Math.ceil(from / 512) * 512; o + 28 <= exe.length; o += 512)
    if (exe.readUInt32LE(o + 4) === 0xdeadbeef && exe.toString('latin1', o + 8, o + 20) === 'NullsoftInst')
      return { offset: o, flags: exe.readUInt32LE(o), length: exe.readUInt32LE(o + 24) };
  return null;
}

// Sin NSIS_CONFIG_CRC_ANAL el CRC cubre [512, crcPos) y vive en crcPos = header + length - 4.
const crcPos = (h: { offset: number; length: number }) => h.offset + h.length - 4;
const NO_CRC = 4;
export function nsisCrcOk(exe: Buffer): boolean {
  const h = findNsisHeader(exe, 0); if (!h) return false; if (h.flags & NO_CRC) return true;
  return crc32(exe.subarray(512, crcPos(h))) === exe.readUInt32LE(crcPos(h));
}
export function fixNsisCrc(exe: Buffer): Buffer {
  const h = findNsisHeader(exe, 0); if (!h || h.flags & NO_CRC) return exe;
  const out = Buffer.from(exe); out.writeUInt32LE(crc32(out.subarray(512, crcPos(h))), crcPos(h)); return out;
}

/** rcedit falla ("Unable to commit changes") con el overlay NSIS: se edita solo la parte PE y se reúne. */
export async function patchExeIcon(exePath: string, icoPath: string, rceditExe: string): Promise<void> {
  const exe = fs.readFileSync(exePath); const start = peOverlayStart(exe);
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-rc-')), 'stub.exe');
  fs.writeFileSync(tmp, exe.subarray(0, start));
  try {
    await promisify(execFile)(rceditExe, [tmp, '--set-icon', icoPath]);
    let pe = fs.readFileSync(tmp);
    if (pe.length % 512) pe = Buffer.concat([pe, Buffer.alloc(512 - (pe.length % 512))]);
    fs.writeFileSync(exePath, fixNsisCrc(Buffer.concat([pe, exe.subarray(start)])));
  } finally { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }
}
