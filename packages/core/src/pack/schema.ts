import { z } from 'zod';
import { StyleSchema } from './style';
import { BG_FITS } from './bgFit';
import { YT_ID_RE } from './youtube';
import { ICONS } from '../layout/layout';
/** Filas de «Requisitos del sistema» (el creador escribe mínimos y recomendados por sistema). */
export const REQ_ROWS = ['os', 'arch', 'cpu', 'cpuFeatures', 'gpu', 'ram', 'storage'] as const;
const ReqSide = z.record(z.enum(REQ_ROWS), z.string().max(160));
const ReqOs = z.object({ min: ReqSide.default({}), rec: ReqSide.default({}) });
export const RequirementsSchema = z.object({ windows: ReqOs.optional(), mac: ReqOs.optional(), linux: ReqOs.optional() }).default({});
import { LayoutSchema } from '../layout/layout';
import { MenuLayoutSchema } from '../layout/menuLayout';

const sha1 = z.string().regex(/^[a-f0-9]{40}$/);
const relPath = z.string().min(1);

/** Ids del mismo archivo en las dos páginas (por sha1/murmur2) y modIds del jar: para «Ya instalado» aunque venga de otra página. */
const linked = { links: z.object({ modrinth: z.string().optional(), curseforge: z.number().int().optional() }).optional(),
  modIds: z.array(z.string()).optional(),
  /** Dependencia: archivos de los mods que la trajeron (al quitarlos se ofrece quitarla). Sin campo = la eligió el creador. */
  depOf: z.array(z.string()).optional(),
  /** Resource pack pesado: en una PC con gráficos básicos (modo Baja) se desactiva. Sin campo: según el nombre. */
  heavy: z.boolean().optional() };
export const PackFileSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('embedded'), file: relPath, sha1, ...linked }),
  z.object({ source: z.literal('modrinth'), projectId: z.string(), versionId: z.string(),
    file: relPath, url: z.string().url(), sha1, ...linked }),
  z.object({ source: z.literal('curseforge'), projectId: z.number().int(), fileId: z.number().int(),
    file: relPath, url: z.string().url().nullable(), sha1, ...linked }),
]);
export type PackFile = z.infer<typeof PackFileSchema>;
export const TierSchema = z.enum(['low', 'medium', 'high']);

const LoaderSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('vanilla') }),
  z.object({ type: z.enum(['forge', 'neoforge', 'fabric']), version: z.string().min(1) }),
]);
export type LoaderType = 'vanilla' | 'forge' | 'neoforge' | 'fabric';

export const AFTER_LAUNCH = ['keep', 'minimize', 'close'] as const;
export type AfterLaunch = (typeof AFTER_LAUNCH)[number];

/** Versión del pack: de 1 a 6 números separados por puntos (2, 0.1.0, 1.0.1.2…). */
export const PACK_VERSION_RE = /^\d+(\.\d+){0,5}$/;

/** Novedades (sección Novedades del Builder): en el pack y en news.json junto al manifiesto. */
export const NewsItemSchema = z.object({ id: z.string().min(1).max(40), title: z.string().min(1).max(120), text: z.string().max(2000),
  at: z.number().int(), hidden: z.boolean().default(false), until: z.number().int().nullable().default(null) });
export const NewsListSchema = z.array(NewsItemSchema).max(50);
export type NewsItem = z.infer<typeof NewsItemSchema>;

