// Editor visual del menú (0.2.25, estilo FancyMenu). Puro: lo usan el Builder (editor), el launcher (dibujo) y las pruebas.
// Cada elemento se pega a uno de los 9 puntos de la pantalla (su ancla) y se mueve x/y px desde ahí. Las medidas son px
// del diseño (1100×680); en otras ventanas todo se escala junto (k) y cada elemento sigue pegado a su ancla.
import { z } from 'zod';
import { LayoutItemSchema, type Layout, type LayoutItem } from './layout';

export const MENU_W = 1100, MENU_H = 680;
export const ANCHORS = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'] as const;
export type Anchor = (typeof ANCHORS)[number];
/** Elementos que se pueden añadir desde el panel. «block» = bloque del diseño anterior (lo crea la migración). */
export const MENU_TYPES = ['image', 'text', 'button', 'progress', 'news', 'skin', 'servers', 'video'] as const;
export type MenuType = (typeof MENU_TYPES)[number] | 'block';
export const BUTTON_ACTIONS = ['play', 'settings', 'mods', 'news', 'url'] as const;
export type ButtonAction = (typeof BUTTON_ACTIONS)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** Solo archivos dentro del pack (los sube el creador con «Elegir imagen/video»). */
const SRC = z.string().regex(/^pack:[\w-][\w./-]{0,199}$/).refine(s => !s.includes('..'), 'Ruta no válida');
const px = z.number().min(-5000).max(5000);

export const MenuElementSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  type: z.enum([...MENU_TYPES, 'block']),
  anchor: z.enum(ANCHORS).default('c'),
  /** Distancia en px del diseño desde el ancla (el mismo punto del elemento se pega al de la pantalla). */
  x: px.default(0), y: px.default(0),
  w: z.number().min(4).max(4000).default(200), h: z.number().min(4).max(4000).default(60),
  /** Capa: más alto = delante. */
  z: z.number().int().min(0).max(999).default(1),
  visible: z.boolean().default(true),
  /** Bloqueado: no se mueve ni cambia de tamaño en el editor. */
  locked: z.boolean().default(false),
  opacity: z.number().min(0).max(1).default(1),
  radius: z.number().min(0).max(400).default(0),
  /** Fondo del botón o color del texto. */
  color: hex.optional(),
  /** Color de las letras del botón. */
  textColor: hex.optional(),
  fontSize: z.number().min(6).max(200).optional(),
  text: z.object({ es: z.string().max(200).default(''), en: z.string().max(200).default('') }).optional(),
  src: SRC.optional(),
  action: z.object({ type: z.enum(BUTTON_ACTIONS), url: z.string().max(500).regex(/^https:\/\/[^\s]+$/).optional() })
    .refine(a => a.type !== 'url' || !!a.url, 'Falta el enlace').optional(),
  /** Brilla al pasar el ratón (botones). */
  hover: z.boolean().optional(),
  /** Se oculta en ventanas angostas (vista «celular»). */
  hideMobile: z.boolean().optional(),
  /** Bloque del diseño anterior (logo, saludo, JUGAR, novedades…): se dibuja igual que antes dentro de su caja. */
  block: LayoutItemSchema.optional(),
});
export type MenuElement = z.infer<typeof MenuElementSchema>;

export const MenuLayoutSchema = z.object({
  version: z.literal(1),
  items: z.array(MenuElementSchema).max(150),
});
export type MenuLayout = z.infer<typeof MenuLayoutSchema>;
export const EMPTY_MENU_LAYOUT: MenuLayout = { version: 1, items: [] };

/** Ancho por debajo del cual la ventana cuenta como «celular» (ocultar en celular). */
export const MOBILE_MAX_W = 600;
/** Tamaños de vista del editor: PC (la ventana al abrir) y celular (ventana angosta). */
export const VIEWS = { pc: { w: MENU_W, h: MENU_H }, mobile: { w: 400, h: 720 } } as const;

/** Fracciones (0, ½, 1) del ancla en x e y. */
export function anchorFrac(a: Anchor): { fx: number; fy: number } {
  const i = ANCHORS.indexOf(a);
  return { fx: (i % 3) / 2, fy: Math.floor(i / 3) / 2 };
}
/** Escala del diseño en un área de W×H (la misma regla que el lienzo de antes). */
export const menuScale = (W: number, H: number) => (W > 0 && H > 0 ? Math.min(W / MENU_W, H / MENU_H) : 1);

