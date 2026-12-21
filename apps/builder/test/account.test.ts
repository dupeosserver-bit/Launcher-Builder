import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { checkAvatar, setAvatar, changePassword, changeEmail, setName, deleteAccount, signOutOthers, exportData, profile } from '../src/main/account';

// Cliente de Supabase falso: anota cada llamada (tabla, operación, datos) y responde con lo que haya en `db`.
function fakeClient(user: any, db: Record<string, any[]> = {}, opts: { badPassword?: boolean } = {}) {
  const calls: any[] = [];
  const query = (table: string) => {
    const st: any = { table, op: 'select', filters: [] as any[] };
    const rows = () => (db[table] ?? []).filter(r => st.filters.every(([k, v, inn]: any) => inn ? v.includes(r[k]) : r[k] === v));
    const done = () => { calls.push(st); return { data: st.op === 'select' ? rows() : null, error: null }; };
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k: string, v: any) => { st.filters.push([k, v]); return q; }, in: (k: string, v: any[]) => { st.filters.push([k, v, true]); return q; },
      update: (d: any) => { st.op = 'update'; st.data = d; return q; }, upsert: (d: any, o: any) => { st.op = 'upsert'; st.data = d; st.opts = o; return q; },
      delete: () => { st.op = 'delete'; return q; },
      maybeSingle: async () => { const r = done(); return { data: (r.data as any[])?.[0] ?? null, error: null }; },
      then: (res: any, rej: any) => Promise.resolve(done()).then(res, rej),
    };
    return q;
  };
  return { calls,
    auth: { getSession: async () => ({ data: { session: user ? { user } : null } }),
      signInWithPassword: async (a: any) => { calls.push({ op: 'signIn', ...a }); return { data: {}, error: opts.badPassword ? { code: 'invalid_credentials' } : null }; },
      updateUser: async (a: any) => { calls.push({ op: 'updateUser', ...a }); return { data: {}, error: null }; },
      signOut: async (a: any) => { calls.push({ op: 'signOut', ...a }); return { error: null }; },
      resend: async (a: any) => { calls.push({ op: 'resend', ...a }); return { error: null }; } },
    from: query,
    storage: { from: (b: string) => ({ upload: async (n: string, _d: any, o: any) => { calls.push({ op: 'upload', bucket: b, name: n, ...o }); return { data: {}, error: null }; },
      remove: async (n: string[]) => { calls.push({ op: 'remove', bucket: b, names: n }); return { data: {}, error: null }; },
      createSignedUrl: async (n: string) => ({ data: { signedUrl: `https://firmado/${n}` } }) }) },
    functions: { invoke: async (n: string, o: any) => { calls.push({ op: 'invoke', name: n, ...o }); return { data: { ok: true }, error: null }; } } };
}
const U = { id: 'u1', email: 'ana@gmail.com', email_confirmed_at: '2026-01-01', user_metadata: { username: 'Jugador1' } };

