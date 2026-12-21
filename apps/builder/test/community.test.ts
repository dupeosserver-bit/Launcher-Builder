import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { InstanceStore } from '../src/main/instances';
import { checkPhotos, communityArt, communityCard, submitLauncher, resubmitLauncher, moderate, reviewList, listCommunity, localIdFor } from '../src/main/community';

// Cliente falso con tablas en memoria (community y community_reviews), rpc y storage. Encadena filtros como supabase-js.
function memClient(userId: string | null, data: { community: any[]; community_reviews: any[] }) {
  const calls: { rpc: any[]; removed: string[][]; uploaded: string[] } = { rpc: [], removed: [], uploaded: [] };
  const query = (name: 'community' | 'community_reviews') => {
    const filters: ((r: any) => boolean)[] = []; let patch: any = null;
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k: string, v: any) => { filters.push(r => r[k] === v); return q; },
      in: (k: string, v: any[]) => { filters.push(r => v.includes(r[k])); return q; },
      update: (p: any) => { patch = p; return q; },
      maybeSingle: async () => ({ data: data[name].filter(r => filters.every(f => f(r)))[0] ?? null, error: null }),
      then: (res: any, rej: any) => { const rows = data[name].filter(r => filters.every(f => f(r)));
        if (patch) rows.forEach(r => Object.assign(r, patch));
        return Promise.resolve({ data: patch ? null : rows, error: null }).then(res, rej); },
    };
    return q;
  };
  return { calls, auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) },
    from: (name: any) => query(name),
    rpc: async (fn: string, args: any) => { calls.rpc.push({ fn, ...args }); return { data: null, error: null }; },
    storage: { from: () => ({ upload: async (n: string) => { calls.uploaded.push(n); return { data: {}, error: null }; },
      remove: async (n: string[]) => { calls.removed.push(n); return { data: {}, error: null }; },
      createSignedUrl: async (p: string) => ({ data: { signedUrl: `https://firmado/${p}` } }) }) } };
}

// Cliente de Supabase falso: guarda lo que se inserta, actualiza y sube.
function fakeClient(userId: string | null) {
  const rows: any[] = []; const files: string[] = [];
  const table = { insert: (row: any) => ({ select: () => ({ single: async () => { const r = { ...row, id: `c${rows.length + 1}` }; rows.push(r); return { data: { id: r.id }, error: null }; } }) }),
    update: (patch: any) => ({ eq: async (_k: string, id: string) => { Object.assign(rows.find(r => r.id === id), patch); return { data: null, error: null }; } }) };
  return { rows, files, auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) },
    from: () => table, storage: { from: () => ({ upload: async (name: string) => { files.push(name); return { data: {}, error: null }; } }) } };
}

describe('Comunidad', () => {
  it('la ficha solo lleva datos para mostrar y limpia las etiquetas', () => {
    const c = communityCard({ name: 'Serie', packVersion: '1.2.0', minecraft: '1.21.8', loader: { type: 'fabric' }, mods: [1, 2], memory: { maxMb: 6144 },
      launcherUi: { accentColor: '#16a34a' }, auth: { supabaseAnonKey: 'no-debe-salir' } }, { description: '  Hola  ', tags: ['RPG', 'rpg', ' Mods ', '', 'a'.repeat(40)] });
    expect(c).toMatchObject({ name: 'Serie', mods: 2, loader: 'fabric', description: 'Hola', tags: ['rpg', 'mods', 'a'.repeat(24)] });
    expect(JSON.stringify(c)).not.toContain('no-debe-salir');
  });
  it('fotos: solo imágenes de hasta 3 MB y máximo 5', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-')); const png = path.join(d, 'a.png'); fs.writeFileSync(png, 'x');
    expect(checkPhotos([png])).toEqual([png]);
    const exe = path.join(d, 'b.exe'); fs.writeFileSync(exe, 'x'); expect(() => checkPhotos([exe])).toThrow();
    const big = path.join(d, 'c.jpg'); fs.writeFileSync(big, Buffer.alloc(3 * 1024 * 1024 + 1)); expect(() => checkPhotos([big])).toThrow();
    expect(() => checkPhotos(Array(6).fill(png))).toThrow();
  });
  it('enviar: necesita sesión, proyecto guardado y descripción; sube las fotos a la carpeta de su ficha', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-s-')); const s = new InstanceStore(root);
    const id = s.create('Serie'); await s.commit(id);
    await expect(submitLauncher(fakeClient(null), s, id, { description: 'x', tags: [], photos: [] })).rejects.toThrow('community.needLogin');
    await expect(submitLauncher(fakeClient('u1'), s, id, { description: ' ', tags: [], photos: [] })).rejects.toThrow('community.needDescription');
    const png = path.join(root, 'f.png'); fs.writeFileSync(png, 'x'); const c = fakeClient('u1');
    const r = await submitLauncher(c, s, id, { description: 'Mi serie', tags: ['rpg'], photos: [png] });
    expect(c.rows[0]).toMatchObject({ id: r.id, status: 'en_revision', project: null }); expect(c.files).toEqual([`${r.id}/foto-1.png`]);
    expect(c.rows[0].card.photos).toEqual([`${r.id}/foto-1.png`]);
  });
});

