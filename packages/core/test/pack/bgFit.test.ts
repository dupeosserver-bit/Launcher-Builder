import { describe, it, expect } from 'vitest';
import { bgSettings, resolveBgFit, bgPosition } from '../../src/pack/bgFit';
import { PackSchema } from '../../src/pack/schema';

const WIDE = { w: 1920, h: 1080 };

describe('fondo adaptable: modo Automático', () => {
  it('Llenar cuando la forma se parece (imagen 16:9 en PC 16:9 o 16:10)', () => {
    expect(resolveBgFit('auto', WIDE, { w: 1920, h: 1080 })).toBe('fill');
    expect(resolveBgFit('auto', WIDE, { w: 1440, h: 900 })).toBe('fill');
    expect(resolveBgFit('auto', WIDE, { w: 1366, h: 768 })).toBe('fill');
  });
  it('Completa cuando es muy distinta (monitor vertical, media pantalla, celular)', () => {
    expect(resolveBgFit('auto', WIDE, { w: 1080, h: 1920 })).toBe('contain');
    expect(resolveBgFit('auto', WIDE, { w: 960, h: 1080 })).toBe('contain');
    expect(resolveBgFit('auto', WIDE, { w: 390, h: 844 })).toBe('contain');
  });
  it('una imagen vertical en un celular vertical se llena', () => {
    expect(resolveBgFit('auto', { w: 1080, h: 1920 }, { w: 390, h: 844 })).toBe('fill');
  });
  it('el límite es 1 / 0,6 (como Obsidiana)', () => {
    expect(resolveBgFit('auto', { w: 160, h: 100 }, { w: 100, h: 100 })).toBe('fill');
    expect(resolveBgFit('auto', { w: 170, h: 100 }, { w: 100, h: 100 })).toBe('contain');
  });
  it('sin medidas se porta como Llenar', () => {
    expect(resolveBgFit('auto', null, { w: 1080, h: 1920 })).toBe('fill');
    expect(resolveBgFit('auto', WIDE, null)).toBe('fill');
    expect(resolveBgFit('auto', { w: 0, h: 0 }, WIDE)).toBe('fill');
  });
  it('Llenar y Completa no cambian con la ventana', () => {
    expect(resolveBgFit('fill', WIDE, { w: 1080, h: 1920 })).toBe('fill');
    expect(resolveBgFit('contain', WIDE, WIDE)).toBe('contain');
  });
});

describe('fondo adaptable: proyectos viejos y datos raros', () => {
  it('sin campos nuevos = Llenar centrado (como antes, sin estirar)', () => {
    expect(bgSettings({})).toEqual({ fit: 'fill', focus: { x: 50, y: 50 }, size: null });
    expect(bgSettings(undefined)).toEqual({ fit: 'fill', focus: { x: 50, y: 50 }, size: null });
  });
  it('lee los campos nuevos y corrige valores fuera de rango', () => {
    expect(bgSettings({ bgFit: 'auto', bgFocus: { x: 75, y: 30 }, bgSize: { w: 1920, h: 1080 } }))
      .toEqual({ fit: 'auto', focus: { x: 75, y: 30 }, size: { w: 1920, h: 1080 } });
    expect(bgSettings({ bgFit: 'stretch', bgFocus: { x: 150, y: 'a' }, bgSize: { w: -1, h: 5 } }))
      .toEqual({ fit: 'fill', focus: { x: 100, y: 50 }, size: null });
  });
  it('el esquema del pack acepta un proyecto viejo y conserva los campos nuevos', () => {
    const base = { schema: 1, id: 'serie', name: 'Serie', packVersion: '1.0.0', minecraft: '1.20.1',
      loader: { type: 'forge', version: '47.3.0' }, memory: { minMb: 2048, maxMb: 8192 } };
    const viejo = PackSchema.safeParse({ ...base, launcherUi: { background: 'branding/background.png' } });
    expect(viejo.success).toBe(true);
    if (viejo.success) expect(viejo.data.launcherUi.bgFit).toBeUndefined();
    const nuevo = PackSchema.safeParse({ ...base, launcherUi: { bgFit: 'contain', bgFocus: { x: 20, y: 80 }, bgSize: { w: 800, h: 600 } } });
    expect(nuevo.success).toBe(true);
    if (nuevo.success) expect(bgSettings(nuevo.data.launcherUi)).toEqual({ fit: 'contain', focus: { x: 20, y: 80 }, size: { w: 800, h: 600 } });
  });
  it('posición CSS del punto importante', () => {
    expect(bgPosition({ x: 75, y: 30 })).toBe('75% 30%');
    expect(bgPosition({ x: 33.333, y: 0 })).toBe('33.3% 0%');
  });
});
