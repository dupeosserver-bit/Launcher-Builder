// Diseño del menú del launcher (Layout Editor). Puro: lo usan el main (validar player.json), el Builder (plantilla
// del creador) y el componente LayoutCanvas. x/y = centro del botón en % del área: sirve para cualquier tamaño de ventana.
import { z } from 'zod';
import { SERVER_ADDRESS_RE } from '../server/address';

export const BUILTINS = ['logo', 'user', 'play', 'quality', 'keys', 'options', 'skin', 'logout'] as const;
/** Botones integrados de la pantalla de entrada armada con bloques. */
export const LOGIN_BUILTINS = ['lang', 'loginMs', 'loginOffline', 'keep'] as const;
/** Música y bocina: en los dos diseños (menú y entrada). La mini barra de música (reproducir/pausar, siguiente y volumen)
 *  está puesta por defecto abajo a la izquierda; la bocina sola viene oculta (se pone si se quita la barra). */
export const AUDIO_BUILTINS = ['music', 'volume'] as const;
export type BuiltinKind = (typeof BUILTINS)[number] | (typeof LOGIN_BUILTINS)[number] | (typeof AUDIO_BUILTINS)[number];
export const isAudio = (k: string) => (AUDIO_BUILTINS as readonly string[]).includes(k);
/** Los esenciales no se pueden borrar ni ocultar (JUGAR; y en la entrada, la forma de entrar sin premium). */
export const ESSENTIAL: BuiltinKind[] = ['play', 'loginOffline'];
/** Bloques con datos de la serie (Fase 2): los dibuja cada app con sus datos (novedades, servidor, requisitos…). */
export const WIDGETS = ['news', 'server', 'requirements', 'socials', 'discord', 'progress', 'mascot', 'text', 'gallery'] as const;
export type WidgetKind = (typeof WIDGETS)[number];
export const isWidget = (k: string): k is WidgetKind => (WIDGETS as readonly string[]).includes(k);
export const ICONS = ['discord', 'youtube', 'twitch', 'x', 'tiktok', 'instagram', 'soundcloud', 'web', 'folder', 'link'] as const;
export type IconId = (typeof ICONS)[number];
export const FOLDERS = ['mods', 'resourcepacks', 'shaderpacks', 'screenshots', 'logs', 'config'] as const;
/** Elementos libres estilo FancyMenu: imagen/GIF/vídeo, título, personaje (render de la skin) y panel/separador. */
export const ELEMENTS = ['media', 'title', 'player', 'panel'] as const;
export type ElementKind = (typeof ELEMENTS)[number];
export const isBuiltin = (k: string): k is BuiltinKind => (BUILTINS as readonly string[]).includes(k) || (LOGIN_BUILTINS as readonly string[]).includes(k) || isAudio(k);
export const isElement = (k: string): k is ElementKind => (ELEMENTS as readonly string[]).includes(k);
/** Archivo de un elemento: pack:<ruta en el pack> (plantilla del creador) o player:<archivo> (elegido por el jugador). */
const SRC = /^(pack:[\w-][\w./-]{0,199}|player:[\w-][\w.-]{0,99})$/;

const pct = z.number().min(0).max(100);
export const LayoutItemSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  kind: z.enum([...BUILTINS, ...LOGIN_BUILTINS, ...AUDIO_BUILTINS, 'custom', ...ELEMENTS, ...WIDGETS]),
  x: pct, y: pct,
  scale: z.number().min(0.3).max(5).default(1),
  /** Ancho en % del área (al estirar un lateral); sin él, el ancho natural del botón. */
  w: z.number().min(1).max(100).optional(),
  /** Alto en % del área (paneles y separadores). */
  h: z.number().min(0.2).max(100).optional(),
  opacity: z.number().min(0.05).max(1).default(1),
  /** Giro en grados y capa (más alto = delante). Sin ellos: 0. */
  rotate: z.number().min(-180).max(180).optional(),
  z: z.number().int().min(0).max(99).optional(),
  /** Color del título o del panel. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  src: z.string().regex(SRC).refine(s => !s.includes('..'), 'Ruta no válida').optional(),
  /** Botón por defecto quitado del menú (se puede volver a poner desde "Añadir"). */
  hidden: z.boolean().optional(),
  /** Texto propio: en los integrados sustituye al texto por defecto (p. ej. "JUGAR"); en los personalizados es su texto. */
  label: z.string().max(60).optional(),
  /** Texto largo del bloque «Texto». */
  body: z.string().max(800).optional(),
  /** Imágenes del bloque «Galería». */
  srcs: z.array(z.string().regex(SRC).refine(s => !s.includes('..'), 'Ruta no válida')).max(12).optional(),
  /** Redes en columna (si no, en fila). */
  vertical: z.boolean().optional(),
  /** Video con sonido (si no, siempre en silencio). */
  sound: z.boolean().optional(),
  icon: z.enum(ICONS).optional(),
  /** Bloque «Servidor»: su IP o dominio («host» o «host:puerto»). Sin él, el servidor general de la serie. */
  server: z.string().regex(SERVER_ADDRESS_RE).optional(),
  action: z.discriminatedUnion('type', [
    // Solo https: un enlace del menú nunca abre file:, javascript: ni similares.
    z.object({ type: z.literal('url'), url: z.string().max(500).regex(/^https:\/\/[^\s]+$/) }),
    z.object({ type: z.literal('folder'), folder: z.enum(FOLDERS) }),
  ]).optional(),
});
export type LayoutItem = z.infer<typeof LayoutItemSchema>;

