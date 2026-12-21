import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, normalizeLayout } from '../../src/layout/layout';
import {
  ANCHORS, MENU_H, MENU_W, MenuLayoutSchema, anchorFrac, blockBaseSize, blockScale, duplicateElement, elementRect, localText,
  menuMediaRefs, migrateLayout, moveLayer, nearestAnchor, newMenuElement, normalizeMenuLayout, reanchor, rectToElement, snapGrid, snapRect,
} from '../../src/layout/menuLayout';
import { PackSchema } from '../../src/pack/schema';

const center = (r: { left: number; top: number; w: number; h: number }) => ({ x: r.left + r.w / 2, y: r.top + r.h / 2 });

describe('anclas', () => {
  it('las 9 anclas van de 0 a 1 en filas', () => {
    expect(anchorFrac('tl')).toEqual({ fx: 0, fy: 0 });
    expect(anchorFrac('c')).toEqual({ fx: 0.5, fy: 0.5 });
    expect(anchorFrac('br')).toEqual({ fx: 1, fy: 1 });
    expect(anchorFrac('t')).toEqual({ fx: 0.5, fy: 0 });
    expect(anchorFrac('l')).toEqual({ fx: 0, fy: 0.5 });
  });
  it('centro: el elemento queda en medio a cualquier tamaño de ventana', () => {
    const el = { anchor: 'c' as const, x: 0, y: -46, w: 260, h: 64 };
    expect(center(elementRect(el, MENU_W, MENU_H))).toEqual({ x: 550, y: 340 - 46 });
    const big = elementRect(el, 2200, 1360);   // ventana al doble: todo al doble y sigue en medio
    expect(center(big)).toEqual({ x: 1100, y: 680 - 92 });
    expect(big.w).toBe(520);
  });
  it('abajo a la derecha: se queda pegado a esa esquina al agrandar la ventana', () => {
    const el = { anchor: 'br' as const, x: -20, y: -20, w: 100, h: 40 };
    const r = elementRect(el, MENU_W, MENU_H);
    expect(r.left + r.w).toBe(MENU_W - 20); expect(r.top + r.h).toBe(MENU_H - 20);
    const wide = elementRect(el, 1600, 680);   // más ancha, misma altura: k = 1
    expect(wide.left + wide.w).toBe(1600 - 20);
  });
  it('rectToElement es lo contrario de elementRect con cualquier ancla', () => {
    for (const a of ANCHORS) {
      const el = { anchor: a, x: 33, y: -12, w: 150, h: 70 };
      for (const [W, H] of [[1100, 680], [1500, 900], [400, 720]]) {
        const back = rectToElement(a, elementRect(el, W, H), W, H);
        expect(back.x).toBeCloseTo(33, 0); expect(back.y).toBeCloseTo(-12, 0);
        expect(back.w).toBeCloseTo(150, 0); expect(back.h).toBeCloseTo(70, 0);
      }
    }
  });
  it('cambiar el ancla no mueve el elemento', () => {
    const el = newMenuElement([], 'button');
    const before = elementRect(el, MENU_W, MENU_H);
    const moved = reanchor({ ...el, x: 100, y: 50 }, 'tl');
    const r = elementRect(moved, MENU_W, MENU_H);
    expect(r.left).toBeCloseTo(before.left + 100); expect(r.top).toBeCloseTo(before.top + 50);
    expect(moved.anchor).toBe('tl');
  });
  it('ancla más cercana por tercios', () => {
    expect(nearestAnchor(10, 10, 1100, 680)).toBe('tl');
    expect(nearestAnchor(550, 340, 1100, 680)).toBe('c');
    expect(nearestAnchor(1000, 600, 1100, 680)).toBe('br');
    expect(nearestAnchor(550, 650, 1100, 680)).toBe('b');
  });
});

describe('cuadrícula y guías', () => {
  it('pega a la cuadrícula', () => { expect(snapGrid(37, 25)).toBe(25); expect(snapGrid(38, 25)).toBe(50); expect(snapGrid(38, 0)).toBe(38); });
  it('se pega al centro del área y marca la guía', () => {
    const r = snapRect({ left: 420, top: 100, w: 260, h: 64 }, [], 1100, 680);   // centro en 550 justo
    expect(r.rect.left).toBe(420); expect(r.gx).toEqual([550]);
    const near = snapRect({ left: 424, top: 100, w: 260, h: 64 }, [], 1100, 680);   // a 4 px del centro
    expect(near.rect.left).toBe(420); expect(near.gx).toEqual([550]);
  });
  it('se pega al borde de otro elemento y no se pega lejos', () => {
    const other = { left: 100, top: 300, w: 200, h: 50 };
    const r = snapRect({ left: 303, top: 200, w: 80, h: 30 }, [other], 1100, 680);
    expect(r.rect.left).toBe(300);
    const far = snapRect({ left: 330, top: 200, w: 80, h: 30 }, [other], 1100, 680);
    expect(far.rect.left).toBe(330); expect(far.gx).toEqual([]);
  });
});

