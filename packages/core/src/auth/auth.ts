import crypto from 'node:crypto';
import { Auth } from 'msmc';
import type { Session } from '../launch/launchGame';

export function offlineSession(name: string): Session {
  const h = crypto.createHash('md5').update(`OfflinePlayer:${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x30; h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return { name, uuid: `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`,
    accessToken: '0', userType: 'offline' };
}

const auth = (clientId: string) => new Auth({ client_id: clientId,
  redirect: 'https://login.microsoftonline.com/common/oauth2/nativeclient', prompt: 'select_account' } as any);

async function toSession(xbox: any): Promise<{ session: Session; refreshToken: string }> {
  const t = (await xbox.getMinecraft()).mclc();
  return { session: { name: t.name, uuid: t.uuid, accessToken: t.access_token, userType: 'msa' }, refreshToken: xbox.save() };
}
export async function loginMicrosoft(clientId: string) { return toSession(await auth(clientId).launch('electron')); }
export async function refreshMicrosoft(clientId: string, refreshToken: string) { return toSession(await auth(clientId).refresh(refreshToken)); }

export { uploadSkin, uploadSkinUrl, validateSkin, fetchSkin, pngSize } from './skin';

/** Datos de autenticación del launcher: los del pack (los puso el creador en el Builder) y, si faltan, los de desarrollo. */
export function authConfig(pack: { auth?: { msClientId?: string; supabaseUrl?: string; supabaseAnonKey?: string; creator?: string } } | null | undefined,
  env: Record<string, string | undefined> = process.env): { msClientId: string; supabase: { url: string; anonKey: string } | null; creator: string } {
  const a = pack?.auth ?? {};
  const url = a.supabaseUrl || env.LP_SUPABASE_URL || ''; const anonKey = a.supabaseAnonKey || env.LP_SUPABASE_ANON_KEY || '';
  return { msClientId: a.msClientId || env.LP_MS_CLIENT_ID || '', supabase: url && anonKey ? { url, anonKey } : null, creator: a.creator || '' };
}

// msmc lanza { name } o { response, ts } (ts = código); Mojang responde "Invalid app registration" si no aprobó la app.
export function friendlyAuthError(e: unknown): string {
  const x = e as any; const n: string = String(x?.name ?? x?.ts ?? ''); const text = `${x?.message ?? ''} ${x?.opt ?? ''}`;
  if (n === 'error.gui.closed') return 'Cerraste la ventana de inicio de sesión.';
  if (n.includes('entitlements') || n.includes('profile')) return 'Esta cuenta de Microsoft no tiene Minecraft Java.';
  if (/AppRegInfo|app registration/i.test(text) || (n === 'error.auth.minecraft.login' && x?.response?.status === 403))
    return 'Mojang aún no aprobó la app de este launcher (Client ID de Azure). El creador debe pedir acceso con el formulario «Minecraft Java Edition API Access».';
  if (n === 'error.auth.microsoft')
    return 'Microsoft rechazó el inicio de sesión: el creador debe revisar el Client ID, que la app de Azure sea para cuentas personales de Microsoft y la redirect URI https://login.microsoftonline.com/common/oauth2/nativeclient.';
  if (n.includes('xsts.child')) return 'La cuenta es de un menor: debe añadirse a una familia de Microsoft.';
  if (n.includes('xsts.noxbox') || n.includes('xsts.userNotFound')) return 'La cuenta no tiene perfil de Xbox. Créalo en xbox.com e inténtalo de nuevo.';
  if (n.includes('xsts.bannedCountry')) return 'Xbox Live no está disponible en el país de esta cuenta.';
  return 'No se pudo iniciar sesión. Revisa tu conexión e inténtalo otra vez.';
}