describe('Cuenta del Builder', () => {
  it('perfil: correo oculto, rol y foto firmada', async () => {
    const p = await profile(fakeClient(U, { profiles: [{ id: 'u1', name: 'Jugador1', role: 'admin', avatar_url: 'u1/avatar.png' }] }));
    expect(p).toMatchObject({ masked: 'a⋯@gmail.com', role: 'admin', avatar: 'https://firmado/u1/avatar.png', confirmed: true });
  });
  it('sin sesión no hace nada', async () => {
    await expect(profile(fakeClient(null))).rejects.toThrow('account.errors.needLogin');
  });
  it('foto: solo PNG/JPG/WebP de hasta 2 MB, en la carpeta del usuario, y borra la anterior', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-av-')); const jpg = path.join(d, 'yo.jpeg'); fs.writeFileSync(jpg, 'x');
    expect(checkAvatar(jpg)).toBe('image/jpeg');
    const gif = path.join(d, 'a.gif'); fs.writeFileSync(gif, 'x'); expect(() => checkAvatar(gif)).toThrow('account.errors.avatarType');
    const big = path.join(d, 'b.png'); fs.writeFileSync(big, Buffer.alloc(2 * 1024 * 1024 + 1)); expect(() => checkAvatar(big)).toThrow('account.errors.avatarSize');
    const c = fakeClient(U, { profiles: [{ id: 'u1', avatar_url: 'u1/avatar.png' }] });
    await setAvatar(c, jpg);
    expect(c.calls.find(x => x.op === 'upload')).toMatchObject({ bucket: 'avatars', name: 'u1/avatar.jpg', upsert: true });
    expect(c.calls.find(x => x.op === 'update')?.data).toEqual({ avatar_url: 'u1/avatar.jpg' });
    expect(c.calls.find(x => x.op === 'remove')?.names).toEqual(['u1/avatar.png']);
  });
  it('contraseña: comprueba la actual antes de cambiarla', async () => {
    await expect(changePassword(fakeClient(U, {}, { badPassword: true }), 'mala123a', 'Nueva1234')).rejects.toThrow('account.errors.currentPassword');
    await expect(changePassword(fakeClient(U), 'Vieja123', 'corta')).rejects.toThrow('account.errors.weak');
    const c = fakeClient(U); await changePassword(c, 'Vieja123', 'Nueva1234');
    expect(c.calls.map(x => x.op)).toEqual(['signIn', 'updateUser']); expect(c.calls[1].password).toBe('Nueva1234');
  });
  it('correo: valida y no acepta el mismo', async () => {
    await expect(changeEmail(fakeClient(U), 'no-es-correo')).rejects.toThrow('account.errors.email');
    await expect(changeEmail(fakeClient(U), 'ANA@gmail.com')).rejects.toThrow('account.errors.sameEmail');
    const c = fakeClient(U); await changeEmail(c, 'otro@correo.com'); expect(c.calls[0]).toMatchObject({ op: 'updateUser', email: 'otro@correo.com' });
  });
  it('nombre: mismas reglas que al registrarse, en perfil y sesión', async () => {
    await expect(setName(fakeClient(U), 'a b')).rejects.toThrow('account.errors.username');
    const c = fakeClient(U); await setName(c, 'Nuevo_1');
    expect(c.calls.find(x => x.op === 'update')?.data).toEqual({ name: 'Nuevo_1' });
    expect(c.calls.find(x => x.op === 'updateUser')?.data).toEqual({ username: 'Nuevo_1' });
  });
  it('cerrar sesión en otros equipos: este se queda', async () => {
    const c = fakeClient(U, { devices: [{ id: 'd1', owner: 'u1', name: 'MI-PC', kind: 'pc' }, { id: 'd2', owner: 'u1', name: 'Pixel', kind: 'phone' }, { id: 'd3', owner: 'u1', name: 'OTRO-PC', kind: 'pc' }] });
    await signOutOthers(c, 'MI-PC');
    expect(c.calls[0]).toMatchObject({ op: 'signOut', scope: 'others' });
    expect(c.calls.find(x => x.op === 'delete')?.filters[0]).toEqual(['id', ['d2', 'd3'], true]);
  });
  it('exportar: incluye las novedades de sus proyectos', async () => {
    const c = fakeClient(U, { projects: [{ id: 'p1', owner: 'u1' }], news: [{ id: 'n1', project: 'p1' }, { id: 'n2', project: 'otro' }], profiles: [{ id: 'u1', name: 'J' }] });
    const r: any = await exportData(c);
    expect(r.projects).toHaveLength(1); expect(r.news.map((n: any) => n.id)).toEqual(['n1']); expect(JSON.stringify(r)).not.toMatch(/password/i);
  });
  it('eliminar: solo escribiendo ELIMINAR, por la función del servidor', async () => {
    await expect(deleteAccount(fakeClient(U), 'eliminar')).rejects.toThrow('account.errors.confirmDelete');
    const c = fakeClient(U); await deleteAccount(c, 'ELIMINAR');
    expect(c.calls[0]).toMatchObject({ op: 'invoke', name: 'delete-account', body: { confirm: 'ELIMINAR' } });
  });
});
