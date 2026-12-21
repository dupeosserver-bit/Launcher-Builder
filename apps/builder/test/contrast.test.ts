// Contraste WCAG AA (4,5:1) de los 11 temas del Builder: texto, enlaces, avisos de error y texto blanco sobre el acento.
// Lee los colores de packages/ui/src/theme.css y de los temas Concept (Oscuro/Claro) en styles.css del Builder.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const UI = noComments(readFileSync(resolve(ROOT, 'packages/ui/src/theme.css'), 'utf8'));
const BUILDER = noComments(readFileSync(resolve(ROOT, 'apps/builder/src/renderer/styles.css'), 'utf8'));
const THEMES = ['dark', 'light', 'system', 'gray', 'fusion', 'classic', 'vista', 'win11', 'contrast', 'ocean', 'violet'];

type Vars = Record<string, string>;
/** Variables «--x: valor» de los bloques cuyo selector es exactamente `sel` (con o sin espacios). */
function block(css: string, sel: string): Vars {
  const out: Vars = {};
  const esc = sel.replace(/[[\]().*+?^$|\\]/g, '\\$&');
  for (const m of css.matchAll(new RegExp(`(?:^|[}\\n])\\s*${esc}\\s*\\{([^}]*)\\}`, 'g')))
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) out[d[1]] = d[2].trim();
  return out;
}
const lightMedia = (() => { const m = /@media \(prefers-color-scheme: light\) \{([\s\S]*?\n\})/.exec(UI); return m ? m[1] : ''; })();

function vars(theme: string): Vars {
  const base = { ...block(UI, ':root'), ...block(UI, `:root[data-theme=${theme}]`), ...block(BUILDER, `:root[data-theme=${theme}]`) };
  return theme === 'system-light' ? { ...block(UI, ':root'), ...block(lightMedia, ':root[data-theme=system]') } : base;
}

type RGBA = [number, number, number, number];
function parse(v: string, all: Vars, seen = 0): RGBA {
  const ref = /^var\((--[\w-]+)\)$/.exec(v); if (ref) { if (seen > 5) throw new Error(v); return parse(all[ref[1]], all, seen + 1); }
  let h = /^#([0-9a-f]{3,8})$/i.exec(v)?.[1];
  if (h) { if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h!.slice(i, i + 2), 16)).concat(1) as RGBA; }
  const r = /^rgba?\(([^)]+)\)$/.exec(v);
  if (r) { const n = r[1].split(',').map(Number); return [n[0], n[1], n[2], n[3] ?? 1]; }
  throw new Error(`color no reconocido: ${v}`);
}
const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
const lum = (c: RGBA) => { const [r, g, b] = c.slice(0, 3).map(x => x / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const ratio = (a: RGBA, b: RGBA) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

describe('contraste AA de los temas', () => {
  for (const theme of [...THEMES, 'system-light']) it(theme, () => {
    const v = vars(theme); const c = (k: string) => parse(v[k], v);
    const bg = c('--bg'); const surface = over(c('--surface'), bg);
    const checks: [string, RGBA, RGBA][] = [
      ['texto/fondo', c('--text'), bg], ['texto/tarjeta', c('--text'), surface],
      ['gris/fondo', c('--muted'), bg], ['gris/tarjeta', c('--muted'), surface],
      ['enlace/fondo', c('--link'), bg], ['enlace/tarjeta', c('--link'), surface],
      ['error/fondo', c('--danger'), bg], ['error/tarjeta', c('--danger'), surface],
      ['botón principal', c('--on-accent'), c('--accent')],
      // Pantalla de mods (18 dic): etiquetas (fuente, versión, «En el juego») sobre --surface-2.
      ['etiqueta', c('--text'), over(c('--surface-2'), surface)], ['gris/etiqueta', c('--muted'), over(c('--surface-2'), surface)],
    ];
    const bad = checks.map(([n, a, b]) => [n, Math.round(ratio(a, b) * 100) / 100] as const).filter(([, r]) => r < 4.5);
    expect(bad.map(([n, r]) => `${n} ${r}`).join('; ')).toBe('');
  });
});
