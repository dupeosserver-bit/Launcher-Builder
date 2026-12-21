// Fondo adaptable del launcher (imagen o video): cómo se acomoda a cualquier ventana sin estirarse.
//  - «fill» (Llenar): cubre todo, recorta lo que sobra respetando el punto importante.
//  - «contain» (Completa): se ve la imagen entera y detrás la misma imagen difuminada (sin franjas negras).
//  - «auto» (Automático): Llenar si la forma de la imagen se parece a la de la ventana; Completa si es muy distinta.
// Proyectos viejos (sin estos campos) se ven como antes: Llenar centrado.

export const BG_FITS = ['auto', 'fill', 'contain'] as const;
export type BgFit = typeof BG_FITS[number];
export type BgFocus = { x: number; y: number };
export type BgSize = { w: number; h: number };
export type BgSettings = { fit: BgFit; focus: BgFocus; size: BgSize | null };

/** Si una forma es más de 1,67 veces (1 / 0,6) más ancha o alta que la otra, «Automático» pasa a «Completa»
 *  (la misma regla que el fondo adaptable de Obsidiana 0.7.8). */
export const AUTO_RATIO_LIMIT = 1 / 0.6;
const CENTER: BgFocus = { x: 50, y: 50 };

const clamp = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50;
const okSize = (s: any): s is BgSize => !!s && Number.isFinite(s.w) && Number.isFinite(s.h) && s.w > 0 && s.h > 0;

/** Lee los ajustes del fondo de launcherUi (tolera proyectos viejos o datos raros). */
export function bgSettings(ui: { bgFit?: unknown; bgFocus?: unknown; bgSize?: unknown } | null | undefined): BgSettings {
  const fit = BG_FITS.includes(ui?.bgFit as BgFit) ? ui!.bgFit as BgFit : 'fill';
  const f = ui?.bgFocus as Partial<BgFocus> | undefined;
  return { fit, focus: f ? { x: clamp(f.x), y: clamp(f.y) } : { ...CENTER }, size: okSize(ui?.bgSize) ? { w: ui!.bgSize!.w, h: ui!.bgSize!.h } as BgSize : null };
}

/** Modo real para una caja concreta. Sin medidas de la imagen o de la caja, «Automático» se porta como «Llenar». */
export function resolveBgFit(fit: BgFit, media: BgSize | null | undefined, box: BgSize | null | undefined): 'fill' | 'contain' {
  if (fit !== 'auto') return fit;
  if (!okSize(media) || !okSize(box)) return 'fill';
  const a = media.w / media.h, b = box.w / box.h;
  return Math.max(a / b, b / a) > AUTO_RATIO_LIMIT ? 'contain' : 'fill';
}

/** «x% y%» para background-position / object-position. */
export const bgPosition = (f: BgFocus) => `${Math.round(f.x * 10) / 10}% ${Math.round(f.y * 10) / 10}%`;

/** Rectángulo (px) donde va un medio de proporción fija (p. ej. un video de YouTube, que no se puede recortar con CSS)
 *  dentro de una caja: «fill» cubre todo y corre lo que sobra según el punto importante; «contain» lo muestra entero y centrado. */
export function mediaRect(box: BgSize, media: BgSize, mode: 'fill' | 'contain', focus: BgFocus = CENTER) {
  const r = media.w / media.h;
  const width = mode === 'fill' ? Math.max(box.w, box.h * r) : Math.min(box.w, box.h * r); const height = width / r;
  const fx = mode === 'fill' ? clamp(focus.x) / 100 : 0.5, fy = mode === 'fill' ? clamp(focus.y) / 100 : 0.5;
  return { left: (box.w - width) * fx || 0, top: (box.h - height) * fy || 0, width, height };
}
