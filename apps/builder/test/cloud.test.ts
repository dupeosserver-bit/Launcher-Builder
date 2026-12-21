import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { InstanceStore } from '../src/main/instances';
import { syncProjects, markDeleted, type CloudRow, type CloudTable } from '../src/main/cloud';

// Tabla falsa en memoria (lo que haría Supabase con RLS para un solo dueño).
function fakeTable(owner: string | null = 'u1', withFiles = false) {
  const rows = new Map<string, CloudRow>(); const files = new Map<string, Buffer>(); const uploads: string[] = [];
  const t: CloudTable & { rows: Map<string, CloudRow>; files: Map<string, Buffer>; uploads: string[] } = { rows, files, uploads,
    owner: async () => owner, list: async () => [...rows.values()],
    upsert: async r => { rows.set(r.id, JSON.parse(JSON.stringify(r))); }, remove: async id => { rows.delete(id); },
    ...(withFiles ? { putFile: async (p: string, d: Buffer) => { files.set(p, d); uploads.push(p); },
      getFile: async (p: string) => { const b = files.get(p); if (!b) throw new Error('404'); return b; } } : {}) };
  return t;
}
const sha1 = (b: Buffer) => require('node:crypto').createHash('sha1').update(b).digest('hex');
let root: string; let s: InstanceStore;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cloud-')); s = new InstanceStore(root); });
const mk = async (name: string) => { const id = s.create(name); await s.commit(id); return id; };

