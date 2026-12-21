import { describe, it, expect } from 'vitest';
import { DEFAULT_LOGIN_LAYOUT, WIDGETS, newWidget, normalizeLayout, normalizeLoginLayout, mediaRefs, isDeletable, LayoutSchema, LayoutItemSchema } from '../../src/layout/layout';
import { PackSchema } from '../../src/pack/schema';

const base = { schema: 1, id: 'serie', name: 'Serie', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 2048, maxMb: 4096 } };

describe('Bloques con datos', () => {
  it('cada bloque nuevo es válido, se puede borrar y no tapa los integrados', () => {
    let items = normalizeLayout(undefined).items;
    for (const k of WIDGETS) { const w = newWidget(items, k, { src: 'pack:branding/layout/a.png' }); expect(LayoutItemSchema.safeParse(w).success).toBe(true); expect(isDeletable(w)).toBe(true); items = [...items, w]; }
    const l = normalizeLayout({ version: 1, items });
    expect(l.items.filter(i => (WIDGETS as readonly string[]).includes(i.kind))).toHaveLength(WIDGETS.length);
    expect(l.items.some(i => i.kind === 'play')).toBe(true);
  });
  it('la galería guarda sus imágenes y la limpieza no las borra', () => {
    const g = { ...newWidget([], 'gallery', { src: 'pack:branding/layout/a.png' }), srcs: ['pack:branding/layout/a.png', 'pack:branding/layout/b.png'] };
    expect(mediaRefs({ version: 1, items: [g] })).toEqual(['pack:branding/layout/a.png', 'pack:branding/layout/b.png']);
    expect(LayoutSchema.safeParse({ version: 1, items: [{ ...g, srcs: ['pack:../fuera.png'] }] }).success).toBe(false);
  });
});

describe('Pantalla de entrada con bloques', () => {
  it('trae los botones para entrar y no deja quitar «Sin premium»', () => {
    const l = normalizeLoginLayout(undefined); expect(l).toEqual(DEFAULT_LOGIN_LAYOUT);
    const sin = normalizeLoginLayout({ version: 1, items: [{ id: 'loginOffline', kind: 'loginOffline', x: 50, y: 50, hidden: true }] });
    expect(sin.items.find(i => i.kind === 'loginOffline')?.hidden).toBeUndefined();
    expect(sin.items.some(i => i.kind === 'loginMs')).toBe(true);   // los que faltan vuelven
    expect(sin.items.some(i => i.kind === 'play')).toBe(false);     // y no se mezclan los del menú
  });
});

describe('Requisitos y redes en el pack', () => {
  it('acepta requisitos por sistema y redes https', () => {
    const p = PackSchema.parse({ ...base, launcherUi: { requirements: { windows: { min: { os: 'Windows 10' }, rec: { os: 'Windows 11' } } },
      socials: [{ icon: 'soundcloud', url: 'https://soundcloud.com/serie' }], login: { style: 'blocks' } } });
    expect(p.launcherUi.requirements.windows?.rec.os).toBe('Windows 11'); expect(p.launcherUi.login.style).toBe('blocks');
  });
  it('rechaza enlaces que no son https y campos raros', () => {
    expect(PackSchema.safeParse({ ...base, launcherUi: { socials: [{ icon: 'web', url: 'javascript:alert(1)' }] } }).success).toBe(false);
    expect(PackSchema.safeParse({ ...base, launcherUi: { requirements: { windows: { min: { virus: 'x' }, rec: {} } } } }).success).toBe(false);
  });
});
