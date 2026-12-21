// Dirección del servidor del bloque «Servidor»: validar lo que escribe el creador (IP o dominio y puerto) y saber
// cómo entrar directo desde el launcher (Minecraft Java). Puro: sin red.

/** Forma guardada: «host» o «host:puerto» (lo valida el esquema del diseño). */
export const SERVER_ADDRESS_RE = /^(?=.{1,259}$)[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/;

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export type ServerInput = { ok: true; address: string; host: string; port: number | null } | { ok: false; error: 'empty' | 'host' | 'port' };

const validHost = (h: string) => {
  if (h === 'localhost') return true;
  const ip = IPV4.exec(h);
  if (ip) return ip.slice(1).every(n => Number(n) <= 255 && (n === '0' || !n.startsWith('0')));
  if (/^[\d.]+$/.test(h) || h.length > 253) return false;   // números sueltos que no son una IP
  const parts = h.split('.');
  return parts.length >= 2 && parts.every(p => LABEL.test(p)) && /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(parts[parts.length - 1]);
};

/** «play.ejemplo.com», «1.2.3.4:25565» o host y puerto por separado. El puerto vacío = el del juego (25565 o SRV). */
export function parseServerInput(hostIn: string, portIn: string | number | null = ''): ServerInput {
  let host = hostIn.trim().toLowerCase().replace(/\.$/, ''); let port = String(portIn ?? '').trim();
  if (!host) return { ok: false, error: 'empty' };
  const m = /^(.+):(\d*)$/.exec(host);   // «host:puerto» en la misma casilla
  if (m) { host = m[1]; if (!port) port = m[2]; }
  if (!validHost(host)) return { ok: false, error: 'host' };
  if (port && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)) return { ok: false, error: 'port' };
  const p = port ? Number(port) : null;
  return { ok: true, host, port: p, address: p ? `${host}:${p}` : host };
}

/** Separa una dirección ya guardada en host y puerto (para mostrarla en las casillas). */
export function splitAddress(address: string | undefined): { host: string; port: string } {
  const m = /^(.+?)(?::(\d{1,5}))?$/.exec(address ?? '');
  return { host: m?.[1] ?? '', port: m?.[2] ?? '' };
}

/** ¿La versión tiene Quick Play (--quickPlayMultiplayer)? Llegó en 1.20 (snapshot 23w14a). */
export function hasQuickPlay(mc: string): boolean {
  const snap = /^(\d{2})w(\d{2})[a-z]$/.exec(mc);
  if (snap) return Number(snap[1]) * 100 + Number(snap[2]) >= 2314;
  const v = /^1\.(\d+)/.exec(mc);
  return !!v && Number(v[1]) >= 20;
}
/** ¿Acepta --server/--port? Desde la 1.3 (antes solo queda agregarlo a la lista de servidores). */
const hasServerArg = (mc: string) => { const v = /^1\.(\d+)/.exec(mc); return /^\d{2}w\d{2}[a-z]$/.test(mc) || (!!v && Number(v[1]) >= 3); };

/** Opciones de lanzamiento (@xmcl/core) para entrar directo al servidor; {} si la versión no lo permite. */
export function joinOptions(mc: string, address: string): { quickPlayMultiplayer?: string; server?: { ip: string; port?: number } } {
  const r = parseServerInput(address); if (!r.ok) return {};
  if (hasQuickPlay(mc)) return { quickPlayMultiplayer: r.address };
  if (hasServerArg(mc)) return { server: { ip: r.host, ...(r.port ? { port: r.port } : {}) } };
  return {};
}
