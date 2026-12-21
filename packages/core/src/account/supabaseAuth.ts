// Cuentas "sin premium" del launcher en Supabase Auth (correo + contraseña). El nombre de jugador va en user_metadata.
// La anon key es pública (va en cada .exe): la seguridad real son las políticas RLS del proyecto (docs/supabase.md).
// La sesión la guarda supabase-js en el SecretStorage que le pase cada app (cifrado con safeStorage); nunca contraseñas.
import fs from 'node:fs'; import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { isValidEmail, isValidUsername, passwordProblems, type AccountUser, type AuthService } from './validate';

type Res = Promise<{ data: { user: any; session: any }; error: any }>;
/** Lo mínimo del cliente de Supabase que se usa (los tests pasan uno falso, sin red). */
export type SupabaseLike = { auth: {
  signUp(a: { email: string; password: string; options?: { data?: Record<string, unknown> } }): Res;
  signInWithPassword(a: { email: string; password: string }): Res;
  signOut(): Promise<{ error: any }>;
  getSession(): Promise<{ data: { session: any }; error: any }>;
} };
export type SecretStorage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

/** Error de Supabase → clave de traducción 'account.errors.*'. */
export function mapSupabaseError(e: any): string {
  const code = String(e?.code ?? ''); const msg = String(e?.message ?? '');
  if (e?.name === 'AuthRetryableFetchError' || e?.status === 0 || /fetch failed|network/i.test(msg)) return 'account.errors.network';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'account.errors.credentials';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) return 'account.errors.confirmEmail';
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) return 'account.errors.exists';
  if (code === 'weak_password') return 'account.errors.weak';
  if (code.includes('rate_limit')) return 'account.errors.rateLimit';
  return 'account.errors.server';
}

const toUser = (u: any): AccountUser => {
  const email = String(u?.email ?? '').toLowerCase();
  return { email, username: u?.user_metadata?.username ?? email.split('@')[0].replace(/\W/g, '').slice(0, 16) };
};

export class SupabaseAuthService implements AuthService {
  constructor(private c: SupabaseLike) {}
  /** Mismo cliente (y misma sesión) para leer/escribir tablas: un segundo cliente rotaría el token y cerraría esta sesión. */
  get client(): unknown { return this.c; }

  async current(): Promise<AccountUser | null> {
    // Sin red supabase-js conserva la sesión guardada: solo se devuelve null, no se borra nada.
    const { data, error } = await this.c.auth.getSession().catch(e => ({ data: { session: null }, error: e }));
    return !error && data.session?.user ? toUser(data.session.user) : null;
  }

  async register(email: string, password: string, username: string): Promise<AccountUser> {
    const e = email.trim().toLowerCase(); const name = username.trim();
    if (!isValidUsername(name)) throw new Error('account.errors.username');
    if (!isValidEmail(e)) throw new Error('account.errors.email');
    if (passwordProblems(password).length) throw new Error('account.errors.weak');
    const { data, error } = await this.c.auth.signUp({ email: e, password, options: { data: { username: name } } })
      .catch(err => ({ data: { user: null, session: null }, error: err }));
    if (error) throw new Error(mapSupabaseError(error));
    // Con "Confirm email" activo Supabase no da sesión; si el correo ya existía, devuelve identities vacías.
    if (Array.isArray(data.user?.identities) && !data.user.identities.length) throw new Error('account.errors.exists');
    if (!data.session) throw new Error('account.errors.confirmEmail');
    return { ...toUser(data.user), username: data.user?.user_metadata?.username ?? name };
  }

  async login(email: string, password: string): Promise<AccountUser> {
    const { data, error } = await this.c.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
      .catch(err => ({ data: { user: null, session: null }, error: err }));
    if (error || !data.user) throw new Error(mapSupabaseError(error));
    return toUser(data.user);
  }

  async logout(): Promise<void> { await this.c.auth.signOut().catch(() => {}); }
}

/** El creador no configuró Supabase: la cuenta del launcher no está disponible (la UI lo explica). */
export class NotConfiguredAuth implements AuthService {
  private no = async (..._a: unknown[]): Promise<never> => { throw new Error('account.errors.notConfigured'); };
  current = this.no; register = this.no; login = this.no;
  async logout(): Promise<void> {}
}

export type Cipher = { available(): boolean; encrypt(text: string): Buffer; decrypt(data: Buffer): string };
/** SecretStorage en un archivo cifrado (safeStorage en Electron). Sin cifrado disponible: solo en memoria. */
export function encryptedStorage(file: string, cipher: Cipher): SecretStorage {
  const mem = new Map<string, string>();
  const read = (): Record<string, string> => { try { return JSON.parse(cipher.decrypt(fs.readFileSync(file))); } catch { return {}; } };
  const write = (m: Record<string, string>) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, cipher.encrypt(JSON.stringify(m))); };
  return {
    getItem: k => cipher.available() ? read()[k] ?? null : mem.get(k) ?? null,
    setItem: (k, v) => { if (cipher.available()) write({ ...read(), [k]: v }); else mem.set(k, v); },
    removeItem: k => { if (!cipher.available()) { mem.delete(k); return; } const m = read(); delete m[k]; write(m); },
  };
}

class NoRealtime { constructor() { throw new Error('Supabase Realtime no está disponible en el launcher'); } }

export function createSupabaseAuth(cfg: { url: string; anonKey: string }, storage: SecretStorage): SupabaseAuthService {
  const client = createClient(cfg.url, cfg.anonKey, { auth: { storage, storageKey: 'lp-account', persistSession: true,
    autoRefreshToken: true, detectSessionInUrl: false },
    // Solo usamos Auth. Realtime exige un WebSocket nativo que el Node 20 de Electron 31 no tiene (y lanza al crear
    // el cliente); este transporte solo se instanciaría al suscribirse a un canal, cosa que el launcher nunca hace.
    realtime: { transport: NoRealtime as any } });
  return new SupabaseAuthService(client as unknown as SupabaseLike);
}
