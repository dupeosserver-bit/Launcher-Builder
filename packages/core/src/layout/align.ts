// Alinear, centrar, distribuir y guías magnéticas del Diseño del Menú. Puro: trabaja con cajas en % del área
// (x/y = centro, como en el diseño; w/h = ancho y alto medidos). Lo que sale son nuevas posiciones x/y.
import { clampPct, type Layout } from './layout';

export type Box = { id: string; x: number; y: number; w: number; h: number };
export type Pos = Record<string, { x: number; y: number }>;
export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vmiddle' | 'bottom';
export type Axis = 'h' | 'v' | 'both';

const r1 = (v: number) => Math.round(v * 10) / 10;
const put = (out: Pos, b: Box, x: number, y: number) => { out[b.id] = { x: clampPct(r1(x)), y: clampPct(r1(y)) }; };
const bounds = (bs: Box[]) => ({
  l: Math.min(...bs.map(b => b.x - b.w / 2)), r: Math.max(...bs.map(b => b.x + b.w / 2)),
  t: Math.min(...bs.map(b => b.y - b.h / 2)), b: Math.max(...bs.map(b => b.y + b.h / 2)),
});

/** Alinea varias cajas entre sí (bordes o centros). Con una sola, se alinea al área (izquierda = pegada al borde, etc.). */
export function alignBoxes(boxes: Box[], mode: AlignMode): Pos {
  const out: Pos = {}; if (!boxes.length) return out;
  const g = boxes.length === 1 ? { l: 0, r: 100, t: 0, b: 100 } : bounds(boxes);
  for (const b of boxes) {
    switch (mode) {
      case 'left': put(out, b, g.l + b.w / 2, b.y); break;
      case 'hcenter': put(out, b, (g.l + g.r) / 2, b.y); break;
      case 'right': put(out, b, g.r - b.w / 2, b.y); break;
      case 'top': put(out, b, b.x, g.t + b.h / 2); break;
      case 'vmiddle': put(out, b, b.x, (g.t + g.b) / 2); break;
      case 'bottom': put(out, b, b.x, g.b - b.h / 2); break;
    }
  }
  return out;
}

/** Centra en el área el grupo entero (sin cambiar cómo están unas respecto a otras). Sirve para uno, varios o todo el menú. */
export function centerBoxes(boxes: Box[], axis: Axis): Pos {
  const out: Pos = {}; if (!boxes.length) return out;
  const g = bounds(boxes);
  const dx = axis === 'v' ? 0 : 50 - (g.l + g.r) / 2, dy = axis === 'h' ? 0 : 50 - (g.t + g.b) / 2;
  for (const b of boxes) put(out, b, b.x + dx, b.y + dy);
  return out;
}

/** Mismo espacio entre cajas (3 o más): la primera y la última no se mueven. */
export function distributeBoxes(boxes: Box[], axis: 'h' | 'v'): Pos {
  const out: Pos = {}; if (boxes.length < 3) return out;
  const h = axis === 'h';
  const size = (b: Box) => h ? b.w : b.h, center = (b: Box) => h ? b.x : b.y;
  const s = [...boxes].sort((a, b) => center(a) - center(b));
  const start = center(s[0]) - size(s[0]) / 2, end = center(s[s.length - 1]) + size(s[s.length - 1]) / 2;
  const gap = (end - start - s.reduce((n, b) => n + size(b), 0)) / (s.length - 1);
  let at = start;
  for (const b of s) { const c = at + size(b) / 2; put(out, b, h ? c : b.x, h ? b.y : c); at += size(b) + gap; }
  return out;
}

export type Guides = { x: number[]; y: number[] };
/** Guías magnéticas: si un borde o el centro de la caja queda cerca (≤ umbral, en %) del centro del área o de un
 *  borde/centro de otra caja, se pega. Devuelve la posición ya pegada y las líneas que hay que dibujar. */
export function snapBox(box: Box, others: Box[], thr: { x: number; y: number }): { x: number; y: number; guides: Guides } {
  const axis = (c: number, size: number, targets: number[], t: number) => {
    let best: { d: number; at: number } | null = null;
    for (const off of [-size / 2, 0, size / 2]) for (const at of targets) {
      const d = at - (c + off);
      if (Math.abs(d) <= t && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at };
    }
    return best;
  };
  const tx = [50, ...others.flatMap(o => [o.x - o.w / 2, o.x, o.x + o.w / 2])];
  const ty = [50, ...others.flatMap(o => [o.y - o.h / 2, o.y, o.y + o.h / 2])];
  const sx = axis(box.x, box.w, tx, thr.x), sy = axis(box.y, box.h, ty, thr.y);
  return { x: clampPct(r1(box.x + (sx?.d ?? 0))), y: clampPct(r1(box.y + (sy?.d ?? 0))), guides: { x: sx ? [r1(sx.at)] : [], y: sy ? [r1(sy.at)] : [] } };
}

/** Aplica posiciones nuevas al diseño (lo que no esté en pos queda igual). */
export const applyPositions = (l: Layout, pos: Pos): Layout =>
  ({ ...l, items: l.items.map(i => pos[i.id] ? { ...i, x: pos[i.id].x, y: pos[i.id].y } : i) });
