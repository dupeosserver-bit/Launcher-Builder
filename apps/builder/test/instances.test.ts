import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import crypto from 'node:crypto';
import { InstanceStore, invalidateTestInstall, prepareTestInstall, resolveConfigDir, planConfigImport } from '../src/main/instances';

let root: string; let s: InstanceStore; let src: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-b-')); s = new InstanceStore(root);
  src = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-src-'));
  fs.writeFileSync(path.join(src, 'a.jar'), 'A'); fs.writeFileSync(path.join(src, 'b.zip'), 'B');
});

describe('InstanceStore', () => {
  // Una instancia nueva es solo copia de trabajo (drafts/) hasta "Guardar" (commit): entonces pasa a instances/ y sale en la lista.
  it('crea, lista, guarda y borra', async () => {
    const id = s.create('Mi Serie');
    expect(fs.existsSync(path.join(root, 'drafts', id, 'pack', 'pack.json'))).toBe(true);
    expect(s.list()).toEqual([]); expect(s.isDirty(id)).toBe(false);   // vacía: aún no hay nada que guardar
    const { draft } = s.load(id); draft.minecraft = '1.20.1'; s.save(id, draft, 'version');
    expect(s.isDirty(id)).toBe(true);
    await s.commit(id);
    expect(fs.existsSync(path.join(root, 'instances', id, 'pack', 'pack.json'))).toBe(true);
    expect(s.list()).toMatchObject([{ id, name: 'Mi Serie', minecraft: '1.20.1', loader: 'vanilla' }]);
    expect(s.load(id).meta.lastStep).toBe('version'); expect(s.isDirty(id)).toBe(false);
    await s.remove(id); expect(s.list()).toEqual([]);
  });
  it('dos instancias con el mismo nombre tienen ids distintos', () => {
    expect(s.create('X')).not.toBe(s.create('X'));
  });
  it('addFiles copia, calcula sha1, rechaza extensión y no duplica', async () => {
    const id = s.create('X');
    let r = await s.addFiles(id, 'mods', [path.join(src, 'a.jar'), path.join(src, 'b.zip')]);
    expect(r.rejected).toEqual(['b.zip']);
    expect(r.draft.mods).toEqual([{ source: 'embedded', file: 'mods/a.jar', sha1: '6dcd4ce23d88e2ee9568ba546c007c63d9131c1b' }]);
    fs.writeFileSync(path.join(src, 'a.jar'), 'A2');
    r = await s.addFiles(id, 'mods', [path.join(src, 'a.jar')]);
    expect(r.draft.mods).toHaveLength(1); expect(r.draft.mods[0].sha1).not.toBe('6dcd4ce23d88e2ee9568ba546c007c63d9131c1b');
    const d = s.removeFile(id, 'mods', 'mods/a.jar');
    expect(d.mods).toEqual([]); expect(fs.existsSync(path.join(s.packDir(id), 'mods', 'a.jar'))).toBe(false);
  });
  it('setBranding guarda branding/logo.png y lo referencia', () => {
    const id = s.create('X'); const d = s.setBranding(id, 'logo', Buffer.from('png'));
    expect(d.launcherUi.logo).toBe('branding/logo.png');
    expect(s.brandingDataUrl(id, 'logo')).toBe('data:image/png;base64,' + Buffer.from('png').toString('base64'));
  });
  it('removeFile no sale de la carpeta del tipo', () => {
    const id = s.create('X'); expect(() => s.removeFile(id, 'mods', '../builder.json')).toThrow();
  });
  it('setBranding admite icono y clearBranding borra archivo y referencia', () => {
    const id = s.create('X');
    s.setBranding(id, 'icon', Buffer.from('ico')); s.setBranding(id, 'logo', Buffer.from('png'));
    expect(s.load(id).draft.launcherUi.icon).toBe('branding/icon.png');
    const d = s.clearBranding(id, 'logo');
    expect(d.launcherUi.logo).toBeUndefined(); expect(s.load(id).draft.launcherUi.logo).toBeUndefined();
    expect(fs.existsSync(path.join(s.packDir(id), 'branding', 'logo.png'))).toBe(false);
    expect(s.brandingDataUrl(id, 'icon')).toMatch(/^data:image\/png;base64,/);
    expect(() => s.clearBranding(id, 'background')).not.toThrow();
  });
  it('setMeta guarda la carpeta de publicación sin perder lastStep', () => {
    const id = s.create('X'); s.save(id, s.load(id).draft, 'export'); s.setMeta(id, { publishDir: 'C:/pub' });
    expect(s.load(id).meta).toMatchObject({ lastStep: 'export', publishDir: 'C:/pub' });
  });
  it('list incluye la miniatura del logo (de lo guardado)', async () => {
    const id = s.create('X'); await s.commit(id); expect(s.list()[0].logoUrl).toBeUndefined();
    s.setBranding(id, 'logo', Buffer.from('png')); expect(s.list()[0].logoUrl).toBeUndefined();   // aún sin guardar
    await s.commit(id); expect(s.list()[0].logoUrl).toMatch(/^data:image\/png/);
  });
});

