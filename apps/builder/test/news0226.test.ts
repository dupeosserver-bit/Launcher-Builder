// 0.2.26: el bloque «Novedades» del editor visual (y del launcher exportado) enseña la novedad completa, con sus saltos
// de línea y emojis, todas las novedades (la más nueva arriba) y scroll dentro del bloque. El editor sale a pantalla completa.
import { describe, it, expect, beforeAll } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { NewsBlock, newsToShow, type NewsEntry } from '../../../packages/ui/src/Widgets';
import es from '../../../packages/ui/src/locales/es.json';

const ROOT = resolve(__dirname, '../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
const LARGA = ['¡Ya está la nueva versión de Los panas! Esto es lo nuevo:', '📖 Wiki con F6', '🐉 Más de 300 criaturas nuevas',
  '🗺️ Mapa mejorado', '🎒 Mochilas', '⚔️ Armas nuevas', '⌨️ Teclas y opciones nuevas ya acomodadas.',
  'Solo abre el launcher y se actualiza solo. ¡Nos vemos en el server!'].join('\n');
const NEWS: NewsEntry[] = [
  { id: 'a', title: 'Vieja', text: 'Texto viejo', at: Date.UTC(2026, 9, 1) },
  { id: 'b', title: '¡Actualización 1.0.7! 🎉', text: LARGA, at: Date.UTC(2026, 10, 14) },
  { id: 'c', title: 'Corta', text: 'Server abierto', at: Date.UTC(2026, 10, 10) },
  { id: 'd', title: 'Otra', text: 'Más', at: Date.UTC(2026, 8, 1) },
];

beforeAll(async () => { await i18n.use(initReactI18next).init({ lng: 'es', resources: { es: { translation: es } } }); });

describe('Novedades completas (0.2.26)', () => {
  it('en modo completo salen todas, la más nueva arriba', () => {
    expect(newsToShow(NEWS, true).map(n => n.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(newsToShow(NEWS).map(n => n.id)).toEqual(['a', 'b', 'c']);   // el bloque de siempre no cambia
  });
  it('el texto sale entero, con saltos de línea y emojis, dentro de una zona con scroll', () => {
    const html = renderToStaticMarkup(h(NewsBlock, { items: NEWS, full: true }));
    expect(html).toContain('lpw-news-full');
    expect(html).toContain('class="lpw-scroll"');
    expect(html).toContain('📖 Wiki con F6\n🐉');
    expect(html).toContain('¡Nos vemos en el server!');
    expect(html.match(/<article/g)?.length).toBe(4);
    expect(html.indexOf('Actualización 1.0.7')).toBeLessThan(html.indexOf('Corta'));
  });
  it('sin novedades avisa que no hay', () => {
    expect(renderToStaticMarkup(h(NewsBlock, { items: [], full: true }))).toContain('lpw-empty');
  });
  it('el estilo completo no corta líneas y deja scroll vertical con barra fina sin flechas', () => {
    const css = read('packages/ui/src/series.css');
    const full = css.split('\n').filter(l => l.includes('.lpw-news-full')).join('\n');
    expect(full).toMatch(/\.lpw-news-full p \{[^}]*-webkit-line-clamp: none[^}]*white-space: pre-wrap/);
    expect(full).toMatch(/\.lpw-scroll \{[^}]*overflow-y: auto/);
    expect(css).toMatch(/\.lpw-news-full \.lpw-scroll::-webkit-scrollbar \{ width: 6px; \}/);
    expect(css).toMatch(/::-webkit-scrollbar-button \{ display: none/);   // barra discreta, sin flechas
    expect(css).toMatch(/\.lpw-news-full \.lpw-scroll \{[^}]*scrollbar-width: auto; scrollbar-color: auto/);   // si no, Chromium ignora ::-webkit-scrollbar
  });
  it('el editor y el launcher usan las novedades completas; la ventanita «Noticias» también', () => {
    const app = read('apps/launcher/src/renderer/App.tsx');
    expect(app).toMatch(/k === 'news' \? <NewsBlock items=\{news\} full \/>/);
    expect(app).toMatch(/mle-news-modal[\s\S]{0,120}<NewsBlock items=\{news\} full \/>/);
    const ed = read('apps/builder/src/renderer/components/MenuEditor.tsx');
    expect(ed).toMatch(/w === 'news' \? <NewsBlock [\s\S]{0,80} full \/>/);
    expect(ed).toContain('scrollNews');
  });
  it('el editor visual se abre en un portal sobre <body> (pantalla completa, no dentro del paso)', () => {
    const ed = read('apps/builder/src/renderer/components/MenuEditor.tsx');
    expect(ed).toContain("import { createPortal } from 'react-dom'");
    expect(ed).toMatch(/return createPortal\(<div className="mle"/);
    expect(ed).toMatch(/<\/div>, document\.body\);/);
  });
});
