// Opciones básicas de Minecraft tal como las muestra el juego (rangos, pasos y textos) y su codificación en
// options.txt según la versión. Puro: lo usan los renderers del Builder y del launcher.

export type Raw = string | number | boolean;
/** Texto a mostrar: literal o clave de traducción (con parámetros). */
export type Shown = string | { k: string; v?: Record<string, unknown> };

/** "1.20.1" ≥ "1.19"? Snapshots/raros ("24w14a") se tratan como la última versión. */
export function mcAtLeast(mc: string, min: string): boolean {
  const a = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(mc); if (!a) return true;
  const b = min.split('.').map(Number);
  const x = [Number(a[1]), Number(a[2]), Number(a[3] ?? 0)];
  for (let i = 0; i < 3; i++) if (x[i] !== (b[i] ?? 0)) return x[i] > (b[i] ?? 0);
  return true;
}

const num = (raw: Raw | undefined) => { const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? '').replace(/"/g, '')); return Number.isFinite(n) ? n : undefined; };
const unq = (raw: Raw | undefined) => raw === undefined ? undefined : String(raw).replace(/^"|"$/g, '');
const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

type Base = { id: string; group: 'video' | 'sound' | 'controls'; since?: string; key: (mc: string) => string };
export type SliderDef = Base & { kind: 'slider'; min: number; max: number; step: number; def: number;
  toRaw: (ui: number) => Raw; fromRaw: (raw: Raw | undefined) => number | undefined; show: (ui: number) => Shown };
export type ChoiceDef = Base & { kind: 'choice'; def: string; choices: (mc: string) => { value: string; label: string }[];
  toRaw: (ui: string, mc: string) => Raw; fromRaw: (raw: Raw | undefined) => string | undefined };
export type ToggleDef = Base & { kind: 'toggle'; def: boolean };
export type OptionDef = SliderDef | ChoiceDef | ToggleDef;

const k = (key: string) => () => key;
const pct = (scale: number) => ({ toRaw: (ui: number) => round(ui / scale), fromRaw: (raw: Raw | undefined) => { const n = num(raw); return n === undefined ? undefined : Math.round(n * scale); } });
const int = { toRaw: (ui: number) => ui, fromRaw: (raw: Raw | undefined) => { const n = num(raw); return n === undefined ? undefined : Math.round(n); } };
const volume = (id: string, cat: string): SliderDef => ({ id, group: 'sound', kind: 'slider', key: k(`soundCategory_${cat}`), min: 0, max: 100, step: 1, def: 100,
  ...pct(100), show: v => v === 0 ? { k: 'mc.off' } : `${v}%` });

export const GAME_OPTIONS: OptionDef[] = [
  { id: 'maxFps', group: 'video', kind: 'slider', key: k('maxFps'), min: 10, max: 260, step: 10, def: 120, ...int,
    show: v => v >= 260 ? { k: 'mc.unlimited' } : { k: 'mc.fps', v: { n: v } } },
  { id: 'renderDistance', group: 'video', kind: 'slider', key: k('renderDistance'), min: 2, max: 32, step: 1, def: 12, ...int,
    show: v => ({ k: 'mc.chunks', v: { n: v } }) },
  { id: 'simulationDistance', group: 'video', since: '1.18', kind: 'slider', key: k('simulationDistance'), min: 5, max: 32, step: 1, def: 12, ...int,
    show: v => ({ k: 'mc.chunks', v: { n: v } }) },
  { id: 'gamma', group: 'video', kind: 'slider', key: k('gamma'), min: 0, max: 100, step: 1, def: 50, ...pct(100),
    show: v => v === 0 ? { k: 'mc.moody' } : v === 100 ? { k: 'mc.bright' } : `+${v}%` },
  // options.txt guarda el FOV normalizado: (grados − 70) / 40.
  { id: 'fov', group: 'video', kind: 'slider', key: k('fov'), min: 30, max: 110, step: 1, def: 70,
    toRaw: v => round((v - 70) / 40), fromRaw: raw => { const n = num(raw); return n === undefined ? undefined : Math.round(n * 40 + 70); },
    show: v => v === 70 ? { k: 'mc.normal' } : v === 110 ? { k: 'mc.quakePro' } : String(v) },
  { id: 'guiScale', group: 'video', kind: 'slider', key: k('guiScale'), min: 0, max: 6, step: 1, def: 0, ...int,
    show: v => v === 0 ? { k: 'mc.auto' } : String(v) },
  { id: 'graphicsMode', group: 'video', kind: 'choice', def: '1',
    // Antes de 1.16 solo existía fancyGraphics (true/false).
    key: mc => mcAtLeast(mc, '1.16') ? 'graphicsMode' : 'fancyGraphics',
    choices: mc => [{ value: '0', label: 'mc.fast' }, { value: '1', label: 'mc.fancy' }, ...(mcAtLeast(mc, '1.16') ? [{ value: '2', label: 'mc.fabulous' }] : [])],
    toRaw: (v, mc) => mcAtLeast(mc, '1.16') ? Number(v) : v !== '0',
    fromRaw: raw => raw === undefined ? undefined : unq(raw) === 'true' ? '1' : unq(raw) === 'false' ? '0' : unq(raw) },
  // Desde 1.19 los valores de texto van entre comillas en options.txt.
  { id: 'renderClouds', group: 'video', kind: 'choice', key: k('renderClouds'), def: 'true',
    choices: () => [{ value: 'true', label: 'mc.fancy' }, { value: 'fast', label: 'mc.fast' }, { value: 'false', label: 'mc.off' }],
    toRaw: (v, mc) => mcAtLeast(mc, '1.19') ? `"${v}"` : v, fromRaw: unq },
  { id: 'particles', group: 'video', kind: 'choice', key: k('particles'), def: '0',
    choices: () => [{ value: '0', label: 'mc.all' }, { value: '1', label: 'mc.decreased' }, { value: '2', label: 'mc.minimal' }],
    toRaw: v => Number(v), fromRaw: raw => raw === undefined ? undefined : String(num(raw) ?? 0) },
  { id: 'enableVsync', group: 'video', kind: 'toggle', key: k('enableVsync'), def: true },
  { id: 'fullscreen', group: 'video', kind: 'toggle', key: k('fullscreen'), def: false },
  { id: 'entityShadows', group: 'video', kind: 'toggle', key: k('entityShadows'), def: true },
  volume('volumeMaster', 'master'), volume('volumeMusic', 'music'),
  // Sensibilidad: 0.5 en options.txt = 100 % en el juego.
  { id: 'mouseSensitivity', group: 'controls', kind: 'slider', key: k('mouseSensitivity'), min: 0, max: 200, step: 1, def: 100, ...pct(200),
    show: v => v === 0 ? { k: 'mc.yawn' } : v === 200 ? { k: 'mc.hyperspeed' } : `${v}%` },
];

export const optionsFor = (mc: string) => GAME_OPTIONS.filter(o => !o.since || mcAtLeast(mc, o.since));

/** Valor que muestra el control (decodificado) o undefined si options.txt no lo define. */
export function readOption(def: OptionDef, values: Record<string, Raw>, mc: string): number | string | boolean | undefined {
  const raw = values[def.key(mc)];
  if (def.kind === 'toggle') return raw === undefined ? undefined : String(raw).replace(/"/g, '') === 'true';
  return def.fromRaw(raw);
}

/** Valor del control → valor de options.txt (clave correcta para la versión). */
export function writeOption(def: OptionDef, ui: number | string | boolean, mc: string): [string, Raw] {
  const raw = def.kind === 'toggle' ? Boolean(ui) : def.kind === 'slider' ? def.toRaw(Number(ui)) : def.toRaw(String(ui), mc);
  return [def.key(mc), raw];
}

/** Teclas básicas: clave de options.txt, id de traducción y valor por defecto del juego (1.13+). */
export const DEFAULT_KEYBINDS: { key: string; id: string; def: string }[] = ([
  ['forward', 'key.keyboard.w'], ['back', 'key.keyboard.s'], ['left', 'key.keyboard.a'], ['right', 'key.keyboard.d'],
  ['jump', 'key.keyboard.space'], ['sneak', 'key.keyboard.left.shift'], ['sprint', 'key.keyboard.left.control'],
  ['attack', 'key.mouse.left'], ['use', 'key.mouse.right'], ['pickItem', 'key.mouse.middle'],
  ['inventory', 'key.keyboard.e'], ['drop', 'key.keyboard.q'], ['swapOffhand', 'key.keyboard.f'], ['chat', 'key.keyboard.t'],
  ['command', 'key.keyboard.slash'], ['playerlist', 'key.keyboard.tab'], ['togglePerspective', 'key.keyboard.f5'],
  ['screenshot', 'key.keyboard.f2'], ['fullscreen', 'key.keyboard.f11'],
] as const).map(([id, def]) => ({ key: `key_key.${id}`, id, def }));

const KEY_CAP: Record<string, string> = {
  shift: 'Shift', control: 'Ctrl', alt: 'Alt', win: 'Win', enter: 'Enter', tab: 'Tab', backspace: 'Backspace',
  'caps.lock': 'Caps Lock', insert: 'Insert', delete: 'Delete', home: 'Home', end: 'End', 'page.up': 'Page Up',
  'page.down': 'Page Down', up: '↑', down: '↓', left: '←', right: '→', minus: '-', equal: '=', 'left.bracket': '[',
  'right.bracket': ']', backslash: '\\', semicolon: ';', apostrophe: "'", 'grave.accent': '`', comma: ',', period: '.',
  slash: '/', add: '+', subtract: '-', multiply: '*', divide: '/', decimal: '.', escape: 'Esc',
};
/** Cómo se enseña una tecla de options.txt: «Shift izq.», «Clic derecho», «F5»… (nunca «left.shift»). */
export function keyShown(v: string): Shown {
  const m = /^key\.(keyboard|mouse)\.(.+)$/.exec(v); if (!m) return v;
  const n = m[2];
  if (m[1] === 'mouse') return /^(left|middle|right)$/.test(n) ? { k: `txt.mouse.${n}` } : { k: 'txt.mouse.n', v: { n } };
  const side = /^(left|right)\.(shift|control|alt|win)$/.exec(n);
  if (side) return { k: `txt.key.${side[1]}`, v: { key: KEY_CAP[side[2]] } };
  if (n === 'space') return { k: 'txt.key.space' };
  if (n.startsWith('keypad.')) return `Num ${KEY_CAP[n.slice(7)] ?? n.slice(7).toUpperCase()}`;
  return KEY_CAP[n] ?? n.toUpperCase();
}
