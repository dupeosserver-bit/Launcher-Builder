import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { SupabaseAuthService, NotConfiguredAuth, mapSupabaseError, encryptedStorage, createSupabaseAuth, type SupabaseLike } from '../../src/account/supabaseAuth';

describe('createSupabaseAuth', () => {
  it('funciona sin WebSocket nativo (Node 20 de Electron 31): realtime no se usa', () => {
    const saved = (globalThis as any).WebSocket; delete (globalThis as any).WebSocket;
    try {
      const mem = new Map<string, string>();
      const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
      expect(() => createSupabaseAuth({ url: 'https://abc.supabase.co', anonKey: 'k' }, storage)).not.toThrow();
    } finally { (globalThis as any).WebSocket = saved; }
  });
});

const user = (email: string, username?: string) => ({ email, user_metadata: username ? { username } : {} });
const ok = (u: any, session: any = { access_token: 't' }) => ({ data: { user: u, session }, error: null });
const fail = (error: any) => ({ data: { user: null, session: null }, error });
function fake(over: Partial<SupabaseLike['auth']> = {}): SupabaseLike {
  return { auth: {
    signUp: vi.fn(async () => ok(user('yo@correo.com', 'Steve_01'))),
    signInWithPassword: vi.fn(async () => ok(user('yo@correo.com', 'Steve_01'))),
    signOut: vi.fn(async () => ({ error: null })),
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    ...over } };
}

describe('SupabaseAuthService (sin red)', () => {
  it('registro: valida, normaliza el correo y guarda el nombre en user_metadata', async () => {
    const c = fake(); const a = new SupabaseAuthService(c);
    expect(await a.register(' Yo@Correo.com ', 'secreto123', 'Steve_01')).toEqual({ email: 'yo@correo.com', username: 'Steve_01' });
    expect(c.auth.signUp).toHaveBeenCalledWith({ email: 'yo@correo.com', password: 'secreto123', options: { data: { username: 'Steve_01' } } });
    await expect(a.register('mal', 'secreto123', 'Alex')).rejects.toThrow('account.errors.email');
    await expect(a.register('b@c.com', 'corta', 'Alex')).rejects.toThrow('account.errors.weak');
    await expect(a.register('b@c.com', 'secreto123', 'a b')).rejects.toThrow('account.errors.username');
  });

  it('registro con confirmación de correo (sin sesión) avisa; correo ya usado → exists', async () => {
    const a = new SupabaseAuthService(fake({ signUp: vi.fn(async () => ok(user('n@c.com', 'Alex'), null)) as any }));
    await expect(a.register('n@c.com', 'secreto123', 'Alex')).rejects.toThrow('account.errors.confirmEmail');
    // Con confirmación activa, Supabase oculta los correos ya registrados devolviendo identities vacías.
    const b = new SupabaseAuthService(fake({ signUp: vi.fn(async () => ok({ ...user('n@c.com'), identities: [] }, null)) as any }));
    await expect(b.register('n@c.com', 'secreto123', 'Alex')).rejects.toThrow('account.errors.exists');
  });

  it('login: credenciales, correo sin confirmar y sin red', async () => {
    const a = new SupabaseAuthService(fake());
    expect(await a.login('YO@correo.com', 'secreto123')).toEqual({ email: 'yo@correo.com', username: 'Steve_01' });
    for (const [err, key] of [
      [{ code: 'invalid_credentials', message: 'Invalid login credentials' }, 'account.errors.credentials'],
      [{ code: 'email_not_confirmed', message: 'Email not confirmed' }, 'account.errors.confirmEmail'],
      [{ name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' }, 'account.errors.network'],
    ] as const) {
      const b = new SupabaseAuthService(fake({ signInWithPassword: vi.fn(async () => fail(err)) as any }));
      await expect(b.login('yo@correo.com', 'x')).rejects.toThrow(key);
    }
  });

  it('current restaura la sesión guardada; logout la cierra', async () => {
    const c = fake({ getSession: vi.fn(async () => ({ data: { session: { user: user('yo@correo.com') } }, error: null })) as any });
    const a = new SupabaseAuthService(c);
    expect(await a.current()).toEqual({ email: 'yo@correo.com', username: 'yo' });
    await a.logout(); expect(c.auth.signOut).toHaveBeenCalled();
    const off = new SupabaseAuthService(fake({ getSession: vi.fn(async () => ({ data: { session: null }, error: { status: 0 } })) as any }));
    expect(await off.current()).toBeNull();
  });

  it('mapSupabaseError: resto de casos y sin configurar', async () => {
    expect(mapSupabaseError({ code: 'user_already_exists' })).toBe('account.errors.exists');
    expect(mapSupabaseError({ code: 'over_email_send_rate_limit' })).toBe('account.errors.rateLimit');
    expect(mapSupabaseError({ code: 'weak_password' })).toBe('account.errors.weak');
    expect(mapSupabaseError({ message: '???' })).toBe('account.errors.server');
    const n = new NotConfiguredAuth();
    await expect(n.current()).rejects.toThrow('account.errors.notConfigured');
    await expect(n.login('a@b.com', 'x')).rejects.toThrow('account.errors.notConfigured');
  });

  it('encryptedStorage: archivo cifrado (nunca en claro); sin cifrado solo memoria', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sb-')), 'a.bin');
    const xor = (b: Buffer) => Buffer.from(b.map(x => x ^ 0x5a));
    const st = encryptedStorage(f, { available: () => true, encrypt: t => xor(Buffer.from(t)), decrypt: b => xor(b).toString() });
    st.setItem('lp-account', '{"access_token":"tok"}');
    expect(fs.readFileSync(f).toString()).not.toContain('tok'); expect(st.getItem('lp-account')).toBe('{"access_token":"tok"}');
    st.removeItem('lp-account'); expect(st.getItem('lp-account')).toBeNull();
    const g = path.join(path.dirname(f), 'b.bin');
    const mem = encryptedStorage(g, { available: () => false, encrypt: () => Buffer.alloc(0), decrypt: () => '' });
    mem.setItem('k', 'v'); expect(mem.getItem('k')).toBe('v'); expect(fs.existsSync(g)).toBe(false);
  });
});
