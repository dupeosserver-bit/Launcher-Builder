// Estado de un servidor de Minecraft Java («Server List Ping», lo mismo que hace la lista de servidores del juego).
// Solo pregunta el estado: no inicia sesión ni manda nada más. Lo usan el Builder (Inicio) y el launcher del jugador.
import net from 'node:net';
import { promises as dns } from 'node:dns';

/** names: quiénes están (players.sample); null = el servidor no da la lista (o la esconde). */
export type ServerStatus = { online: true; players: number; max: number; names: string[] | null; version?: string; motd?: string; ms: number } | { online: false; error: string };

/** Nombres de jugadores del ping: solo nombres válidos de Minecraft (los servidores que esconden la lista mandan
 *  «Anonymous Player» o textos de colores, que no cuentan). Sin `sample` → null. */
export function sampleNames(j: any): string[] | null {
  const s = j?.players?.sample;
  if (!Array.isArray(s)) return null;
  const names = s.map((p: any) => String(p?.name ?? '').replace(/§./g, '').trim()).filter((n: string) => /^[A-Za-z0-9_]{2,16}$/.test(n));
  return names.length || !s.length ? [...new Set<string>(names)].slice(0, 100) : null;
}

const varInt = (n: number): Buffer => { const out: number[] = []; let v = n >>> 0;
  do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v); return Buffer.from(out); };
const str = (s: string) => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([varInt(b.length), b]); };
const packet = (id: number, body: Buffer) => { const p = Buffer.concat([varInt(id), body]); return Buffer.concat([varInt(p.length), p]); };
/** Lee un VarInt; null si faltan bytes. */
export function readVarInt(buf: Buffer, at = 0): { value: number; size: number } | null {
  let value = 0, size = 0;
  for (;;) { if (at + size >= buf.length) return null; const b = buf[at + size]; value |= (b & 0x7f) << (7 * size); size++;
    if (!(b & 0x80)) return { value, size }; if (size > 5) throw new Error('VarInt demasiado largo'); }
}
/** «play.mi-servidor.net», «mi-servidor.net:25570» o «1.2.3.4». */
export function parseAddress(addr: string): { host: string; port: number | null } {
  const a = addr.trim(); const m = /^\[?([^\]]+?)\]?(?::(\d{1,5}))?$/.exec(a);
  if (!m || !m[1] || /\s|\//.test(m[1])) throw new Error('Dirección de servidor no válida');
  return { host: m[1], port: m[2] ? Number(m[2]) : null };
}
const motdText = (d: any): string => typeof d === 'string' ? d : !d ? '' : `${d.text ?? ''}${Array.isArray(d.extra) ? d.extra.map(motdText).join('') : ''}`;

export async function pingServer(address: string, timeoutMs = 5000): Promise<ServerStatus> {
  let host: string, port: number | null;
  try { ({ host, port } = parseAddress(address)); } catch (e: any) { return { online: false, error: e.message }; }
  // Sin puerto: el registro SRV _minecraft._tcp (como hace el juego) o el 25565.
  if (port == null) { try { const [srv] = await dns.resolveSrv(`_minecraft._tcp.${host}`); if (srv) { host = srv.name; port = srv.port; } } catch { /* sin SRV */ } }
  const p = port ?? 25565; const t0 = Date.now();
  return new Promise(resolve => {
    let buf = Buffer.alloc(0); let done = false;
    const end = (r: ServerStatus) => { if (done) return; done = true; sock.destroy(); resolve(r); };
    const sock = net.connect({ host, port: p });
    sock.setTimeout(timeoutMs, () => end({ online: false, error: 'Sin respuesta' }));
    sock.on('error', e => end({ online: false, error: (e as any).code ?? e.message }));
    sock.on('connect', () => {
      const hs = Buffer.concat([varInt(767), str(host), Buffer.from([p >> 8, p & 0xff]), varInt(1)]);
      sock.write(Buffer.concat([packet(0x00, hs), packet(0x00, Buffer.alloc(0))]));
    });
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      try {
        const len = readVarInt(buf); if (!len || buf.length < len.size + len.value) return;
        const id = readVarInt(buf, len.size)!; const sl = readVarInt(buf, len.size + id.size)!;
        const start = len.size + id.size + sl.size; const j = JSON.parse(buf.subarray(start, start + sl.value).toString('utf8'));
        end({ online: true, players: Number(j.players?.online ?? 0), max: Number(j.players?.max ?? 0), names: sampleNames(j), version: j.version?.name, motd: motdText(j.description).slice(0, 200), ms: Date.now() - t0 });
      } catch { end({ online: false, error: 'Respuesta rara del servidor' }); }
    });
  });
}
