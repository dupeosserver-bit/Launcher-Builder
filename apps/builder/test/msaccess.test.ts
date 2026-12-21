import { describe, it, expect } from 'vitest';
import { exportAuthFor } from '../src/main/msaccess';

const client = (uid: string | null, allowed: boolean) => ({ calls: [] as any[],
  auth: { getSession: async () => ({ data: { session: uid ? { user: { id: uid } } : null } }) },
  async rpc(fn: string, args: any) { this.calls.push({ fn, args }); return { data: allowed, error: null }; } });
const BASE = { msClientId: 'guid', supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'pub' };

describe('Client ID de Microsoft al exportar', () => {
  it('con permiso: va el Client ID y quién lo exportó', async () => {
    const c = client('u1', true); const r = await exportAuthFor(BASE, c);
    expect(r).toEqual({ auth: { ...BASE, creator: 'u1' }, msBlocked: false }); expect(c.calls[0]).toEqual({ fn: 'ms_access_ok', args: { creator: 'u1' } });
  });
  it('sin permiso o sin sesión: se quita el Client ID (el resto sigue)', async () => {
    expect(await exportAuthFor(BASE, client('u2', false))).toEqual({ auth: { supabaseUrl: BASE.supabaseUrl, supabaseAnonKey: 'pub' }, msBlocked: true });
    expect((await exportAuthFor(BASE, client(null, true))).msBlocked).toBe(true);
    expect((await exportAuthFor(BASE, null)).auth.msClientId).toBeUndefined();
  });
  it('sin Client ID configurado no hay nada que bloquear', async () => {
    expect(await exportAuthFor({ supabaseUrl: 'https://x.supabase.co' }, null)).toEqual({ auth: { supabaseUrl: 'https://x.supabase.co' }, msBlocked: false });
  });
});
