// Estilo global del launcher de la serie (paso «Estilo» del Builder) y plantillas de partida.
// Puro: lo usan el esquema del pack, el launcher del jugador (variables CSS) y el Builder (vista previa, temas).
import { z } from 'zod';
import type { Layout, LayoutItem } from '../layout/layout';
import { DEFAULT_LAYOUT } from '../layout/layout';

/** Tipografías incluidas (paquetes @fontsource dentro del launcher: funcionan sin internet). */
export const FONTS = ['inter', 'manrope', 'montserrat', 'poppins', 'outfit', 'rubik', 'bebas-neue', 'silkscreen', 'cinzel'] as const;
export type FontId = (typeof FONTS)[number];
export const FONT_FAMILY: Record<FontId, string> = { inter: 'Inter', manrope: 'Manrope', montserrat: 'Montserrat', poppins: 'Poppins',
  outfit: 'Outfit', rubik: 'Rubik', 'bebas-neue': 'Bebas Neue', silkscreen: 'Silkscreen', cinzel: 'Cinzel' };
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const StyleSchema = z.object({
  bg: hex.default('#0B0B0F'), surface: hex.default('#282038'), text: hex.default('#ECECF1'),
  font: z.enum(FONTS).default('manrope'), titleFont: z.enum(FONTS).default('montserrat'),
  radius: z.enum(['square', 'soft', 'round']).default('soft'),
  /** Fondo: desenfoque en px y oscurecido en % (0 = como está). */
  bgBlur: z.number().min(0).max(24).default(0), bgDim: z.number().min(0).max(85).default(0),
  /** Transparencia de tarjetas y botones (30 = muy transparentes, 100 = sólidos). */
  cardOpacity: z.number().min(30).max(100).default(72),
  glow: z.boolean().default(false), upper: z.boolean().default(false), animations: z.boolean().default(true),
  /** Novedades: panel lateral o grande. */
  news: z.enum(['side', 'large']).default('side'),
  /** Viñeta oscura en los bordes, bordes que brillan con el color de la serie y tarjetas de vidrio esmerilado. */
  vignette: z.boolean().default(false), neon: z.boolean().default(false), glass: z.boolean().default(false),
}).strict();
export type SeriesStyle = z.infer<typeof StyleSchema>;
export const DEFAULT_STYLE: SeriesStyle = StyleSchema.parse({});

const RADIUS = { square: 4, soft: 12, round: 22 } as const;
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ');
/** Fondo claro (estilo «Minimalista claro»): se aclaran el oscurecido y las sombras. */
export const isLight = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6; };
const family = (f: FontId) => `'${FONT_FAMILY[f]}', Inter, system-ui, sans-serif`;

/** Variables CSS del estilo (las usa packages/ui/src/series.css bajo .lp-series). */
export function styleVars(raw: unknown): Record<string, string> {
  const s = StyleSchema.catch(DEFAULT_STYLE).parse(raw ?? {});
  return { '--s-bg': s.bg, '--s-text': s.text, '--s-card': `rgba(${rgb(s.surface)}, ${s.cardOpacity / 100})`,
    '--s-card-solid': s.surface, '--s-font': family(s.font), '--s-title': family(s.titleFont), '--s-radius': `${RADIUS[s.radius]}px`,
    '--s-blur': `${s.bgBlur}px`, '--s-zoom': String(s.bgBlur ? 1 + s.bgBlur / 200 : 1), '--s-dim': String(s.bgDim / 100),
    '--s-upper': s.upper ? 'uppercase' : 'none' };
}
/** Clases que acompañan a .lp-series (brillo, sin animaciones, novedades grandes, fuente de títulos sin negrita). */
export function styleClasses(raw: unknown): string {
  const s = StyleSchema.catch(DEFAULT_STYLE).parse(raw ?? {});
  return ['lp-series', s.glow && 's-glow', !s.animations && 's-still', s.news === 'large' && 's-news-large',
    (s.titleFont === 'bebas-neue') && 's-title-thin', s.vignette && 's-vignette', s.neon && 's-neon', s.glass && 's-glass',
    isLight(s.bg) && 's-light'].filter(Boolean).join(' ');
}

// ───────── Temas propios (.lbtheme): solo ajustes, nunca código. ─────────
export const ThemeFileSchema = z.object({ format: z.literal('lbtheme'), version: z.literal(1), name: z.string().trim().min(1).max(40),
  accentColor: hex.optional(), style: StyleSchema }).strict();
