import { describe, it, expect } from 'vitest';
import { StyleSchema, styleVars, styleClasses, parseThemeFile, applyTemplate, TEMPLATES, TEMPLATE_DATA } from '../src/pack/style';
import { LayoutSchema } from '../src/layout/layout';
import { PackSchema } from '../src/pack/schema';

describe('Estilo de la serie', () => {
  it('valores por defecto y variables CSS', () => {
    const v = styleVars({});
    expect(v['--s-radius']).toBe('12px'); expect(v['--s-card']).toBe('rgba(40, 32, 56, 0.72)'); expect(v['--s-upper']).toBe('none');
    expect(styleVars({ bgBlur: 10, upper: true, radius: 'round' })).toMatchObject({ '--s-blur': '10px', '--s-upper': 'uppercase', '--s-radius': '22px' });
  });
  it('un estilo dañado no rompe el launcher: se usan los valores por defecto', () => {
    expect(styleVars({ bg: 'rojo', cardOpacity: 5000 })['--s-bg']).toBe('#0B0B0F');
    expect(styleClasses({ glow: true, animations: false, news: 'large' })).toBe('lp-series s-glow s-still s-news-large');
  });
  it('rechaza campos de más (nada de código dentro del estilo)', () => {
    expect(StyleSchema.safeParse({ css: 'body{}' }).success).toBe(false);
  });
});

describe('Temas (.lbtheme)', () => {
  const ok = { format: 'lbtheme', version: 1, name: 'Noche', accentColor: '#22c55e', style: { font: 'poppins' } };
  it('lee un tema válido', () => { expect(parseThemeFile(JSON.stringify(ok)).style.font).toBe('poppins'); });
  it('rechaza archivos raros, grandes o con campos extra', () => {
    expect(() => parseThemeFile('no json')).toThrow('theme.notJson');
    expect(() => parseThemeFile(JSON.stringify({ ...ok, script: 'alert(1)' }))).toThrow('theme.invalid');
    expect(() => parseThemeFile(JSON.stringify({ ...ok, style: { font: 'comic-sans' } }))).toThrow('theme.invalid');
    expect(() => parseThemeFile('x'.repeat(30000))).toThrow('theme.tooBig');
  });
});

describe('Plantillas', () => {
  it('cada plantilla tiene un diseño válido y JUGAR', () => {
    for (const t of TEMPLATES) {
      expect(LayoutSchema.safeParse(TEMPLATE_DATA[t].layout).success).toBe(true);
      expect(TEMPLATE_DATA[t].layout.items.some(i => i.kind === 'play')).toBe(true);
    }
  });
  it('aplicar una plantilla cambia estilo, diseño y entrada, y el pack sigue siendo válido', () => {
    const pack = PackSchema.parse({ schema: 1, id: 'serie', name: 'Serie', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 2048, maxMb: 4096 } });
    const ui = applyTemplate(pack.launcherUi, 'cinematic');
    expect(ui.login.style).toBe('bar'); expect(ui.style.upper).toBe(true); expect(ui.accentColor).toBe(pack.launcherUi.accentColor);
    expect(PackSchema.safeParse({ ...pack, launcherUi: ui }).success).toBe(true);
  });
});