export const LayoutSchema = z.object({
  version: z.literal(1),
  items: z.array(LayoutItemSchema).max(80),
  /** Fondo elegido por el jugador (archivo copiado en su carpeta); sin él se usa el del creador. */
  background: z.object({ type: z.enum(['image', 'video']), file: z.string().regex(/^[\w.-]+$/) }).optional(),
});
export type Layout = z.infer<typeof LayoutSchema>;

/** Donde estaban antes (barra de música abajo a la izquierda, bocina arriba a la derecha): así los proyectos viejos
 *  la reciben en su lugar de siempre al normalizar. */
const AUDIO_DEFAULTS: LayoutItem[] = [
  { id: 'music', kind: 'music', x: 9, y: 92, scale: 1, opacity: 1, z: 5 },
  { id: 'volume', kind: 'volume', x: 95, y: 6, scale: 1, opacity: 1, z: 5, hidden: true },
];
export const DEFAULT_LAYOUT: Layout = { version: 1, items: [
  { id: 'logo', kind: 'logo', x: 50, y: 20, scale: 1, opacity: 1 },
  { id: 'user', kind: 'user', x: 50, y: 40, scale: 1, opacity: 1 },
  { id: 'play', kind: 'play', x: 50, y: 51, scale: 1.2, opacity: 1 },
  { id: 'quality', kind: 'quality', x: 50, y: 61, scale: 1, opacity: 1 },
  { id: 'keys', kind: 'keys', x: 38, y: 70, scale: 1, opacity: 1 },
  { id: 'options', kind: 'options', x: 50, y: 70, scale: 1, opacity: 1 },
  { id: 'skin', kind: 'skin', x: 62, y: 70, scale: 1, opacity: 1 },
  { id: 'logout', kind: 'logout', x: 50, y: 79, scale: 0.9, opacity: 0.85 },
  ...AUDIO_DEFAULTS,
] };

/** Pantalla de entrada armada con bloques: logo arriba y abajo los botones para entrar. */
export const DEFAULT_LOGIN_LAYOUT: Layout = { version: 1, items: [
  { id: 'logo', kind: 'logo', x: 14, y: 12, scale: 0.8, opacity: 1 },
  { id: 'panel-1', kind: 'panel', x: 50, y: 88, w: 62, h: 11, scale: 1, opacity: 0.6, color: '#000000', z: 0 },
  { id: 'lang', kind: 'lang', x: 25, y: 88, scale: 1, opacity: 1, z: 1 },
  { id: 'loginMs', kind: 'loginMs', x: 41, y: 88, scale: 1, opacity: 1, z: 1 },
  { id: 'loginOffline', kind: 'loginOffline', x: 58, y: 88, scale: 1, opacity: 1, z: 1 },
  { id: 'keep', kind: 'keep', x: 72, y: 88, scale: 1, opacity: 1, z: 1 },
  ...AUDIO_DEFAULTS,
] };

/** Valida y completa: añade los botones integrados que falten (versiones nuevas) y descarta lo inválido.
 *  defaults: de dónde salen los integrados que falten (el menú o la pantalla de entrada). */
export function normalizeLayout(raw: unknown, base: Layout = DEFAULT_LAYOUT, defaults: Layout = DEFAULT_LAYOUT): Layout {
  const parsed = LayoutSchema.safeParse(raw);
  const src = parsed.success ? parsed.data : base;
  const seen = new Set<string>(); const items: LayoutItem[] = [];
  for (const it of src.items) {
    if (seen.has(it.id) || (isBuiltin(it.kind) && items.some(i => i.kind === it.kind))) continue;
    seen.add(it.id); items.push(ESSENTIAL.includes(it.kind as BuiltinKind) && it.hidden ? { ...it, hidden: undefined } : it);
  }
  for (const def of [...base.items, ...defaults.items])
    if (isBuiltin(def.kind) && !items.some(i => i.kind === def.kind)) { items.push({ ...def }); seen.add(def.id); }
  return { ...src, items };
}