export type ThemeFile = z.infer<typeof ThemeFileSchema>;
export const MAX_THEME_BYTES = 20_000;
export function parseThemeFile(text: string): ThemeFile {
  if (text.length > MAX_THEME_BYTES) throw new Error('theme.tooBig');
  let j: unknown; try { j = JSON.parse(text); } catch { throw new Error('theme.notJson'); }
  const r = ThemeFileSchema.safeParse(j); if (!r.success) throw new Error('theme.invalid');
  return r.data;
}

// ───────── Plantillas ─────────
export const TEMPLATES = ['classic', 'cinematic', 'compact', 'community', 'neon', 'pixel', 'light', 'medieval', 'glass', 'horror', 'survival', 'scifi', 'streamer'] as const;
export type TemplateId = (typeof TEMPLATES)[number];
const it = (id: string, x: number, y: number, scale = 1, extra: Partial<LayoutItem> = {}): LayoutItem =>
  ({ id, kind: id as LayoutItem['kind'], x, y, scale, opacity: 1, ...extra });
const lay = (items: LayoutItem[]): Layout => ({ version: 1, items });

// Diseños que comparten varias plantillas.
const CINE = (): Layout => lay([it('logo', 15, 13, 0.8), it('user', 15, 25, 0.9), it('play', 33, 80, 1.3), it('quality', 33, 70, 0.9),
  it('keys', 8, 93, 0.9), it('options', 19, 93, 0.9), it('skin', 30, 93, 0.9), it('logout', 42, 93, 0.85, { opacity: 0.85 })]);
const SIDE = (): Layout => lay([it('logo', 28, 18, 0.9), it('user', 28, 33), it('play', 28, 45, 1.2), it('quality', 28, 55),
  it('keys', 16, 65), it('options', 28, 65), it('skin', 40, 65), it('logout', 28, 76, 0.9, { opacity: 0.85 })]);

