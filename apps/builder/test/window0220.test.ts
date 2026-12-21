// 0.2.20: con la ventana del launcher maximizada sale «Restaurar» junto a minimizar/cerrar (siempre hay forma de volver
// al tamaño normal) y lo que queda debajo de esos botones se baja también con la zona más ancha.
import { describe, it, expect, beforeAll } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { winNudge, WIN_ZONE, DESIGN_W } from '../../../packages/ui/src/LayoutCanvas';
import { WinButtons } from '../../../packages/ui/src/MenuItem';
import es from '../../../packages/ui/src/locales/es.json';

const LANGS = ['es', 'en', 'pt-BR', 'fr', 'de', 'it', 'ru', 'zh-CN'];

beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'es', resources: { es: { translation: es } }, interpolation: { escapeValue: false } });
});

describe('ventana del launcher: restaurar', () => {
  it('sin maximizar: solo minimizar y cerrar (el diseño no cambia)', () => {
    const m = renderToStaticMarkup(h(WinButtons, { onMinimize: () => {}, onClose: () => {}, maximized: false, onRestore: () => {} }));
    expect(m.match(/<button/g)?.length).toBe(2); expect(m).not.toContain('lp-restore');
  });
  it('maximizada: sale «Restaurar tamaño»', () => {
    const m = renderToStaticMarkup(h(WinButtons, { onMinimize: () => {}, onClose: () => {}, maximized: true, onRestore: () => {} }));
    expect(m.match(/<button/g)?.length).toBe(3); expect(m).toContain('Restaurar tamaño');
  });
  it('en el Builder (sin acciones) nunca sale', () => {
    expect(renderToStaticMarkup(h(WinButtons, { maximized: true }))).not.toContain('lp-restore');
  });
  it('con la zona más ancha (3 botones) también se baja lo que quedaría debajo', () => {
    const box = { left: DESIGN_W - 120, right: DESIGN_W - 95, top: 14, bottom: 40 };
    expect(winNudge(box, DESIGN_W, 1)).toBe(0);                    // con 2 botones no la pisa
    expect(winNudge(box, DESIGN_W, 1, 112)).toBeGreaterThan(0);    // con 3 sí
    expect(WIN_ZONE.w).toBe(76);
  });
  it('el texto está en los 8 idiomas (launcher) y los avisos de novedades en el Builder', async () => {
    for (const l of LANGS) {
      const ui = (await import(`../../../packages/ui/src/locales/${l}.json`)).default;
      expect(ui.lpm.restore, l).toBeTruthy();
      const b = (await import(`../src/renderer/locales/${l}.json`)).default;
      for (const k of ['sentVps', 'sentLocal', 'sendFail', 'reach']) expect(b.news[k], `${l} news.${k}`).toBeTruthy();
      expect(b.news.sendFail, l).toContain('{{why}}');
      expect(b.vps.err.oldServer, l).toBeTruthy();
    }
  });
});