describe('Comunidad · reseñas de revisión', () => {
  it('moderar: estado y nota van juntos por moderate_launcher; al rechazar la nota es obligatoria', async () => {
    const c = memClient('admin', { community: [], community_reviews: [] });
    await expect(moderate(c, 'x1', 'reject', '   ')).rejects.toThrow('community.needNote');
    await moderate(c, 'x1', 'reject', '  Faltan fotos.  ');
    await moderate(c, 'x1', 'approve');
    await moderate(c, 'x1', 'hide', 'a'.repeat(1500));
    expect(c.calls.rpc).toEqual([
      { fn: 'moderate_launcher', launcher: 'x1', new_status: 'rechazado', note: 'Faltan fotos.' },
      { fn: 'moderate_launcher', launcher: 'x1', new_status: 'aprobado', note: '' },
      { fn: 'moderate_launcher', launcher: 'x1', new_status: 'oculto', note: 'a'.repeat(1000) }]);
  });

  it('Revisar: trae el historial y marca como reenvío lo que ya se revisó antes', async () => {
    const c = memClient('admin', {
      community: [{ id: 'n', status: 'en_revision', card: { name: 'Nuevo' }, created_at: '1', sent_at: '1' },
        { id: 'r', status: 'en_revision', card: { name: 'Otra vez' }, created_at: '0', sent_at: '2' }],
      community_reviews: [{ id: 'v1', launcher: 'r', status: 'rechazado', note: 'Sin descripción', created_at: '1' }] });
    const list = await reviewList(c);
    expect(list.find(i => i.id === 'n')).toMatchObject({ resubmitted: false, reviews: [] });
    expect(list.find(i => i.id === 'r')).toMatchObject({ resubmitted: true, reviews: [{ id: 'v1', status: 'rechazado', note: 'Sin descripción' }] });
  });

  it('mis envíos: el creador ve las notas de los suyos; en aprobados no se piden', async () => {
    const data = { community: [{ id: 'm', owner: 'u1', status: 'rechazado', card: {}, project: 'p1' }],
      community_reviews: [{ id: 'v1', launcher: 'm', status: 'rechazado', note: 'Falta el logo', created_at: '1' }] };
    const mine = await listCommunity(memClient('u1', data), 'mine');
    expect(mine[0]).toMatchObject({ mine: true, project: 'p1', reviews: [{ note: 'Falta el logo' }] });
    const approved = await listCommunity(memClient('u1', data), 'approved');
    expect(approved).toEqual([]);
  });

  it('corregir y reenviar: rehace la ficha desde lo guardado, vuelve a revisión y cambia las fotos solo si hay nuevas', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-r-')); const s = new InstanceStore(root);
    const id = s.create('Serie'); await s.commit(id);
    const data = { community: [{ id: 'm', owner: 'u1', status: 'rechazado', card: { name: 'Viejo', photos: ['m/foto-1.png'] } },
      { id: 'otro', owner: 'u2', status: 'rechazado', card: {} }, { id: 'esp', owner: 'u1', status: 'en_revision', card: {} }], community_reviews: [] };
    const form = { description: 'Ya con logo', tags: ['RPG'], photos: [] as string[] };
    await expect(resubmitLauncher(memClient(null, data), s, 'm', id, form)).rejects.toThrow('community.needLogin');
    await expect(resubmitLauncher(memClient('u1', data), s, 'otro', id, form)).rejects.toThrow('community.notMine');
    await expect(resubmitLauncher(memClient('u1', data), s, 'esp', id, form)).rejects.toThrow('community.alreadyInReview');
    await expect(resubmitLauncher(memClient('u1', data), s, 'm', id, { ...form, description: ' ' })).rejects.toThrow('community.needDescription');

    const c = memClient('u1', data);
    await resubmitLauncher(c, s, 'm', id, form);
    expect(data.community[0]).toMatchObject({ status: 'en_revision', card: { name: 'Serie', description: 'Ya con logo', tags: ['rpg'], photos: ['m/foto-1.png'] } });
    expect(c.calls.removed).toEqual([]);

    data.community[0].status = 'oculto';
    const png = path.join(root, 'nueva.png'); fs.writeFileSync(png, 'x'); const c2 = memClient('u1', data);
    await resubmitLauncher(c2, s, 'm', id, { ...form, photos: [png] });
    expect(c2.calls.uploaded).toHaveLength(1); expect(c2.calls.uploaded[0]).toMatch(/^m\/foto-.+-1\.png$/);
    expect(data.community[0].card.photos).toEqual(c2.calls.uploaded);
    expect(c2.calls.removed).toEqual([['m/foto-1.png']]);
  });

  it('icono y portada: los elegidos, si no los del proyecto (icono o logo y fondo si es imagen)', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-a-')); const f = (n: string, size = 1) => { const p = path.join(d, n); fs.writeFileSync(p, Buffer.alloc(size)); return p; };
    const icon = f('icon.png'), logo = f('logo.png'), bg = f('background.png'), vid = f('background.mp4'), mine = f('mia.jpg');
    expect(communityArt({}, { icon, logo, background: bg })).toMatchObject({ icon, cover: bg, iconChosen: false, coverChosen: false });
    expect(communityArt({}, { icon: null, logo, background: vid })).toMatchObject({ icon: logo, cover: null });
    expect(communityArt({ cover: mine }, { background: bg })).toMatchObject({ icon: null, cover: mine, coverChosen: true });
    expect(() => communityArt({ icon: f('x.exe') }, {})).toThrow();
    expect(communityArt({}, { background: f('huge.png', 3 * 1024 * 1024 + 1) }).cover).toBeNull();
  });
  it('enviar sube icono y portada a la carpeta de la ficha y van dentro del JSON de la ficha', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-i-')); const s = new InstanceStore(root);
    const id = s.create('Serie'); await s.commit(id);
    const ic = path.join(root, 'i.png'); fs.writeFileSync(ic, 'x'); const cv = path.join(root, 'c.webp'); fs.writeFileSync(cv, 'x');
    const c = fakeClient('u1');
    const r = await submitLauncher(c, s, id, { description: 'Con portada', tags: [], photos: [], icon: ic, cover: cv });
    expect(c.files).toHaveLength(2);
    expect(c.rows[0].card.icon).toMatch(new RegExp(`^${r.id}/icono-.+\\.png$`));
    expect(c.rows[0].card.cover).toMatch(new RegExp(`^${r.id}/portada-.+\\.webp$`));
  });
  it('reenviar: icono nuevo reemplaza al viejo (y lo borra); sin elegir se conserva el de antes', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-ri-')); const s = new InstanceStore(root);
    const id = s.create('Serie'); await s.commit(id);
    const data = { community: [{ id: 'm', owner: 'u1', status: 'rechazado', card: { name: 'Viejo', photos: [], icon: 'm/icono-a.png', cover: 'm/portada-a.png' } }], community_reviews: [] };
    const form = { description: 'Otra vez', tags: [], photos: [] as string[] };
    const c = memClient('u1', data);
    await resubmitLauncher(c, s, 'm', id, form);
    expect(data.community[0].card).toMatchObject({ icon: 'm/icono-a.png', cover: 'm/portada-a.png' });
    expect(c.calls.uploaded).toEqual([]); expect(c.calls.removed).toEqual([]);
    data.community[0].status = 'rechazado';
    const ic = path.join(root, 'nuevo.png'); fs.writeFileSync(ic, 'x'); const c2 = memClient('u1', data);
    await resubmitLauncher(c2, s, 'm', id, { ...form, icon: ic });
    expect(c2.calls.uploaded).toHaveLength(1); expect(data.community[0].card.icon).toBe(c2.calls.uploaded[0]);
    expect(data.community[0].card.cover).toBe('m/portada-a.png');
    expect(c2.calls.removed).toEqual([['m/icono-a.png']]);
  });
  it('lista: firma el icono y la portada de cada ficha', async () => {
    const data = { community: [{ id: 'k', owner: 'u1', status: 'aprobado', created_at: '', card: { photos: ['k/foto-1.png'], icon: 'k/icono-a.png', cover: 'k/portada-a.png' } }], community_reviews: [] };
    const [it] = await listCommunity(memClient('u1', data), 'approved');
    expect(it).toMatchObject({ photo: 'https://firmado/k/foto-1.png', icon: 'https://firmado/k/icono-a.png', cover: 'https://firmado/k/portada-a.png' });
  });
  it('enlaza el envío con el proyecto de este equipo por su id de la nube', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cm-l-')); const s = new InstanceStore(root);
    expect(localIdFor(s, null)).toBeNull(); expect(localIdFor(s, 'nube-1')).toBeNull();
    const a = s.create('A'); await s.commit(a); const z = s.create('Z'); await s.commit(z);
    s.setSavedMeta(z, { cloudId: 'nube-1' });
    expect(localIdFor(s, 'nube-1')).toBe(z);
  });
});