/** Todo se puede quitar menos los esenciales (JUGAR). Los por defecto se ocultan en vez de borrarse. */
export const isDeletable = (it: LayoutItem) => !ESSENTIAL.includes(it.kind as BuiltinKind);
export const hiddenBuiltins = (l: Layout) => l.items.filter(i => isBuiltin(i.kind) && i.hidden);

/** Nuevo elemento libre con valores de partida razonables (centrado, sin girar, delante del fondo). */
export function newElement(existing: LayoutItem[], kind: ElementKind, p: { src?: string; label?: string; separator?: boolean }): LayoutItem {
  let n = 1; while (existing.some(i => i.id === `${kind}-${n}`)) n++;
  const base = { id: `${kind}-${n}`, kind, x: 50, y: 50, scale: 1, opacity: 1, z: 1 };
  const extra = kind === 'media' ? { w: 20, src: p.src }
    : kind === 'title' ? { label: (p.label ?? '').slice(0, 60), scale: 1.6, color: '#ffffff', y: 12 }
    : kind === 'player' ? { w: 14, x: 82, y: 58 }
    : p.separator ? { w: 40, h: 0.6, color: '#ffffff', opacity: 0.6, z: 0 } : { w: 32, h: 24, color: '#000000', opacity: 0.45, z: 0 };
  return LayoutItemSchema.parse({ ...base, ...extra });
}

export const normalizeLoginLayout = (raw: unknown) => normalizeLayout(raw, DEFAULT_LOGIN_LAYOUT, DEFAULT_LOGIN_LAYOUT);

/** Nuevo bloque con datos (novedades, servidor, requisitos…) con un tamaño de partida razonable. */
export function newWidget(existing: LayoutItem[], kind: WidgetKind, p: { src?: string; server?: string } = {}): LayoutItem {
  let n = 1; while (existing.some(i => i.id === `${kind}-${n}`)) n++;
  const W: Record<WidgetKind, Partial<LayoutItem>> = { news: { w: 34 }, server: { w: 24 }, requirements: { w: 62 }, socials: { vertical: true, x: 95 },
    discord: { w: 20 }, progress: { w: 26, x: 84, y: 92 }, mascot: { w: 16, x: 90, y: 80 }, text: { w: 34, body: '' }, gallery: { w: 40, srcs: p.src ? [p.src] : [] } };
  return LayoutItemSchema.parse({ id: `${kind}-${n}`, kind, x: 50, y: 50, scale: 1, opacity: 1, z: 1, ...W[kind],
    ...(kind === 'server' && p.server ? { server: p.server } : {}) });
}

/** Archivos que usa el diseño (para no borrarlos al limpiar). */
export const mediaRefs = (l: Layout) => l.items.flatMap(i => [...(i.src ? [i.src] : []), ...(i.srcs ?? [])]);

/** Botón personalizado (con acción) o texto libre (sin acción ni icono). */
export function newCustomItem(existing: LayoutItem[], p: { label: string; icon?: IconId; action?: LayoutItem['action'] }): LayoutItem {
  let n = 1; while (existing.some(i => i.id === `custom-${n}`)) n++;
  return LayoutItemSchema.parse({ id: `custom-${n}`, kind: 'custom', x: p.action ? 90 : 50, y: 10 + ((n - 1) % 8) * 9, scale: 1, opacity: 1,
    label: p.label.slice(0, 60), ...(p.action ? { icon: p.icon, action: p.action } : {}) });
}

/** Elementos con texto que se puede cambiar desde la barra (el logo es una imagen). */
export const hasText = (it: LayoutItem) => it.kind !== 'logo' && !['media', 'player', 'panel', 'lang', 'keep', ...AUDIO_BUILTINS, ...WIDGETS].includes(it.kind);

/** Ajusta x/y al área visible (en %) para que ningún botón quede fuera al arrastrar. */
export const clampPct = (v: number) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));

/** Dirección del bloque «Servidor»: la suya o, en proyectos viejos (sin campo), la del servidor general de la serie. */
export const serverOf = (it: LayoutItem, general?: string) => it.server ?? general;
/** Direcciones de servidor que usa el diseño (para pedir su estado y para permitir entrar directo solo a esas). */
export const serverAddresses = (layouts: (Layout | undefined)[], general?: string) =>
  [...new Set([...(general ? [general] : []), ...layouts.flatMap(l => l?.items.filter(i => i.kind === 'server' && !i.hidden && i.server).map(i => i.server!) ?? [])])];
