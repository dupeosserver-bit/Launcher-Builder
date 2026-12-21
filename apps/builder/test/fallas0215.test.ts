// Fallas de la revisión de la 0.2.15: guardado a medias, overrides de caché y proyectos vacíos.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { InstanceStore } from '../src/main/instances';

let root: string; let s: InstanceStore;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-f-')); s = new InstanceStore(root); });
afterEach(() => { vi.restoreAllMocks(); });

describe('guardar a medias no pierde cambios', () => {
  it('si la app muere mientras copia, el borrador sigue con cambios y se recupera al arrancar', async () => {
    const id = s.create('X'); s.save(id, { ...s.load(id).draft, minecraft: '1.20.1' }); await s.commit(id);
    await s.open(id); s.save(id, { ...s.load(id).draft, name: 'Nuevo' });
    const copy = fs.promises.copyFile;
    vi.spyOn(fs.promises, 'copyFile').mockImplementation(async (a, b, m) => {
      if (String(b).includes('.saving')) throw new Error('la app se cerró');
      return copy(a, b, m);
    });
    await expect(s.commit(id)).rejects.toThrow();
    vi.restoreAllMocks();
    expect(s.isDirty(id)).toBe(true);
    const again = new InstanceStore(root);
    expect(await again.recoverDrafts()).toEqual(['Nuevo']);
    expect(again.list()[0].name).toBe('Nuevo');
  });
  it('un borrador marcado sin cambios pero más nuevo que lo guardado también se recupera', async () => {
    const id = s.create('X'); s.save(id, { ...s.load(id).draft, minecraft: '1.20.1' }); await s.commit(id);
    await s.open(id); s.save(id, { ...s.load(id).draft, name: 'Nuevo' });
    s.setMeta(id, { dirty: false, updatedAt: Date.now() + 60_000 });   // lo que dejaba una versión anterior al caerse
    const again = new InstanceStore(root);
    expect(await again.recoverDrafts()).toEqual(['Nuevo']);
    expect(again.list()[0].name).toBe('Nuevo');
  });
});

describe('limpiar overrides de caché', () => {
  it('no pisa un cambio hecho mientras borraba archivos', async () => {
    const id = s.create('X');
    const junk = { path: 'logs/latest.log', sha1: 'a'.repeat(40), size: 1 };
    const keep = { path: 'config/a.cfg', sha1: 'b'.repeat(40), size: 1 };
    s.save(id, { ...s.load(id).draft, overrides: [junk, keep] as never });
    const p = (s as unknown as { pruneCacheOverrides(id: string): Promise<void> }).pruneCacheOverrides(id);
    s.save(id, { ...s.load(id).draft, name: 'Cambiado' });
    await p;
    const after = s.load(id).draft;
    expect(after.name).toBe('Cambiado');
    expect(after.overrides.map(o => o.path)).toEqual(['config/a.cfg']);
  });
});

describe('proyecto nuevo sin tocar', () => {
  it('no cuenta como cambio: al arrancar se descarta, no queda un proyecto vacío', async () => {
    const id = s.create('Nuevo launcher');
    expect(s.isDirty(id)).toBe(false);
    s.save(id, s.load(id).draft, 'software');   // el asistente cambia de paso sin tocar nada
    expect(s.isDirty(id)).toBe(false);
    const again = new InstanceStore(root);
    expect(await again.recoverDrafts()).toEqual([]);
    expect(again.list()).toEqual([]);
    expect(fs.readdirSync(path.join(root, 'drafts'))).toEqual([]);
  });
  it('en cuanto cambia algo, sí cuenta como cambio y se guarda', async () => {
    const id = s.create('Nuevo launcher');
    s.save(id, { ...s.load(id).draft, minecraft: '1.21.1' });
    expect(s.isDirty(id)).toBe(true);
    expect(await new InstanceStore(root).recoverDrafts()).toEqual(['Nuevo launcher']);
  });
  it('con un archivo añadido (logo, mod…) ya no está vacío', async () => {
    const id = s.create('Nuevo launcher');
    fs.mkdirSync(path.join(root, 'drafts', id, 'pack', 'branding'), { recursive: true });
    fs.writeFileSync(path.join(root, 'drafts', id, 'pack', 'branding', 'logo.png'), 'x');
    expect(s.isDirty(id)).toBe(true);
  });
});
