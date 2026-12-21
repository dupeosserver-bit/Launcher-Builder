// Pantalla «Cuenta» del Builder: perfil, foto, contraseña, correo, equipos, exportar y eliminar la cuenta.
// Todo con el mismo cliente de Supabase de la sesión; las reglas RLS (migraciones 0001 y 0004) deciden qué se puede.
// Sin cambios en la base: el rol no se puede tocar (trigger profiles_lock_role) y borrar la cuenta lo hace la función delete-account.
import fs from 'node:fs'; import path from 'node:path';
import * as core from '@lp/core';

const ok = <T>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message ?? String(r.error)); return r.data; };
async function me(client: any) {
  const u = (await client.auth.getSession()).data.session?.user;
  if (!u) throw new Error('account.errors.needLogin'); return u;
}

export type Profile = { email: string; masked: string; name: string; role: 'admin' | 'creator'; avatar: string | null;
  confirmed: boolean; pendingEmail: string | null; since: string };

export async function profile(client: any): Promise<Profile> {
  const u = await me(client);
  const p = (await client.from('profiles').select('name,role,avatar_url,created_at').eq('id', u.id).maybeSingle()).data ?? {};
  const avatar = p.avatar_url ? (await client.storage.from('avatars').createSignedUrl(p.avatar_url, 3600)).data?.signedUrl ?? null : null;
  return { email: u.email ?? '', masked: core.maskEmail(u.email), name: p.name || u.user_metadata?.username || '', role: p.role === 'admin' ? 'admin' : 'creator',
    avatar, confirmed: !!(u.email_confirmed_at ?? u.confirmed_at), pendingEmail: u.new_email ?? null, since: p.created_at ?? u.created_at ?? '' };
}

/** Nombre de creador: en el perfil y en la sesión (lo que muestran la barra y el inicio). */
export async function setName(client: any, name: string): Promise<void> {
  const n = String(name ?? '').trim();
  if (!core.isValidUsername(n)) throw new Error('account.errors.username');
  const u = await me(client);
  ok(await client.from('profiles').update({ name: n }).eq('id', u.id));
  ok(await client.auth.updateUser({ data: { username: n } }));
}

const AVATAR_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
export const MAX_AVATAR = 2 * 1024 * 1024;
export function checkAvatar(file: string): string {
  const type = AVATAR_TYPES[path.extname(file).toLowerCase()];
  if (!type) throw new Error('account.errors.avatarType');
  if (!fs.existsSync(file) || fs.statSync(file).size > MAX_AVATAR) throw new Error('account.errors.avatarSize');
  return type;
}

/** Foto de perfil: <id>/avatar.<ext> en «avatars» (privado; se muestra con enlace firmado). */
export async function setAvatar(client: any, file: string): Promise<void> {
  const type = checkAvatar(file); const u = await me(client);
  const name = `${u.id}/avatar${path.extname(file).toLowerCase().replace('.jpeg', '.jpg')}`;
  const old = (await client.from('profiles').select('avatar_url').eq('id', u.id).maybeSingle()).data?.avatar_url;
  ok(await client.storage.from('avatars').upload(name, fs.readFileSync(file), { contentType: type, upsert: true }));
  ok(await client.from('profiles').update({ avatar_url: name }).eq('id', u.id));
  if (old && old !== name) await client.storage.from('avatars').remove([old]);
}
export async function removeAvatar(client: any): Promise<void> {
  const u = await me(client);
  const old = (await client.from('profiles').select('avatar_url').eq('id', u.id).maybeSingle()).data?.avatar_url;
  if (old) ok(await client.storage.from('avatars').remove([old]));
  ok(await client.from('profiles').update({ avatar_url: null }).eq('id', u.id));
}

/** Cambiar contraseña: primero se comprueba la actual (así nadie la cambia con el PC desbloqueado). */
export async function changePassword(client: any, current: string, next: string): Promise<void> {
  const u = await me(client);
  if (core.passwordProblems(next).length) throw new Error('account.errors.weak');
  if (next === current) throw new Error('account.errors.samePassword');
  const r = await client.auth.signInWithPassword({ email: u.email, password: current });
  if (r.error) throw new Error(core.mapSupabaseError(r.error) === 'account.errors.credentials' ? 'account.errors.currentPassword' : core.mapSupabaseError(r.error));
  const up = await client.auth.updateUser({ password: next });
  if (up.error) throw new Error(core.mapSupabaseError(up.error));
}