export const PackSchema = z.object({
  schema: z.literal(1),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  name: z.string().min(1),
  /** Juego del launcher: 'minecraft' (por defecto) u otro juego con mods (7dtd, valheim, ark…). */
  game: z.string().regex(/^[a-z0-9-]{1,30}$/).default('minecraft'),
  /** Otros juegos: su AppID de Steam (para encontrarlo en la PC del jugador y abrirlo). */
  steamAppId: z.number().int().positive().optional(),
  packVersion: z.string().regex(PACK_VERSION_RE),
  minecraft: z.string().default(''),
  loader: LoaderSchema,
  memory: z.object({ minMb: z.number().int().min(512), maxMb: z.number().int().min(1024) }),
  javaArgs: z.array(z.string()).default([]),
  /** Variables de entorno al lanzar el juego (NOMBRE → valor). */
  env: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/), z.string().max(2000)).default({}),
  mods: z.array(PackFileSchema).default([]),
  resourcePacks: z.array(PackFileSchema).default([]),
  shaderPacks: z.array(PackFileSchema).default([]),
  overrides: z.array(z.object({ path: relPath, sha1 })).default([]),
  performance: z.object({ defaultTier: TierSchema.nullable().default(null), playerCanChoose: z.boolean().default(false),
    /** Mirar la tarjeta de video en la primera instalación y usar la gama Baja si es muy débil (lowEnd.ts). */
    autoLowEnd: z.boolean().default(true) }).default({}),
  options: z.object({ keybinds: z.record(z.string()).default({}) })
    .catchall(z.union([z.string(), z.number(), z.boolean()])).default({}),
  modConfigs: z.record(z.unknown()).default({}),
  optionsPolicy: z.enum(['firstInstall', 'everyUpdate']).default('firstInstall'),
  /** Reinstalación limpia en esta versión (0.2.28): quien viene de otra versión parte de cero (cleanInstall.ts). */
  cleanInstall: z.boolean().optional(),
  launcherUi: z.object({
    enabled: z.boolean().default(true),
    title: z.string().optional(), logo: z.string().optional(), background: z.string().optional(), icon: z.string().optional(),
    /** Mascota o personaje de la serie (PNG) que sale abajo a la derecha en la pantalla de inicio de sesión «barra». */
    mascot: z.string().optional(),
    /** Pantalla de inicio de sesión: «cards» (dos tarjetas) o «bar» (fondo completo con una barra flotante abajo). */
    login: z.object({ style: z.enum(['cards', 'bar', 'blocks']).default('cards'),
      /** Código de invitación de Discord (discord.gg/<código>): muestra los miembros y abre la invitación. */
      discordInvite: z.string().regex(/^[A-Za-z0-9-]{2,32}$/).optional(),
      languages: z.boolean().default(true) }).default({}),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#e11d48'),
    features: z.object({ keybinds: z.boolean().default(true), skin: z.boolean().default(true),
      ram: z.boolean().default(false), options: z.boolean().default(true), variables: z.boolean().default(true),
      /** RAM bloqueada por el creador (el jugador no la cambia). Sin el campo (proyectos viejos) = el jugador puede. `ram` ya no se usa. */
      ramLocked: z.boolean().default(false) }).default({}),
    /** Qué hace el launcher al abrir el juego: quedarse, minimizarse o cerrarse (el jugador puede cambiarlo en sus Ajustes). */
    afterLaunch: z.enum(AFTER_LAUNCH).default('minimize'),
    /** Estilo global (paso «Estilo» del Builder): colores, tipografía, esquinas, fondo, tarjetas, brillo, animaciones. */
    style: StyleSchema.default({}),
    /** Servidor de la serie (opcional): el Builder y el launcher muestran si está en línea y cuántos jugadores hay. */
    server: z.string().max(253).regex(/^[^\s/]+$/).optional(),
    /** Plantilla inicial del menú (Diseño del Menú del Builder); el jugador parte de ella y puede restablecerla. */
    layout: LayoutSchema.optional(),
    /** Música de fondo: solo archivos que sube el creador (branding/music/*.mp3|ogg). Se detiene al pulsar JUGAR. */
    music: z.object({ tracks: z.array(z.string().regex(/^branding\/music\/[\w.-]{1,80}\.(mp3|ogg)$/)).max(10).default([]),
      volume: z.number().int().min(0).max(100).default(40), shuffle: z.boolean().default(false),
      /** false = el launcher empieza en silencio (el jugador la activa con la bocina). */
      autoplay: z.boolean().default(true), login: z.boolean().default(true), main: z.boolean().default(true),
      /** Música por enlace de YouTube (ids de video), además de los archivos. Sin el campo: solo archivos. */
      youtube: z.array(z.string().regex(YT_ID_RE)).max(10).optional() }).default({}),
    /** El video de fondo suena (si no, siempre va en silencio). */
    bgSound: z.boolean().default(false),
    /** Fondo con video de YouTube (sin internet se usa el fondo normal como respaldo). vertical = Shorts (9:16). */
    bgYoutube: z.object({ id: z.string().regex(YT_ID_RE), vertical: z.boolean().optional(), sound: z.boolean().optional(),
      volume: z.number().int().min(0).max(100).optional() }).optional(),
    /** Cómo se acomoda el fondo (sin el campo = «Llenar» centrado, como en proyectos viejos). */
    bgFit: z.enum(BG_FITS).optional(),
    /** Punto importante del fondo (0–100 %): la parte que no se debe cortar. */
    bgFocus: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional(),
    /** Ancho y alto originales del fondo (se guardan al subirlo; los usa «Automático»). */
    bgSize: z.object({ w: z.number().int().positive().max(100000), h: z.number().int().positive().max(100000) }).optional(),
    /** Editor visual del menú (0.2.25): si está, la pantalla principal del launcher se dibuja con él (anclas). Sin él, como antes. */
    menuLayout: MenuLayoutSchema.optional(),
    /** Pantalla de entrada armada con bloques (login.style = 'blocks'). */
    loginLayout: LayoutSchema.optional(),
    /** Requisitos del sistema (bloque «Requisitos»). */
    requirements: RequirementsSchema,
    /** Redes de la serie (bloque «Redes»): solo enlaces https. */
    socials: z.array(z.object({ icon: z.enum(ICONS), url: z.string().max(500).regex(/^https:\/\/[^\s]+$/) })).max(10).default([]),
  }).default({}),
  updateUrl: z.string().url().nullable().default(null),
  /** Llave pública ed25519 del creador (base64): el launcher solo acepta manifiestos firmados con ella. */
  updateKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/).optional(),
  /** Novedades de la serie (sección Novedades del Builder); el launcher del jugador las muestra. La más nueva primero. */
  news: NewsListSchema.default([]),
  /** Datos PÚBLICOS de autenticación que el Builder inyecta al exportar (nunca secretos como la key de CurseForge). */
  auth: z.object({ msClientId: z.string().min(1).optional(), supabaseUrl: z.string().url().optional(),
    supabaseAnonKey: z.string().min(1).optional(),
    /** Cuenta del creador que exportó (id público): el launcher pregunta a la nube si sigue autorizado para Microsoft. */
    creator: z.string().uuid().optional() }).strict().default({}),
}).superRefine((p, ctx) => {
  if (p.game === 'minecraft' && !p.minecraft)
    ctx.addIssue({ code: 'custom', path: ['minecraft'], message: 'Falta la versión de Minecraft' });
  if (p.loader.type === 'vanilla' && p.mods.length > 0)
    ctx.addIssue({ code: 'custom', path: ['mods'], message: 'Vanilla no admite mods' });
  if (p.memory.maxMb < p.memory.minMb)
    ctx.addIssue({ code: 'custom', path: ['memory'], message: 'La memoria máxima debe ser ≥ la mínima' });
});
export type Pack = z.infer<typeof PackSchema>;

export function parsePack(json: unknown): Pack {
  const r = PackSchema.safeParse(json);
  if (!r.success) throw new Error(r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n'));
  return r.data;
}