/** accent: color de la serie que propone la plantilla (el creador lo cambia en «Estilo»). */
export const TEMPLATE_DATA: Record<TemplateId, { style: Partial<SeriesStyle>; login: 'cards' | 'bar'; layout: Layout; accent?: string }> = {
  classic: { login: 'cards', style: {}, layout: DEFAULT_LAYOUT },
  // Tipo cine: fondo desenfocado y oscuro, títulos grandes en mayúsculas, JUGAR abajo al centro, entrada con barra flotante.
  cinematic: { login: 'bar', style: { bg: '#050507', surface: '#141418', font: 'inter', titleFont: 'montserrat', radius: 'round', bgBlur: 6, bgDim: 40,
    cardOpacity: 70, glow: true, upper: true },
    // JUGAR abajo a la izquierda del centro: a la derecha quedan las novedades.
    layout: lay([it('logo', 15, 13, 0.8), it('user', 15, 25, 0.9), it('play', 33, 80, 1.3), it('quality', 33, 70, 0.9),
      it('keys', 8, 93, 0.9), it('options', 19, 93, 0.9), it('skin', 30, 93, 0.9), it('logout', 42, 93, 0.85, { opacity: 0.85 })]) },
  // Compacto: todo en una columna a la izquierda sobre un panel oscuro.
  compact: { login: 'cards', style: { surface: '#15151A', font: 'rubik', titleFont: 'rubik', radius: 'square', bgDim: 20, cardOpacity: 85 },
    layout: lay([it('panel-1', 18, 50, 1, { kind: 'panel', w: 36, h: 100, color: '#000000', opacity: 0.5, z: 0 }),
      it('logo', 18, 17, 0.8), it('user', 18, 31), it('play', 18, 43, 1.1), it('quality', 18, 53), it('keys', 18, 62),
      it('options', 18, 70), it('skin', 18, 78), it('logout', 18, 88, 0.9, { opacity: 0.85 })]) },
  // Comunidad: el menú a la izquierda y las novedades grandes a la derecha.
  community: { login: 'cards', style: { surface: '#1A1724', font: 'poppins', titleFont: 'poppins', radius: 'soft', bgBlur: 3, bgDim: 30, cardOpacity: 76, news: 'large' },
    layout: lay([it('logo', 28, 18, 0.9), it('user', 28, 33), it('play', 28, 45, 1.2), it('quality', 28, 55),
      it('keys', 16, 65), it('options', 28, 65), it('skin', 40, 65), it('logout', 28, 76, 0.9, { opacity: 0.85 })]) },
  neon: { login: 'bar', accent: '#00e5ff', style: { bg: '#05030a', surface: '#0d0a1a', text: '#e6f7ff', font: 'outfit', titleFont: 'outfit', radius: 'soft',
    bgBlur: 4, bgDim: 55, cardOpacity: 60, glow: true, upper: true, neon: true }, layout: CINE() },
  pixel: { login: 'cards', accent: '#ef7d57', style: { bg: '#1a1c2c', surface: '#333c57', text: '#f4f4f4', font: 'silkscreen', titleFont: 'silkscreen', radius: 'square',
    bgDim: 25, cardOpacity: 92, upper: true }, layout: DEFAULT_LAYOUT },
  light: { login: 'cards', accent: '#4f46e5', style: { bg: '#f6f7fb', surface: '#ffffff', text: '#1c1d22', font: 'inter', titleFont: 'outfit', radius: 'round',
    bgBlur: 8, bgDim: 60, cardOpacity: 92 }, layout: DEFAULT_LAYOUT },
  medieval: { login: 'cards', accent: '#d4a017', style: { bg: '#1b140c', surface: '#3b2a17', text: '#f3e6c4', font: 'poppins', titleFont: 'cinzel', radius: 'soft',
    bgDim: 35, cardOpacity: 82, glow: true, news: 'large' }, layout: SIDE() },
  glass: { login: 'bar', accent: '#60a5fa', style: { bg: '#0b1020', surface: '#ffffff', text: '#ffffff', font: 'inter', titleFont: 'poppins', radius: 'round',
    bgBlur: 2, bgDim: 15, cardOpacity: 30, glass: true },
    layout: lay([it('panel-1', 18, 50, 1, { kind: 'panel', w: 30, h: 86, color: '#ffffff', opacity: 0.14, z: 0 }),
      it('logo', 18, 18, 0.8), it('user', 18, 31), it('play', 18, 43, 1.05), it('quality', 18, 53), it('keys', 18, 62),
      it('options', 18, 70), it('skin', 18, 78), it('logout', 18, 87, 0.9, { opacity: 0.85 })]) },
  horror: { login: 'bar', accent: '#b91c1c', style: { bg: '#000000', surface: '#140404', text: '#f5e9e9', font: 'rubik', titleFont: 'bebas-neue', radius: 'square',
    bgBlur: 3, bgDim: 60, cardOpacity: 78, upper: true, vignette: true }, layout: CINE() },
  survival: { login: 'cards', accent: '#65a30d', style: { bg: '#0f1a0f', surface: '#2d3a1e', text: '#eef3e2', font: 'rubik', titleFont: 'rubik', radius: 'soft',
    bgDim: 25, cardOpacity: 82, news: 'large' }, layout: SIDE() },
  scifi: { login: 'bar', accent: '#38bdf8', style: { bg: '#020617', surface: '#0b1a33', text: '#e0f2fe', font: 'outfit', titleFont: 'montserrat', radius: 'round',
    bgBlur: 4, bgDim: 45, cardOpacity: 66, glow: true, upper: true }, layout: CINE() },
  // Streamer: redes grandes arriba, Discord y novedades a la derecha, acento fuerte.
  streamer: { login: 'bar', accent: '#a855f7', style: { bg: '#0b0b10', surface: '#18181f', text: '#ffffff', font: 'poppins', titleFont: 'poppins', radius: 'round',
    bgDim: 30, cardOpacity: 85, glow: true, upper: true },
    layout: lay([it('logo', 15, 13, 0.8), it('user', 15, 25, 0.9), it('play', 30, 82, 1.3), it('quality', 30, 72, 0.9),
      it('keys', 8, 93, 0.9), it('options', 19, 93, 0.9), it('skin', 30, 93, 0.9), it('logout', 42, 93, 0.85, { opacity: 0.85 }),
      it('socials-1', 50, 9, 1.25, { kind: 'socials', z: 1 }), it('discord-1', 83, 22, 1, { kind: 'discord', w: 22, z: 1 }),
      it('news-1', 83, 55, 1, { kind: 'news', w: 28, z: 1 })]) },
};

/** Aplica una plantilla: estilo, diseño del menú y pantalla de entrada (el resto del proyecto no cambia). */
export function applyTemplate<U extends { style?: unknown; layout?: unknown; login?: { style?: string }; accentColor?: string }>(ui: U, id: TemplateId): U {
  const t = TEMPLATE_DATA[id];
  return { ...ui, style: StyleSchema.parse(t.style), layout: structuredClone(t.layout), login: { languages: true, ...(ui.login ?? {}), style: t.login },
    ...(t.accent ? { accentColor: t.accent } : {}) };
}