/** Cambiar correo: Supabase manda un enlace de confirmación; hasta confirmarlo sigue el correo anterior. */
export async function changeEmail(client: any, email: string): Promise<void> {
  const e = String(email ?? '').trim().toLowerCase();
  if (!core.isValidEmail(e)) throw new Error('account.errors.email');
  const u = await me(client); if (e === String(u.email).toLowerCase()) throw new Error('account.errors.sameEmail');
  const r = await client.auth.updateUser({ email: e });
  if (r.error) throw new Error(core.mapSupabaseError(r.error));
}

export async function resendVerification(client: any): Promise<void> {
  const u = await me(client);
  const r = u.new_email ? await client.auth.resend({ type: 'email_change', email: u.new_email })
    : await client.auth.resend({ type: 'signup', email: u.email });
  if (r.error) throw new Error(core.mapSupabaseError(r.error));
}

// ───────── Equipos con la sesión abierta ─────────
export type Device = { id: string; name: string; kind: string; last_seen: string; current: boolean };
/** Este PC: se anota (o se actualiza su «última vez») al abrir el Builder con sesión. */
export async function touchDevice(client: any, name: string, kind = 'pc'): Promise<void> {
  const u = (await client.auth.getSession()).data.session?.user; if (!u) return;
  ok(await client.from('devices').upsert({ owner: u.id, name: name.slice(0, 80), kind, last_seen: new Date().toISOString() }, { onConflict: 'owner,name,kind' }));
}
export async function listDevices(client: any, thisName: string): Promise<Device[]> {
  await me(client);
  const rows = ok(await client.from('devices').select('id,name,kind,last_seen').order('last_seen', { ascending: false }).limit(50)) as any[];
  return rows.map(r => ({ ...r, current: r.kind === 'pc' && r.name === thisName.slice(0, 80) }));
}
/** Cierra la sesión en todos los demás equipos (este sigue dentro) y los quita de la lista. */
export async function signOutOthers(client: any, thisName: string): Promise<void> {
  const u = await me(client);
  const r = await client.auth.signOut({ scope: 'others' }); if (r?.error) throw new Error(core.mapSupabaseError(r.error));
  const rows = ok(await client.from('devices').select('id,name,kind').eq('owner', u.id)) as any[];
  const others = rows.filter(d => !(d.kind === 'pc' && d.name === thisName.slice(0, 80))).map(d => d.id);
  if (others.length) ok(await client.from('devices').delete().in('id', others));
}

// ───────── Exportar y eliminar ─────────
/** Todo lo de la cuenta en un JSON (perfil, proyectos, novedades, fichas de Comunidad, equipos). Sin contraseñas ni llaves. */
export async function exportData(client: any): Promise<Record<string, unknown>> {
  const u = await me(client);
  const get = async (table: string, cols: string, col = 'owner') => ok(await client.from(table).select(cols).eq(col, u.id)) as unknown[];
  const projects = await get('projects', '*') as { id: string }[];
  // Las novedades no tienen dueño propio: son de sus proyectos.
  const news = projects.length ? ok(await client.from('news').select('*').in('project', projects.map(p => p.id))) as unknown[] : [];
  return { exportedAt: new Date().toISOString(), account: { id: u.id, email: u.email, createdAt: u.created_at },
    profile: (await get('profiles', 'name,role,avatar_url,created_at', 'id'))[0] ?? null,
    projects, news, community: await get('community', '*'), devices: await get('devices', 'name,kind,last_seen,created_at') };
}

/** Eliminar la cuenta (irreversible): la función delete-account borra archivos y cuenta; el resto cae en cascada. */
export async function deleteAccount(client: any, confirm: string): Promise<void> {
  if (confirm !== 'ELIMINAR') throw new Error('account.errors.confirmDelete');
  await me(client);
  const r = await client.functions.invoke('delete-account', { body: { confirm } });
  if (r.error) throw new Error(r.error.message ?? 'account.errors.server');
}
