// Acceso limitado al inicio de sesión con Microsoft (migración 0005). Yahir (admin) autoriza creadores; al exportar,
// el Client ID de Microsoft solo entra en el .exe si el creador con la sesión tiene permiso, y se anota quién lo exportó
// para que el launcher del jugador pueda volver a preguntar. La base (RLS + ms_access_ok) es la que decide.
import type { PackAuth } from './settings';

export type ExportAuth = PackAuth & { creator?: string };
const ok = <T>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };

/** auth del pack exportado: con Client ID solo si el creador tiene permiso (msBlocked = se quitó por falta de permiso). */
export async function exportAuthFor(base: PackAuth, client: any | null): Promise<{ auth: ExportAuth; msBlocked: boolean }> {
  if (!base.msClientId) return { auth: base, msBlocked: false };
  const { msClientId: _drop, ...rest } = base;
  const uid: string | undefined = client ? (await client.auth.getSession()).data.session?.user?.id : undefined;
  if (!uid) return { auth: rest, msBlocked: true };
  const r = await client.rpc('ms_access_ok', { creator: uid });
  return r.data === true ? { auth: { ...base, creator: uid }, msBlocked: false } : { auth: rest, msBlocked: true };
}

export type MsCreator = { id: string; name: string; admin: boolean; allowed: boolean; grantedAt: string | null };
/** Para el admin: todos los creadores (el admin puede leer todos los perfiles) y si tienen permiso. */
export async function msAccessList(client: any): Promise<MsCreator[]> {
  const profiles = ok(await client.from('profiles').select('id,name,role').order('name')) as { id: string; name: string; role: string }[];
  const rows = ok(await client.from('ms_access').select('creator,granted_at')) as { creator: string; granted_at: string }[];
  const by = new Map(rows.map(r => [r.creator, r.granted_at]));
  return profiles.map(p => ({ id: p.id, name: p.name || '—', admin: p.role === 'admin', allowed: p.role === 'admin' || by.has(p.id), grantedAt: by.get(p.id) ?? null }));
}
export async function setMsAccess(client: any, creator: string, allowed: boolean): Promise<void> {
  if (allowed) ok(await client.from('ms_access').upsert({ creator }, { onConflict: 'creator', ignoreDuplicates: true }));
  else ok(await client.from('ms_access').delete().eq('creator', creator));
}