export type MenuRect = { left: number; top: number; w: number; h: number };
/** Caja del elemento (px del área) en una ventana de W×H. */
export function elementRect(el: Pick<MenuElement, 'anchor' | 'x' | 'y' | 'w' | 'h'>, W: number, H: number): MenuRect {
  const k = menuScale(W, H); const { fx, fy } = anchorFrac(el.anchor);
  const w = el.w * k, h = el.h * k;
  return { left: fx * W + el.x * k - fx * w, top: fy * H + el.y * k - fy * h, w, h };
}
/** Lo contrario: de una caja (px del área) a x/y/w/h del elemento con su ancla. */
export function rectToElement(anchor: Anchor, r: MenuRect, W: number, H: number): { x: number; y: number; w: number; h: number } {
  const k = menuScale(W, H); const { fx, fy } = anchorFrac(anchor);
  const round = (v: number) => Math.round(v * 10) / 10;
  return { x: round((r.left + fx * r.w - fx * W) / k), y: round((r.top + fy * r.h - fy * H) / k), w: round(r.w / k), h: round(r.h / k) };
}
/** Cambiar el ancla sin que el elemento se mueva (en la vista actual). */
export function reanchor<T extends MenuElement>(el: T, anchor: Anchor, W = MENU_W, H = MENU_H): T {
  return { ...el, anchor, ...rectToElement(anchor, elementRect(el, W, H), W, H) };
}
/** El ancla más cercana a un punto (px del área): para la migración y al soltar elementos nuevos. */
export function nearestAnchor(cx: number, cy: number, W: number, H: number): Anchor {
  const col = cx < W / 3 ? 0 : cx > (2 * W) / 3 ? 2 : 1, row = cy < H / 3 ? 0 : cy > (2 * H) / 3 ? 2 : 1;
  return ANCHORS[row * 3 + col];
}

/** Guías: se pega a 6 px de los bordes/centro del área y de los otros elementos. Devuelve la caja ajustada y las líneas. */
export function snapRect(r: MenuRect, others: MenuRect[], W: number, H: number, threshold = 6): { rect: MenuRect; gx: number[]; gy: number[] } {
  const xs = [0, W / 2, W, ...others.flatMap(o => [o.left, o.left + o.w / 2, o.left + o.w])];
  const ys = [0, H / 2, H, ...others.flatMap(o => [o.top, o.top + o.h / 2, o.top + o.h])];
  const best = (edges: number[], lines: number[]) => {
    let d = Infinity, line = NaN;
    for (const e of edges) for (const l of lines) if (Math.abs(l - e) < Math.abs(d) && Math.abs(l - e) <= threshold) { d = l - e; line = l; }
    return Number.isFinite(d) ? { d, line } : null;
  };
  const bx = best([r.left, r.left + r.w / 2, r.left + r.w], xs), by = best([r.top, r.top + r.h / 2, r.top + r.h], ys);
  return { rect: { ...r, left: r.left + (bx?.d ?? 0), top: r.top + (by?.d ?? 0) }, gx: bx ? [bx.line] : [], gy: by ? [by.line] : [] };
}
export const snapGrid = (v: number, grid: number) => (grid > 0 ? Math.round(v / grid) * grid : v);

/** Validar (sin romper): lo inválido se descarta; ids repetidos fuera. */
export function normalizeMenuLayout(raw: unknown): MenuLayout | undefined {
  if (raw == null) return undefined;
  const p = MenuLayoutSchema.safeParse(raw); if (!p.success) return undefined;
  const seen = new Set<string>();
  return { ...p.data, items: p.data.items.filter(i => !seen.has(i.id) && (seen.add(i.id), true)) };
}

/** Id libre del tipo pedido (button-1, button-2…). */
export function freeId(items: { id: string }[], base: string): string {
  let n = 1; while (items.some(i => i.id === `${base}-${n}`)) n++;
  return `${base}-${n}`;
}

const SIZES: Record<MenuType, { w: number; h: number }> = {
  image: { w: 240, h: 160 }, text: { w: 320, h: 60 }, button: { w: 260, h: 64 }, progress: { w: 520, h: 64 },
  news: { w: 340, h: 240 }, skin: { w: 150, h: 300 }, servers: { w: 280, h: 96 }, video: { w: 360, h: 200 }, block: { w: 200, h: 60 },
};
/** Elemento nuevo con valores de partida razonables, centrado (o donde se soltó: px del diseño desde el centro). */
export function newMenuElement(items: MenuElement[], type: (typeof MENU_TYPES)[number], at?: { x: number; y: number }): MenuElement {
  const s = SIZES[type]; const top = items.reduce((m, i) => Math.max(m, i.z), 0);
  const extra: Partial<MenuElement> =
    type === 'text' ? { text: { es: 'Texto', en: 'Text' }, color: '#ffffff', fontSize: 32 }
    : type === 'button' ? { text: { es: 'JUGAR', en: 'PLAY' }, action: { type: 'play' }, radius: 14, hover: true, fontSize: 24 }
    : type === 'image' || type === 'video' ? { radius: 8 } : {};
  return MenuElementSchema.parse({ id: freeId(items, type), type, anchor: 'c', x: Math.round(at?.x ?? 0), y: Math.round(at?.y ?? 0),
    w: s.w, h: s.h, z: Math.min(999, top + 1), ...extra });
}

/** Copia con id nuevo, un poco movida y encima de todo. */
export function duplicateElement(items: MenuElement[], el: MenuElement, offset = 20): MenuElement {
  const top = items.reduce((m, i) => Math.max(m, i.z), 0);
  return { ...structuredClone(el), id: freeId(items, el.type), x: el.x + offset, y: el.y + offset, z: Math.min(999, top + 1), locked: false };
}

