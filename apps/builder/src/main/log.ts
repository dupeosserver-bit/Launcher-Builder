// Registro simple del Builder: <carpeta de datos>/logs/builder.log (al pasar de 512 KB se mueve a builder.1.log).
// Nunca guarda llaves, tokens ni correos, y la carpeta del usuario sale como «~». Sin Electron: testeable.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const MAX_BYTES = 512 * 1024;

/** Quita lo sensible de un texto: carpeta del usuario, correos, JWT y cadenas largas con pinta de llave. */
export function redact(text: string, home = os.homedir()): string {
  let s = text;
  if (home) {
    const esc = home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(esc.replace(/\\\\/g, '[\\\\/]'), 'gi'), '~');
  }
  return s
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .replace(/\beyJ[\w-]+\.[\w-]+(\.[\w-]+)?/g, '[oculto]')
    // Llaves de API y tokens: 16+ caracteres seguidos con letras y números mezclados (CurseForge, Nexus, sb_…,
    // y el token del VPS, que el Builder acepta desde 16).
    .replace(/[A-Za-z0-9_$+/=-]{16,}/g, m => /\d/.test(m) && /[A-Za-z]/.test(m) ? '[oculto]' : m);
}

export type Log = { file: string; info(m: string): void; warn(m: string): void; error(m: string): void; tail(n?: number): string[] };

/** Envuelve un manejador de IPC: lo que falla (lanza o responde { error }) queda en el registro con su canal.
 *  El texto pasa por redact() al escribirse (sin carpeta del usuario, correos ni llaves). */
export function loggedHandler<A extends unknown[], R>(log: Pick<Log, 'warn' | 'error'>, channel: string, fn: (...a: A) => R | Promise<R>) {
  return async (...a: A): Promise<R> => {
    try {
      const r = await fn(...a); const e = (r as { error?: unknown } | null)?.error;
      if (typeof e === 'string' && e) log.warn(`${channel}: ${e}`);
      return r;
    } catch (err) { log.error(`${channel}: ${(err as Error)?.message ?? String(err)}`); throw err; }
  };
}

export function createLog(dir: string, maxBytes = MAX_BYTES): Log {
  const file = path.join(dir, 'builder.log'); const old = path.join(dir, 'builder.1.log');
  const write = (level: string, m: string) => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      try { if (fs.statSync(file).size > maxBytes) fs.renameSync(file, old); } catch { /* aún no existe */ }
      fs.appendFileSync(file, `${new Date().toISOString()} ${level} ${redact(m).replace(/\r?\n/g, ' | ')}\n`);
    } catch { /* el registro nunca debe romper la app */ }
  };
  const lines = (p: string) => { try { return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
  return {
    file,
    info: m => write('INFO', m), warn: m => write('WARN', m), error: m => write('ERROR', m),
    tail: (n = 40) => { const cur = lines(file); return (cur.length >= n ? cur : [...lines(old), ...cur]).slice(-n); },
  };
}