describe('elementos y capas', () => {
  it('nuevo botón: válido, con acción Jugar y texto ES/EN', () => {
    const b = newMenuElement([], 'button');
    expect(b.action).toEqual({ type: 'play' }); expect(b.text).toEqual({ es: 'JUGAR', en: 'PLAY' });
    expect(b.id).toBe('button-1');
    expect(newMenuElement([b], 'button').id).toBe('button-2');
  });
  it('duplicar: id nuevo, movido y encima', () => {
    const a = newMenuElement([], 'text'); const items = [a, { ...newMenuElement([a], 'image'), z: 7 }];
    const d = duplicateElement(items, a);
    expect(d.id).not.toBe(a.id); expect(d.x).toBe(a.x + 20); expect(d.z).toBe(8);
  });
  it('subir y bajar capas sin empates', () => {
    const a = { ...newMenuElement([], 'text'), id: 'a', z: 1 }, b = { ...a, id: 'b', z: 2 }, c = { ...a, id: 'c', z: 3 };
    const up = moveLayer([a, b, c], 'a', 1);
    expect(Object.fromEntries(up.map(e => [e.id, e.z]))).toEqual({ a: 2, b: 1, c: 3 });
    expect(moveLayer([a, b, c], 'c', 1)).toEqual([a, b, c]);   // ya está arriba
  });
  it('texto en el idioma: es/en y el otro si falta', () => {
    expect(localText({ es: 'Jugar', en: 'Play' }, 'es')).toBe('Jugar');
    expect(localText({ es: 'Jugar', en: 'Play' }, 'en')).toBe('Play');
    expect(localText({ es: 'Jugar', en: 'Play' }, 'pt-BR')).toBe('Play');
    expect(localText({ es: 'Solo es', en: '' }, 'en')).toBe('Solo es');
  });
});

describe('validación', () => {
  it('rechaza enlaces que no son https y rutas fuera del pack', () => {
    const ok = newMenuElement([], 'button');
    expect(MenuLayoutSchema.safeParse({ version: 1, items: [{ ...ok, action: { type: 'url', url: 'javascript:alert(1)' } }] }).success).toBe(false);
    expect(MenuLayoutSchema.safeParse({ version: 1, items: [{ ...ok, action: { type: 'url' } }] }).success).toBe(false);
    expect(MenuLayoutSchema.safeParse({ version: 1, items: [{ ...ok, action: { type: 'url', url: 'https://mexicanland.org' } }] }).success).toBe(true);
    expect(MenuLayoutSchema.safeParse({ version: 1, items: [{ ...ok, src: 'pack:../../x.png' }] }).success).toBe(false);
    expect(MenuLayoutSchema.safeParse({ version: 1, items: [{ ...ok, src: 'C:/x.png' }] }).success).toBe(false);
  });
  it('normalizar: basura = sin diseño; ids repetidos fuera', () => {
    expect(normalizeMenuLayout(undefined)).toBeUndefined();
    expect(normalizeMenuLayout({ version: 9 })).toBeUndefined();
    const a = newMenuElement([], 'text');
    expect(normalizeMenuLayout({ version: 1, items: [a, a] })!.items).toHaveLength(1);
  });
  it('pack.json: sin menuLayout sigue igual (proyectos viejos) y con él se conserva', () => {
    const base = { schema: 1, memory: { minMb: 2048, maxMb: 4096 }, id: 'x-pack', name: 'X', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' } };
    const old = PackSchema.parse(base);
    expect(old.launcherUi.menuLayout).toBeUndefined();
    const ml = migrateLayout(normalizeLayout(undefined));
    const withMl = PackSchema.parse({ ...base, launcherUi: { menuLayout: ml } });
    expect(withMl.launcherUi.menuLayout!.items.length).toBe(ml.items.length);
  });
});

describe('migración desde el diseño de antes', () => {
  const lay = normalizeLayout(undefined);
  const ml = migrateLayout(lay);
  it('un elemento por bloque, mismo id, ocultos siguen ocultos', () => {
    expect(ml.items.map(i => i.id)).toEqual(lay.items.map(i => i.id));
    expect(ml.items.every(i => i.type === 'block')).toBe(true);
    expect(ml.items.find(i => i.id === 'volume')!.visible).toBe(false);
    expect(ml.items.find(i => i.id === 'play')!.visible).toBe(true);
  });
  it('en 1100×680 cada bloque queda con el mismo centro y la misma escala', () => {
    for (const it of lay.items) {
      const el = ml.items.find(e => e.id === it.id)!;
      const c = center(elementRect(el, MENU_W, MENU_H));
      expect(c.x).toBeCloseTo((it.x * MENU_W) / 100, 0); expect(c.y).toBeCloseTo((it.y * MENU_H) / 100, 0);
      expect(blockScale(el)).toBeCloseTo(it.scale, 2);
    }
  });
  it('anclas según dónde estaba: JUGAR al centro, música abajo a la izquierda', () => {
    expect(ml.items.find(i => i.id === 'play')!.anchor).toBe('c');
    expect(ml.items.find(i => i.id === 'music')!.anchor).toBe('bl');
    expect(ml.items.find(i => i.id === 'logo')!.anchor).toBe('t');
  });
  it('respeta el orden de capas de antes', () => {
    const l = { version: 1 as const, items: [{ ...DEFAULT_LAYOUT.items[0], z: 5 }, { ...DEFAULT_LAYOUT.items[1], z: 0 }] };
    const m = migrateLayout(l);
    expect(m.items[0].z).toBeGreaterThan(m.items[1].z);
  });
  it('el resultado pasa la validación y lleva sus archivos', () => {
    const withMedia = { version: 1 as const, items: [...lay.items, { id: 'media-1', kind: 'media' as const, x: 80, y: 30, scale: 1, opacity: 1, w: 20, src: 'pack:branding/layout/a.png' }] };
    const m = migrateLayout(withMedia);
    expect(MenuLayoutSchema.safeParse(m).success).toBe(true);
    expect(menuMediaRefs(m)).toEqual(['pack:branding/layout/a.png']);
    expect(blockBaseSize(withMedia.items.at(-1)!).w).toBe(220);
  });
  it('sin diseño: vacío', () => { expect(migrateLayout(undefined).items).toEqual([]); });
});
