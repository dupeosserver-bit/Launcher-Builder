// 0.2.19: el launcher exportado pinta EXACTAMENTE el Diseño del menú (mismo lienzo y mismo dibujo de los integrados),
// minimizar/cerrar no tapan nada, la descarga sale dentro de JUGAR sin deformarlo, las llaves no dejan ver letras y
// la prueba del VPS no la pisa una respuesta vieja.
import { describe, it, expect, beforeAll } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LayoutCanvas, canvasScale, winNudge, WIN_ZONE, DESIGN_W } from '../../../packages/ui/src/LayoutCanvas';
import { WinButtons, useMenuItem, type MenuCtx } from '../../../packages/ui/src/MenuItem';
import { normalizeLayout, type Layout, type LayoutItem } from '../../../packages/core/src/layout/layout';
import es from '../../../packages/ui/src/locales/es.json';
import { maskKey } from '../src/main/settings';
import { latestOnly, vpsChip } from '../src/shared/vpsChip';

// El diseño de «Los panas» (logo, saludo, reproductor arriba a la derecha, JUGAR, Opciones/Cerrar sesión y Novedades).
const PANAS: Layout = normalizeLayout({ version: 1, items: [
  { id: 'logo', kind: 'logo', x: 19.4, y: 11.8, scale: 0.8, opacity: 1 },
  { id: 'user', kind: 'user', x: 17.8, y: 21.8, scale: 0.9, opacity: 1 },
  { id: 'play', kind: 'play', x: 19.1, y: 76.4, scale: 1.3, opacity: 1 },
  { id: 'quality', kind: 'quality', x: 30, y: 72, scale: 0.9, opacity: 1 },
  { id: 'keys', kind: 'keys', x: 8, y: 93, scale: 0.9, opacity: 1, hidden: true },
  { id: 'options', kind: 'options', x: 8.6, y: 90.9, scale: 0.9, opacity: 1 },
  { id: 'skin', kind: 'skin', x: 30, y: 93, scale: 0.9, opacity: 1, hidden: true },
  { id: 'logout', kind: 'logout', x: 26.4, y: 90.9, scale: 0.85, opacity: 0.85 },
  { id: 'news-1', kind: 'news', x: 82.3, y: 84.4, scale: 1.15, w: 24.9, opacity: 1, z: 1 },
  { id: 'music', kind: 'music', x: 93.1, y: 6, scale: 1, opacity: 1, z: 5 },
] });
const FEATURES = { keybinds: false, skin: false, options: true };

beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'es', resources: { es: { translation: es } }, interpolation: { escapeValue: false } });
});

// Los bloques con datos los dibuja cada app con los mismos componentes de @lp/ui; aquí basta una marca por tipo.
const widget = (it: LayoutItem) => h('div', { className: `lpw lpw-${it.kind}` }, it.kind);
function Screen({ ctx, layout }: { ctx: MenuCtx; layout: Layout }) {
  const builtin = useMenuItem(ctx);
  return h(LayoutCanvas, { layout, editing: false, selected: null, onSelect: () => {}, onMove: () => {}, playerName: ctx.playerName,
    render: (it: LayoutItem) => { const own = builtin(it); return own !== undefined ? own : widget(it); }, winControls: h(WinButtons) });
}
const html = (ctx: MenuCtx, layout = PANAS) => renderToStaticMarkup(h(Screen, { ctx, layout }));
/** Lo que define cómo se ve cada elemento: id, posición, tamaño, capa, transformación y la clase de lo que dibuja. */
const elements = (markup: string) => [...markup.matchAll(/<div data-id="([^"]+)" class="([^"]*)" style="([^"]*)"><(\w+)[^>]*?class="([^"]*)"/g)]
  .map(m => ({ id: m[1], cls: m[2].trim(), style: m[3], tag: m[4], inner: m[5] }));

const builderCtx: MenuCtx = { logoUrl: 'logo.png', title: 'Los panas', playerName: 'Steve', features: FEATURES,
  tier: { canChoose: false, value: 'low' }, play: { hint: true } };
const launcherCtx = (over: Partial<MenuCtx> = {}): MenuCtx => ({ logoUrl: 'logo.png', title: 'Los panas', playerName: 'Steve', features: FEATURES,
  premium: true, tier: { canChoose: false, value: 'low', onChange: () => {} }, play: { onPlay: () => {} }, onOptions: () => {}, onLogout: () => {}, ...over });