describe('Proyectos en la nube', () => {
  it('sin sesión no hace nada', async () => {
    await mk('Serie'); const t = fakeTable(null);
    expect(await syncProjects(s, root, t)).toEqual({ pushed: 0, pulled: 0, created: 0, deleted: 0 }); expect(t.rows.size).toBe(0);
  });
  it('sube los proyectos de la PC y la segunda vez no repite', async () => {
    const id = await mk('Mexicanland'); const t = fakeTable();
    expect((await syncProjects(s, root, t)).pushed).toBe(1);
    const [row] = t.rows.values(); expect(row).toMatchObject({ name: 'Mexicanland', device: 'pc', pack_version: '1.0.0' });
    expect(row.data.launcherUi.accentColor).toMatch(/^#/); expect(s.savedData(id).meta.cloudId).toBe(row.id);
    expect((await syncProjects(s, root, t)).pushed).toBe(0);
  });
  it('trae lo que se cambió en el celular', async () => {
    const id = await mk('Serie'); const t = fakeTable(); await syncProjects(s, root, t);
    const [row] = t.rows.values();
    t.rows.set(row.id, { ...row, name: 'Serie 2', pack_version: '1.1.0', device: 'celular',
      data: { ...row.data, draft: { ...row.data.draft, name: 'Serie 2', packVersion: '1.1.0', launcherUi: { ...row.data.draft.launcherUi, accentColor: '#112233' } } },
      updated_at: new Date(Date.now() + 60000).toISOString() });
    expect((await syncProjects(s, root, t)).pulled).toBe(1);
    const { draft } = s.savedData(id); expect(draft.name).toBe('Serie 2'); expect(draft.packVersion).toBe('1.1.0'); expect(draft.launcherUi.accentColor).toBe('#112233');
  });
  it('crea en la PC los launchers hechos en el celular', async () => {
    const t = fakeTable(); t.rows.set('c1', { id: 'c1', name: 'Desde el cel', game: 'minecraft', pack_version: '1.0.0', data: {}, device: 'celular', updated_at: new Date().toISOString() });
    expect((await syncProjects(s, root, t)).created).toBe(1);
    expect(s.list()).toMatchObject([{ name: 'Desde el cel' }]);
    expect((await syncProjects(s, root, t)).created).toBe(0);
  });
  it('lo borrado en la PC se borra de la nube y no revive', async () => {
    const id = await mk('Borrar'); const t = fakeTable(); await syncProjects(s, root, t);
    markDeleted(root, s.savedData(id).meta.cloudId); await s.remove(id);
    expect((await syncProjects(s, root, t)).deleted).toBe(1); expect(t.rows.size).toBe(0); expect(s.list()).toEqual([]);
  });
  it('dos proyectos con la misma fila de la nube se separan: cada uno queda con la suya', async () => {
    const a = await mk('Vanilla'); const t = fakeTable(); await syncProjects(s, root, t);
    const shared = s.savedData(a).meta.cloudId!;
    const b = await mk('Con mods'); s.setSavedMeta(b, { cloudId: shared, cloudOwner: 'u1', cloudAt: 1, updatedAt: Date.now() + 10000 });
    await syncProjects(s, root, t);
    const ida = s.savedData(a).meta.cloudId, idb = s.savedData(b).meta.cloudId;
    expect(idb).toBe(shared); expect(ida).not.toBe(shared); expect(t.rows.size).toBe(2);
    expect(t.rows.get(ida!)!.name).toBe('Vanilla'); expect(t.rows.get(idb!)!.name).toBe('Con mods');
    expect(s.savedData(a).draft.name).toBe('Vanilla');   // nada se mezcló
  });
  it('si el más reciente es el que no subió la fila, su contenido reemplaza al del otro (sin mezclar)', async () => {
    const a = await mk('Con mods'); const t = fakeTable(); await syncProjects(s, root, t);
    const shared = s.savedData(a).meta.cloudId!; const at = s.savedData(a).meta.cloudAt!;
    const b = await mk('Vanilla'); s.setSavedMeta(b, { cloudId: shared, cloudOwner: 'u1', cloudAt: at, updatedAt: at + 50 });   // b más reciente, sin cambios «nuevos»
    await syncProjects(s, root, t);
    expect(s.savedData(b).meta.cloudId).toBe(shared); expect(t.rows.get(shared)!.name).toBe('Vanilla');
    expect(s.savedData(b).draft.name).toBe('Vanilla'); expect(s.savedData(a).draft.name).toBe('Con mods');
    expect(t.rows.get(s.savedData(a).meta.cloudId!)!.name).toBe('Con mods');
  });
  it('una fila vieja (solo resumen) se sube completa aunque no haya cambios en la PC', async () => {
    const id = await mk('Antigua'); const t = fakeTable(); await syncProjects(s, root, t);
    const [row] = t.rows.values(); const at = s.savedData(id).meta.cloudAt!;
    t.rows.set(row.id, { ...row, data: { name: 'Antigua', launcherUi: { accentColor: '#e11d48' } }, updated_at: new Date(at).toISOString() });
    expect((await syncProjects(s, root, t)).pushed).toBe(1);
    expect(t.rows.get(row.id)!.data).toMatchObject({ v: 2, draft: { name: 'Antigua' } });
    expect((await syncProjects(s, root, t)).pushed).toBe(0);
  });
  it('proyectos con el formato viejo (solo resumen) se siguen entendiendo', async () => {
    const id = await mk('Vieja'); const t = fakeTable(); await syncProjects(s, root, t);
    const [row] = t.rows.values();
    t.rows.set(row.id, { ...row, name: 'Vieja 2', device: 'celular', data: { name: 'Vieja 2', launcherUi: { accentColor: '#445566' } }, updated_at: new Date(Date.now() + 60000).toISOString() });
    await syncProjects(s, root, t); expect(s.savedData(id).draft).toMatchObject({ name: 'Vieja 2', launcherUi: { accentColor: '#445566' } });
  });
  it('proyecto completo: el celular cambia versión, RAM y mods; la PC baja el logo nuevo', async () => {
    const id = await mk('Completa'); const t = fakeTable('u1', true);
    const work = await s.open(id); fs.mkdirSync(path.join(s.packDir(id), 'branding'), { recursive: true });
    fs.writeFileSync(path.join(s.packDir(id), 'branding', 'logo.png'), 'logo-pc'); s.save(id, { ...work.draft, launcherUi: { ...work.draft.launcherUi, logo: 'branding/logo.png' } }); await s.commit(id);
    await syncProjects(s, root, t);
    const [row] = t.rows.values(); expect(row.data.v).toBe(2); expect(Object.keys(row.data.files)).toEqual(['branding/logo.png']);
    expect(t.uploads).toEqual([`u1/${row.id}/branding/logo.png`]);
    // Segunda vez: el logo no cambió, no se vuelve a subir.
    s.setSavedMeta(id, { updatedAt: Date.now() + 5000 }); await syncProjects(s, root, t); expect(t.uploads).toHaveLength(1);
    // El celular: Minecraft 1.21.1 con Fabric, 6 GB, un mod de Modrinth y otro logo.
    const cur = t.rows.get(row.id)!; const logo = Buffer.from('logo-cel');
    t.files.set(`u1/${row.id}/branding/logo.png`, logo);
    const mod = { source: 'modrinth', projectId: 'AANobbMI', versionId: 'v1', file: 'mods/sodium.jar', url: 'https://cdn.modrinth.com/x.jar', sha1: 'b'.repeat(40) };
    t.rows.set(row.id, { ...cur, device: 'celular', updated_at: new Date(Date.now() + 120000).toISOString(),
      data: { ...cur.data, files: { 'branding/logo.png': { sha1: sha1(logo), size: logo.length } },
        draft: { ...cur.data.draft, minecraft: '1.21.1', loader: { type: 'fabric', version: '0.16.9' }, memory: { minMb: 2048, maxMb: 6144 }, mods: [mod] } } });
    expect((await syncProjects(s, root, t)).pulled).toBe(1);
    const { draft } = s.savedData(id);
    expect(draft).toMatchObject({ minecraft: '1.21.1', loader: { type: 'fabric', version: '0.16.9' }, memory: { maxMb: 6144 }, mods: [mod] });
    expect(fs.readFileSync(path.join(root, 'instances', id, 'pack', 'branding', 'logo.png'), 'utf8')).toBe('logo-cel');
    expect(fs.readFileSync(path.join(s.packDir(id), 'branding', 'logo.png'), 'utf8')).toBe('logo-cel');   // también la copia abierta
  });
  it('un archivo de la nube con ruta fuera de branding/ no se baja', async () => {
    const id = await mk('Segura'); const t = fakeTable('u1', true); await syncProjects(s, root, t);
    const [row] = t.rows.values(); t.files.set(`u1/${row.id}/../../evil.txt`, Buffer.from('x'));
    t.rows.set(row.id, { ...row, updated_at: new Date(Date.now() + 60000).toISOString(), data: { ...row.data, files: { '../../evil.txt': { sha1: sha1(Buffer.from('x')), size: 1 } } } });
    await syncProjects(s, root, t); expect(fs.existsSync(path.join(root, 'instances', 'evil.txt'))).toBe(false); expect(s.savedData(id).meta.cloudFiles).toEqual({});
  });
  it('no mezcla proyectos de otra cuenta', async () => {
    await mk('De u1'); await syncProjects(s, root, fakeTable('u1'));
    const t2 = fakeTable('u2'); expect((await syncProjects(s, root, t2)).pushed).toBe(0); expect(t2.rows.size).toBe(0);
  });
  // Falla real: al abrir «Mis proyectos» empieza una sincronización; si se borra un proyecto mientras corre, su fila
  // (ya leída de la nube) no tenía proyecto en la PC y se volvía a crear como uno vacío con el mismo nombre.
  it('borrar mientras se sincroniza no lo vuelve a crear vacío', async () => {
    const keep = await mk('Mexicanland'); const del = await mk('Mexicanland'); const t = fakeTable(); await syncProjects(s, root, t);
    const list = t.list; let once = true;
    t.list = async () => { const rows = await list(); if (once) { once = false; markDeleted(root, s.savedData(del).meta.cloudId); await s.remove(del); } return rows; };
    const r = await syncProjects(s, root, t);
    expect(r.created).toBe(0); expect(s.list().map(i => i.id)).toEqual([keep]);
    await syncProjects(s, root, t); expect(s.list().map(i => i.id)).toEqual([keep]); expect(t.rows.size).toBe(1);
  });
  it('borrar un proyecto nuevo mientras se suben sus archivos no deja fila ni lo vuelve a crear', async () => {
    const id = await mk('Mexicanland'); const t = fakeTable(); const up = t.upsert; let once = true;
    t.upsert = async row => { if (once) { once = false; await s.remove(id); } return up(row); };   // aún sin cloudId: no hay marca de borrado
    await syncProjects(s, root, t); expect(t.rows.size).toBe(0);
    const r = await syncProjects(s, root, t); expect(r.created).toBe(0); expect(s.list()).toEqual([]); expect(t.rows.size).toBe(0);
  });
  // Falla real 2: mientras «Guardar» reemplaza la carpeta guardada, el proyecto no aparece en la lista; la sincronización
  // creaba una copia desde su fila. Mientras haya algo guardándose, las filas sin proyecto se dejan para la próxima vez.
  it('si se sincroniza a mitad de un «Guardar», no crea una copia ni borra la fila del proyecto', async () => {
    const id = await mk('Mexicanland'); const t = fakeTable(); await syncProjects(s, root, t);
    const saved = path.join(root, 'instances', id); const away = path.join(root, 'away'); let release!: () => void;
    // «Guardar» en curso, en el instante en que la carpeta guardada no está (se aparta antes de poner la nueva).
    const p = (s as any).serial(id, async () => { fs.renameSync(saved, away); await new Promise<void>(res => { release = res; }); fs.renameSync(away, saved); });
    await new Promise(res => setTimeout(res, 20));
    const r = await syncProjects(s, root, t); release(); await p;
    expect(r.created).toBe(0); expect(r.deleted).toBe(0); expect(t.rows.size).toBe(1); expect(s.list().map(i => i.id)).toEqual([id]);
  });
  it('una fila que subió esta PC y ya no tiene proyecto aquí se borra de la nube, no se crea vacía', async () => {
    const id = await mk('Copia'); const t = fakeTable(); await syncProjects(s, root, t);
    await s.remove(id);   // sin marca de borrado (p. ej. se borró a mitad de una subida)
    const r = await syncProjects(s, root, t);
    expect(r.created).toBe(0); expect(s.list()).toEqual([]); expect(t.rows.size).toBe(0);
  });

  // Mods de otros juegos guardados desde el celular (data.gameMods): la PC los lee, los conserva al subir y no los borra.
  const gm = (id: string, title: string) => ({ source: 'nexus', projectId: id, title, addedAt: '2026-11-12T00:00:00.000Z' });
  it('conserva los mods guardados desde el celular al subir un cambio de la PC', async () => {
    const id = await mk('Mis mods 7D'); s.patchSavedDraft(id, d => ({ ...d, game: '7dtd' })); const t = fakeTable(); await syncProjects(s, root, t);
    const [row] = t.rows.values();
    t.rows.set(row.id, { ...row, data: { ...row.data, gameMods: [gm('100', 'Mod A')] }, device: 'celular', updated_at: new Date(Date.now() + 60000).toISOString() });
    expect((await syncProjects(s, root, t)).pulled).toBe(1);
    expect(s.savedData(id).meta.gameMods).toMatchObject([{ source: 'nexus', projectId: '100', title: 'Mod A' }]);
    // Otro mod guardado en el celular y luego un cambio en la PC (más reciente): al subir no se pierde ninguno.
    const r2 = t.rows.get(row.id)!;
    t.rows.set(row.id, { ...r2, data: { ...r2.data, gameMods: [gm('100', 'Mod A'), gm('200', 'Mod B')] } });
    s.patchSavedDraft(id, d => ({ ...d, name: 'Mis mods 7D v2' })); s.setSavedMeta(id, { updatedAt: Date.now() + 120000 });
    expect((await syncProjects(s, root, t)).pushed).toBe(1);
    const up = t.rows.get(row.id)!;
    expect(up.data.draft.name).toBe('Mis mods 7D v2');
    expect(up.data.gameMods.map((x: any) => x.projectId)).toEqual(['100', '200']);
    expect(s.savedData(id).meta.gameMods!.map(x => x.projectId)).toEqual(['100', '200']);
  });
  it('un proyecto de Bedrock u otro juego creado en el celular llega con su juego (no como Minecraft)', async () => {
    const t = fakeTable(); const at = new Date().toISOString();
    t.rows.set('b1', { id: 'b1', name: 'Mi Bedrock', game: 'bedrock', pack_version: '1.0.0', data: {}, device: 'celular', updated_at: at });
    t.rows.set('d1', { id: 'd1', name: 'Mis 7 Days', game: '7dtd', pack_version: '1.0.0', device: 'celular', updated_at: at,
      data: { v: 2, draft: { name: 'Mis 7 Days', game: '7dtd' }, gameMods: [gm('300', 'Mod C'), { source: 'raro', projectId: '../x' }] } });
    expect((await syncProjects(s, root, t)).created).toBe(2);
    const byName = Object.fromEntries(s.list().map(x => [x.name, x]));
    expect(byName['Mi Bedrock'].game).toBe('bedrock'); expect(byName['Mis 7 Days'].game).toBe('7dtd');
    const d7 = s.savedData(byName['Mis 7 Days'].id);
    expect((d7.draft as any).steamAppId).toBe(251570);
    expect(d7.meta.gameMods).toMatchObject([{ projectId: '300', title: 'Mod C' }]);   // lo inválido se ignora
  });
  it('un juego desconocido de la nube no se aplica: queda Minecraft', async () => {
    const t = fakeTable(); t.rows.set('x1', { id: 'x1', name: 'Raro', game: '../../evil', pack_version: '1.0.0', data: {}, device: 'celular', updated_at: new Date().toISOString() });
    await syncProjects(s, root, t); expect(s.list()[0].game).toBe('minecraft');
  });
  it('el juego de un proyecto que ya existe en la PC no lo cambia la nube', async () => {
    const id = await mk('Java'); const t = fakeTable(); await syncProjects(s, root, t);
    const [row] = t.rows.values();
    t.rows.set(row.id, { ...row, game: 'bedrock', data: { ...row.data, draft: { ...row.data.draft, game: 'bedrock' } }, updated_at: new Date(Date.now() + 60000).toISOString() });
    await syncProjects(s, root, t); expect(s.savedData(id).draft.game).toBe('minecraft');
  });
});
