// servers.dat (lista de servidores de Minecraft Java): NBT sin comprimir con una lista «servers» de {name, ip}.
// Lector/escritor NBT mínimo que conserva todo lo que ya había (íconos, ajustes de cada servidor).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export type Tag =
  | { type: 1 | 2 | 3 | 5 | 6; value: number } | { type: 4; value: bigint } | { type: 8; value: string }
  | { type: 7; value: Buffer } | { type: 11; value: number[] } | { type: 12; value: bigint[] }
  | { type: 9; of: number; value: Tag[] } | { type: 10; value: Map<string, Tag> };

class Reader {
  at = 0; constructor(private b: Buffer) {}
  u8() { return this.b.readUInt8(this.at++); }
  i16() { const v = this.b.readInt16BE(this.at); this.at += 2; return v; }
  i32() { const v = this.b.readInt32BE(this.at); this.at += 4; return v; }
  str() { const n = this.b.readUInt16BE(this.at); this.at += 2; const s = this.b.toString('utf8', this.at, this.at + n); this.at += n; return s; }
  tag(type: number): Tag {
    const b = this.b;
    switch (type) {
      case 1: return { type, value: b.readInt8(this.at++) };
      case 2: return { type, value: this.i16() };
      case 3: return { type, value: this.i32() };
      case 4: { const value = b.readBigInt64BE(this.at); this.at += 8; return { type, value }; }
      case 5: { const value = b.readFloatBE(this.at); this.at += 4; return { type, value }; }
      case 6: { const value = b.readDoubleBE(this.at); this.at += 8; return { type, value }; }
      case 7: { const n = this.i32(); const value = Buffer.from(b.subarray(this.at, this.at + n)); this.at += n; return { type, value }; }
      case 8: return { type, value: this.str() };
      case 9: { const of = this.u8(); const n = this.i32(); return { type, of, value: Array.from({ length: Math.max(0, n) }, () => this.tag(of)) }; }
      case 10: { const value = new Map<string, Tag>(); for (;;) { const t = this.u8(); if (t === 0) break; const k = this.str(); value.set(k, this.tag(t)); } return { type, value }; }
      case 11: { const n = this.i32(); return { type, value: Array.from({ length: n }, () => this.i32()) }; }
      case 12: { const n = this.i32(); return { type, value: Array.from({ length: n }, () => { const v = b.readBigInt64BE(this.at); this.at += 8; return v; }) }; }
      default: throw new Error(`NBT: tipo ${type} desconocido`);
    }
  }
}

const str = (s: string) => { const b = Buffer.from(s, 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); };
const num = (n: number, size: 1 | 2 | 4, w: (b: Buffer) => void) => { const b = Buffer.alloc(size); w(b); return b; };
function write(t: Tag): Buffer {
  switch (t.type) {
    case 1: return num(t.value, 1, b => b.writeInt8(t.value));
    case 2: return num(t.value, 2, b => b.writeInt16BE(t.value));
    case 3: return num(t.value, 4, b => b.writeInt32BE(t.value));
    case 4: { const b = Buffer.alloc(8); b.writeBigInt64BE(t.value); return b; }
    case 5: { const b = Buffer.alloc(4); b.writeFloatBE(t.value); return b; }
    case 6: { const b = Buffer.alloc(8); b.writeDoubleBE(t.value); return b; }
    case 7: return Buffer.concat([num(0, 4, b => b.writeInt32BE(t.value.length)), t.value]);
    case 8: return str(t.value);
    case 9: return Buffer.concat([Buffer.from([t.of]), num(0, 4, b => b.writeInt32BE(t.value.length)), ...t.value.map(write)]);
    case 10: return Buffer.concat([...[...t.value].flatMap(([k, v]) => [Buffer.from([v.type]), str(k), write(v)]), Buffer.from([0])]);
    case 11: return Buffer.concat([num(0, 4, b => b.writeInt32BE(t.value.length)), ...t.value.map(v => num(v, 4, b => b.writeInt32BE(v)))]);
    case 12: return Buffer.concat([num(0, 4, b => b.writeInt32BE(t.value.length)), ...t.value.map(v => { const b = Buffer.alloc(8); b.writeBigInt64BE(v); return b; })]);
  }
}

/** Lee un archivo NBT (raíz compuesta). Acepta también NBT comprimido con gzip. */
export function readNbt(buf: Buffer): { name: string; root: Map<string, Tag> } {
  const b = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
  const r = new Reader(b); if (r.u8() !== 10) throw new Error('NBT: la raíz no es compuesta');
  const name = r.str(); const root = r.tag(10) as Extract<Tag, { type: 10 }>;
  return { name, root: root.value };
}
export const writeNbt = (name: string, root: Map<string, Tag>) => Buffer.concat([Buffer.from([10]), str(name), write({ type: 10, value: root })]);

/** Servidores guardados (nombre e IP) de un servers.dat. */
export function listServers(buf: Buffer): { name: string; ip: string }[] {
  const list = readNbt(buf).root.get('servers');
  if (list?.type !== 9) return [];
  return list.value.flatMap(s => s.type === 10 ? [{ name: (s.value.get('name') as any)?.value ?? '', ip: (s.value.get('ip') as any)?.value ?? '' }] : []);
}

/** Agrega el servidor al principio de la lista si no estaba (por IP). null = archivo nuevo. Devuelve el archivo y si cambió. */
export function addServer(existing: Buffer | null, entry: { name: string; ip: string }): { buf: Buffer; added: boolean } {
  let name = ''; let root = new Map<string, Tag>();
  if (existing?.length) ({ name, root } = readNbt(existing));
  const cur = root.get('servers');
  const list: Tag[] = cur?.type === 9 && (cur.of === 10 || cur.value.length === 0) ? cur.value : [];
  const same = (t: Tag) => t.type === 10 && String((t.value.get('ip') as any)?.value ?? '').toLowerCase() === entry.ip.toLowerCase();
  if (list.some(same)) return { buf: existing!, added: false };
  const item: Tag = { type: 10, value: new Map<string, Tag>([['name', { type: 8, value: entry.name.slice(0, 60) }], ['ip', { type: 8, value: entry.ip }]]) };
  root.set('servers', { type: 9, of: 10, value: [item, ...list] });
  return { buf: writeNbt(name, root), added: true };
}

/** Escribe el servidor en <gameDir>/servers.dat (sin tocar los que ya tiene el jugador). Nunca lanza: devuelve si cambió. */
export function ensureServerListed(gameDir: string, entry: { name: string; ip: string }): boolean {
  const file = path.join(gameDir, 'servers.dat');
  try {
    const old = fs.existsSync(file) ? fs.readFileSync(file) : null;
    const r = addServer(old, entry); if (!r.added) return false;
    fs.mkdirSync(gameDir, { recursive: true }); fs.writeFileSync(file, r.buf); return true;
  } catch { return false; }
}