describe('guardado automático y recuperación', () => {
  // persona02/09: cerrar la app antes de «Guardar» borraba el proyecto (cleanDrafts al arrancar).
  it('al arrancar, un proyecto nuevo sin guardar se recupera en vez de borrarse', async () => {
    const id = s.create('Mi pack'); s.save(id, { ...s.load(id).draft, minecraft: '1.21.1' }, 'version');
    const again = new InstanceStore(root);   // la app se cerró y se vuelve a abrir
    expect(await again.recoverDrafts()).toEqual(['Mi pack']);
    expect(again.list()).toMatchObject([{ id, name: 'Mi pack', minecraft: '1.21.1', lastStep: 'version' }]);
    expect(fs.readdirSync(path.join(root, 'drafts'))).toEqual([]);
  });
  it('los cambios sin guardar de un proyecto ya guardado se recuperan; sin cambios no se toca nada', async () => {
    const a = s.create('A'); await s.commit(a); const b = s.create('B'); await s.commit(b);
    await s.open(a); s.save(a, { ...s.load(a).draft, name: 'A cambiado' });
    await s.open(b);   // abierto pero sin cambios
    const again = new InstanceStore(root);
    expect(await again.recoverDrafts()).toEqual(['A cambiado']);
    expect(again.list().map(i => i.name).sort()).toEqual(['A cambiado', 'B']);
  });
  it('abrir un proyecto con una copia sin guardar sigue con ella (no la tira)', async () => {
    const id = s.create('X'); await s.commit(id);
    await s.open(id); s.save(id, { ...s.load(id).draft, name: 'Y' });
    const r = await s.open(id);
    expect(r.recovered).toBe(true); expect(r.draft.name).toBe('Y');
  });
  it('guardar otra vez no vuelve a copiar los archivos que no cambiaron', async () => {
    const id = s.create('X'); await s.addFiles(id, 'mods', [path.join(src, 'a.jar')]); await s.commit(id);
    const jar = () => path.join(root, 'instances', id, 'pack', 'mods', 'a.jar');
    const before = fs.statSync(jar()).ino;
    await s.open(id); s.save(id, { ...s.load(id).draft, name: 'Otro' }); await s.commit(id);
    expect(fs.statSync(jar()).ino).toBe(before);
    expect(s.list()[0].name).toBe('Otro'); expect(fs.readFileSync(jar(), 'utf8')).toBe('A');
  });
  it('los pasos abiertos se recuerdan, también en lo guardado', async () => {
    const id = s.create('X'); await s.commit(id); await s.open(id);
    s.save(id, s.load(id).draft, 'software'); s.save(id, s.load(id).draft, 'export');
    expect(s.list()[0]).toMatchObject({ lastStep: 'export', visited: ['software', 'export'] });
    expect(s.isDirty(id)).toBe(false);   // cambiar de paso no es un cambio
  });
});

