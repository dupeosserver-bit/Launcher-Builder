/** Estado de la tarjeta «Mi servidor (VPS)» a partir de lo que responde checkUpdateServer (o un {error} del IPC). */
export type VpsState = 'ok' | 'unset' | 'noToken' | 'token' | 'url' | 'noAnswer';
const KNOWN: VpsState[] = ['ok', 'unset', 'noToken', 'token', 'url', 'noAnswer'];
export const vpsChip = (r: unknown): VpsState => typeof r === 'string' && (KNOWN as string[]).includes(r) ? r as VpsState : 'noAnswer';

/** Pruebas que se pisan: solo vale la respuesta de la última que se pidió (las viejas y lentas se ignoran). */
export function latestOnly() {
  let n = 0;
  return <T>(p: Promise<T>, apply: (v: T) => void, fail?: () => void) => { const mine = ++n;
    p.then(v => { if (mine === n) apply(v); }, () => { if (mine === n) fail?.(); }); };
}