describe('launcher = diseño (por elementos)', () => {
  it('mismos elementos, posiciones, tamaños, capas y dibujo que la vista previa del Builder', () => {
    const d = elements(html(builderCtx)); const l = elements(html(launcherCtx()));
    expect(d.map(e => e.id)).toEqual(['logo', 'user', 'play', 'options', 'logout', 'news-1', 'music']);
    expect(l).toEqual(d);
  });
  it('no agrega nada que el creador no puso (nombre encima del logo, sol, píldora del servidor, versión)', () => {
    const m = html(launcherCtx());
    for (const extra of ['brand-top', 'topbar', 'srv-pill', 'news-panel', 'icon-btn', 'class="version"']) expect(m).not.toContain(extra);
    // El saludo dice lo mismo que en el diseño (sin «· sin premium» que lo movía).
    expect(m).toContain('Hola, Steve</p>');
    expect(html(launcherCtx({ premium: false }))).toContain('Hola, Steve</p>');
  });
  it('la descarga sale DENTRO de JUGAR: el botón y su texto siguen (no se deforma) y no aparece otra barra', () => {
    const idle = elements(html(launcherCtx())).find(e => e.id === 'play')!;
    const m = html(launcherCtx({ play: { busy: true, onPlay: () => {}, progress: { pct: 94, label: 'Descargando Minecraft assets' } } }));
    const busy = elements(m).find(e => e.id === 'play')!;
    expect(busy.style).toBe(idle.style);   // mismo lugar y tamaño
    expect(m).toContain('lpm-play-label'); expect(m).toContain('JUGAR');   // el texto queda (invisible) y mantiene el ancho
    expect(m).toContain('94 %'); expect(m).toContain('Descargando Minecraft assets');
    expect(m).not.toContain('class="status"');
  });
  it('minimizar/cerrar van en el diseño y en el launcher, y nada queda debajo', () => {
    expect(html(builderCtx)).toContain('lp-winctl'); expect(html(launcherCtx())).toContain('lp-winctl');
    // El reproductor de Los panas (93,1 % · 6 %) pisaría los botones: se baja lo justo.
    const k = 1, w = DESIGN_W; const cx = 0.931 * w, cy = 0.06 * 680; const box = { left: cx - 60, right: cx + 60, top: cy - 22, bottom: cy + 22 };
    const dy = winNudge(box, w, k);
    expect(dy).toBeGreaterThan(0);
    expect(box.top + dy).toBeGreaterThanOrEqual((WIN_ZONE.top + WIN_ZONE.h) * k);
    // Lejos de la esquina no se mueve.
    expect(winNudge({ left: 100, right: 300, top: 10, bottom: 60 }, w, k)).toBe(0);
  });
  it('en 1920×1080 todo crece junto (misma proporción que el diseño)', () => {
    expect(canvasScale(1100, 680)).toBe(1);
    expect(canvasScale(1920, 1080)).toBeCloseTo(1080 / 680, 5);
  });
  it('la Pantalla de entrada también usa el mismo dibujo', () => {
    const login = normalizeLayout({ version: 1, items: [
      { id: 'logo', kind: 'logo', x: 50, y: 12, scale: 0.8, opacity: 1 }, { id: 'lang', kind: 'lang', x: 12, y: 86, scale: 1, opacity: 1 },
      { id: 'loginMs', kind: 'loginMs', x: 34, y: 86, scale: 1, opacity: 1 }, { id: 'loginOffline', kind: 'loginOffline', x: 61, y: 86, scale: 1, opacity: 1 },
      { id: 'keep', kind: 'keep', x: 80, y: 87, scale: 1, opacity: 1 }] });
    const base = { premiumOn: true, languages: true, lang: 'es', keep: true };
    const d = elements(html({ ...builderCtx, login: base }, login));
    const l = elements(html({ ...launcherCtx(), login: { ...base, onLang: () => {}, onMs: () => {}, onSheet: () => {}, onKeep: () => {} } }, login));
    expect(l).toEqual(d);
  });
});

describe('Ajustes → Conexiones', () => {
  it('ninguna llave o token deja ver letras (solo «guardada ✓»)', () => {
    for (const k of ['clave-falsa-1234', 'eyJhbGciOiJIUzI1NiJ9.abc.xyz9', 'f3a9c0d1e2b4a6c8d0e1f2a3b4c5d6e7']) expect(maskKey(k)).toBe('');
  });
  it('«Probar conexión» del VPS: solo cuenta la última respuesta (la vieja «Sin respuesta» no pisa «Lista»)', async () => {
    const only = latestOnly(); const shown: string[] = [];
    let slow!: (v: string) => void; const first = new Promise<string>(r => { slow = r; });
    only(first, v => shown.push(vpsChip(v)));            // la de al abrir: tarda (hasta 10 s)
    only(Promise.resolve('ok'), v => shown.push(vpsChip(v)));   // «Probar conexión»: responde bien
    await Promise.resolve(); await Promise.resolve();
    slow('noAnswer'); await first; await Promise.resolve();
    expect(shown).toEqual(['ok']);
    expect(vpsChip({ error: 'x' })).toBe('noAnswer'); expect(vpsChip('token')).toBe('token');
  });
});