/** Subir/bajar una capa: cambia el orden con el vecino y vuelve a numerar 1..n (así nunca hay empates). */
export function moveLayer(items: MenuElement[], id: string, dir: 1 | -1): MenuElement[] {
  const order = [...items].sort((a, b) => a.z - b.z);
  const i = order.findIndex(e => e.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return items;
  [order[i], order[j]] = [order[j], order[i]];
  const z = new Map(order.map((e, n) => [e.id, n + 1]));
  return items.map(e => ({ ...e, z: z.get(e.id)! }));
}

/** Medida natural (px del diseño, sin escala) de un bloque del diseño anterior: sirve de caja al migrar. */
const BLOCK_BASE: Record<string, { w: number; h: number }> = {
  logo: { w: 360, h: 130 }, user: { w: 240, h: 34 }, play: { w: 220, h: 56 }, quality: { w: 240, h: 40 }, keys: { w: 120, h: 40 },
  options: { w: 120, h: 40 }, skin: { w: 120, h: 40 }, logout: { w: 150, h: 36 }, music: { w: 220, h: 44 }, volume: { w: 44, h: 44 },
  lang: { w: 130, h: 40 }, loginMs: { w: 240, h: 48 }, loginOffline: { w: 220, h: 48 }, keep: { w: 170, h: 32 }, custom: { w: 160, h: 40 },
  title: { w: 320, h: 56 }, media: { w: 220, h: 160 }, player: { w: 150, h: 300 }, panel: { w: 350, h: 160 },
  news: { w: 374, h: 260 }, server: { w: 264, h: 90 }, requirements: { w: 680, h: 220 }, socials: { w: 200, h: 44 }, discord: { w: 220, h: 80 },
  progress: { w: 286, h: 60 }, mascot: { w: 176, h: 240 }, text: { w: 374, h: 120 }, gallery: { w: 440, h: 220 },
};
/** Caja de un bloque con su escala (px del diseño). */
export function blockBaseSize(it: LayoutItem): { w: number; h: number } {
  const d = BLOCK_BASE[it.kind] ?? { w: 160, h: 40 };
  const vertical = it.kind === 'socials' && it.vertical;
  const w = it.w ? (it.w * MENU_W) / 100 : vertical ? 44 : d.w;
  const h = it.h ? (it.h * MENU_H) / 100 : vertical ? 200 : d.h;
  return { w: w * it.scale, h: h * it.scale };
}
/** Cuánto se agranda el contenido de un bloque si se cambió el tamaño de su caja en el editor. */
export function blockScale(el: MenuElement): number {
  if (!el.block) return 1;
  const b = blockBaseSize(el.block);
  return el.block.scale * Math.max(0.05, Math.min(el.w / b.w, el.h / b.h));
}

/** MIGRACIÓN: del diseño de antes (posiciones en % del centro) al del editor visual. Cada bloque queda igual que antes
 *  en la ventana de 1100×680 (mismo centro, misma escala) y se pega al ancla más cercana. Los ocultos van ocultos. */
export function migrateLayout(layout: Layout | undefined): MenuLayout {
  if (!layout) return { ...EMPTY_MENU_LAYOUT, items: [] };
  // Capas: el mismo orden que antes (z y, a igual z, el orden de la lista), numeradas 1..n.
  const rank = new Map(layout.items.map((it, n) => ({ id: it.id, z: it.z ?? 0, n })).sort((a, b) => a.z - b.z || a.n - b.n).map((e, r) => [e.id, r + 1]));
  const items: MenuElement[] = layout.items.map(it => {
    const { w, h } = blockBaseSize(it);
    const cx = (it.x * MENU_W) / 100, cy = (it.y * MENU_H) / 100;
    const anchor = nearestAnchor(cx, cy, MENU_W, MENU_H);
    const pos = rectToElement(anchor, { left: cx - w / 2, top: cy - h / 2, w, h }, MENU_W, MENU_H);
    return MenuElementSchema.parse({ id: it.id, type: 'block', anchor, ...pos, w: Math.max(4, pos.w), h: Math.max(4, pos.h),
      z: Math.min(999, rank.get(it.id) ?? 1), visible: !it.hidden,
      opacity: 1, block: it });
  });
  return { version: 1, items };
}

/** Texto en el idioma del jugador: es → español; cualquier otro → inglés (si falta uno, se usa el otro). */
export function localText(t: MenuElement['text'], lang: string): string {
  if (!t) return '';
  const es = lang.toLowerCase().startsWith('es');
  return (es ? t.es || t.en : t.en || t.es) ?? '';
}

/** Archivos del pack que usa el editor visual (para no borrarlos al limpiar). */
export const menuMediaRefs = (l: MenuLayout | undefined) =>
  (l?.items ?? []).flatMap(i => [...(i.src ? [i.src] : []), ...(i.block?.src ? [i.block.src] : []), ...(i.block?.srcs ?? [])]);

/** ¿Se ve en esta ventana? (oculto o «ocultar en celular» en ventana angosta). */
export const isShown = (el: MenuElement, W: number) => el.visible && !(el.hideMobile && W < MOBILE_MAX_W);