describe('overrides', () => {
  const tree = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-cfg-'));
    fs.mkdirSync(path.join(d, 'jei'), { recursive: true });
    fs.writeFileSync(path.join(d, 'a.toml'), 'a=1'); fs.writeFileSync(path.join(d, 'jei', 'jei-client.ini'), 'x');
    return d;
  };
  it('addOverrideTree copia el árbol bajo overrides/<prefix> con sha1', async () => {
    const id = s.create('X'); const r = await s.addOverrideTree(id, tree(), 'config');
    expect(r.count).toBe(2);
    expect(r.draft.overrides.map(o => o.path)).toEqual(['config/a.toml', 'config/jei/jei-client.ini']);
    expect(fs.readFileSync(path.join(s.packDir(id), 'overrides', 'config', 'a.toml'), 'utf8')).toBe('a=1');
    expect(r.draft.overrides[0].sha1).toBe(crypto.createHash('sha1').update('a=1').digest('hex'));
  });
  it('reimportar no duplica y removeOverrides limpia el prefijo', async () => {
    const id = s.create('X'); const t = tree();
    await s.addOverrideTree(id, t, 'config'); await s.addOverrideTree(id, t, 'config');
    await s.addOverrideTree(id, t, '', rel => rel === 'a.toml');
    expect(s.load(id).draft.overrides.map(o => o.path)).toEqual(['a.toml', 'config/a.toml', 'config/jei/jei-client.ini']);
    const d = s.removeOverrides(id, 'config');
    expect(d.overrides.map(o => o.path)).toEqual(['a.toml']);
    expect(fs.existsSync(path.join(s.packDir(id), 'overrides', 'config'))).toBe(false);
  });
  it('resolveConfigDir usa la subcarpeta config/ si eligen .minecraft (Review Focus 3)', () => {
    const mc = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-mc-')); fs.mkdirSync(path.join(mc, 'config'));
    expect(resolveConfigDir(mc)).toBe(path.join(mc, 'config'));
    expect(resolveConfigDir(path.join(mc, 'config'))).toBe(path.join(mc, 'config'));
  });
});

it('invalidateTestInstall fuerza reinstalar conservando la lista de archivos', () => {
  const g = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-g-'));
  fs.writeFileSync(path.join(g, '.lp-installed.json'), JSON.stringify({ packVersion: '1.0.0', files: ['x'] }));
  invalidateTestInstall(g);
  expect(JSON.parse(fs.readFileSync(path.join(g, '.lp-installed.json'), 'utf8'))).toEqual({ packVersion: '', files: ['x'] });
  invalidateTestInstall(path.join(g, 'nada')); // sin marcador: no falla
});

it('prepareTestInstall solo invalida si el pack cambió desde la última prueba', () => {
  const g = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-g-')); const marker = path.join(g, '.lp-installed.json');
  const mark = () => fs.writeFileSync(marker, JSON.stringify({ packVersion: '1.0.0', files: [] }));
  const pv = () => JSON.parse(fs.readFileSync(marker, 'utf8')).packVersion;
  prepareTestInstall(g, { a: 1 }); mark();           // primera prueba: instala y deja marcador
  prepareTestInstall(g, { a: 1 }); expect(pv()).toBe('1.0.0');   // mismo pack: ruta rápida, sin red
  prepareTestInstall(g, { a: 2 }); expect(pv()).toBe('');        // pack cambiado: reinstalar
});

describe('configs de mods', () => {
  const mk = (rel: string, txt = 'x') => { const p = path.join(src, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, txt); return p; };
  it('planifica archivos y carpetas respetando la estructura', () => {
    mk('config/sodium-options.json'); mk('config/jei/jei.toml'); mk('iris.properties'); mk('mods/x.jar'); mk('kubejs/s.js');
    const plan = planConfigImport([path.join(src, 'config'), path.join(src, 'iris.properties'), path.join(src, 'kubejs')], 'config');
    expect(plan.items.map(i => i.rel).sort()).toEqual(['config/iris.properties', 'config/jei/jei.toml', 'config/kubejs/s.js', 'config/sodium-options.json']);
    const root2 = planConfigImport([path.join(src, 'kubejs'), path.join(src, 'mods')], '');
    expect(root2.items.map(i => i.rel)).toEqual(['kubejs/s.js']);
    expect(root2.skipped).toEqual(['mods/x.jar']);
  });
  it('detecta conflictos y sobrescribe u omite', async () => {
    const id = s.create('Cfg'); mk('config/a.json', 'v1');
    await s.addConfigs(id, planConfigImport([path.join(src, 'config')], 'config'), false);
    mk('config/a.json', 'v2'); mk('config/b.json');
    const plan = planConfigImport([path.join(src, 'config')], 'config');
    expect(s.overrideConflicts(id, plan)).toEqual(['config/a.json']);
    const keep = await s.addConfigs(id, plan, false);
    expect(keep.skipped).toEqual(['config/a.json']); expect(keep.count).toBe(1);
    expect(fs.readFileSync(path.join(s.packDir(id), 'overrides/config/a.json'), 'utf8')).toBe('v1');
    await s.addConfigs(id, plan, true);
    expect(fs.readFileSync(path.join(s.packDir(id), 'overrides/config/a.json'), 'utf8')).toBe('v2');
    const d = s.removeOverride(id, 'config/b.json');
    expect(d.overrides.map(o => o.path)).toEqual(['config/a.json']);
  });
});
