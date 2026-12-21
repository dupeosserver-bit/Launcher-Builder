// Catálogo de juegos con mods (Más juegos, Explorar y «Nuevo proyecto»). Lógica pura: la usan el main y la ventana.
// appid = ficha de Steam (para detectar si está instalado, su portada y abrirlo con steam://run/<appid>).
// cfId = id del juego en CurseForge (verificado con /v1/games el 12-nov-2026). Solo se usa si la llave lo permite.
// nexus = dominio del juego en Nexus Mods. thunderstore = comunidad de Thunderstore (mods con BepInEx, descarga libre).
// wiki = [idioma, artículo] de Wikipedia para la portada de los juegos sin ficha de Steam.
export type ModSource = 'modrinth' | 'curseforge' | 'nexus' | 'thunderstore' | 'workshop';
export type GameLink = { label: string; url: string };
/** Dónde van los mods: carpeta del juego (base 'game'), de Documentos, o «abrir el archivo» (Bedrock lo importa solo).
 *  Sin install: el juego instala los mods desde su propio menú o no se pueden poner del lado del jugador. */
export type GameInstall = { base: 'game' | 'documents'; dir: string; unzip: boolean; perMod?: boolean } | { base: 'open' };
export type GameInfo = {
  id: string; name: string; appid?: number; cfId?: number; nexus?: string; thunderstore?: string;
  wiki?: [lang: string, title: string]; tool: string;
  /** AppID del Workshop de Steam que se puede listar con la llave de Steam Web API (p. ej. tModLoader = 1281930). */
  workshop?: number;
  install?: GameInstall;
  /** Cargador de mods que hace falta en la carpeta del juego (se revisa que exista `check`; vacío = no se puede revisar). */
  loader?: { name: string; check: string; url: string };
  /** Páginas sin API (uMod, Carbon, MCPEDL…): solo enlaces. */
  links?: GameLink[];
  /** Juego con anticheat: no se instala nada del lado del jugador. */
  anticheat?: boolean;
  /** Hay nota de traducción (juegos.note.<id>) que explica cómo se usan los mods de ese juego. */
  note?: boolean;
  /** Tipos de contenido de CurseForge (clase → clave de traducción explore.kinds.<k>). */
  cfClasses?: { kind: string; classId: number }[];
  /** Juego agregado a mano («Agregar juego»). */
  custom?: boolean;
  /** «Crear .exe para compartir»: cómo se ponen los mods (bepinex = BepInEx/ + winhttp.dll; mods = carpeta Mods/) y
   *  los ejecutables que debe tener la carpeta del juego del amigo (para encontrarla y no escribir en otra). */
  share?: { layout: 'bepinex' | 'mods' | 'melon'; exes: string[] };
  /** Cómo pone «Poner en el juego» los archivos, con las mismas reglas que el .exe para compartir (aunque no se comparta). */
  layout?: 'bepinex' | 'mods' | 'melon';
};

export const MINECRAFT: GameInfo = { id: 'minecraft', name: 'Minecraft', tool: 'Modrinth · CurseForge', wiki: ['es', 'Minecraft'] };
/** Minecraft Bedrock: add-ons (.mcpack/.mcaddon) de CurseForge; se instalan abriendo el archivo (el juego los importa). */
export const BEDROCK: GameInfo = { id: 'bedrock', name: 'Minecraft Bedrock', cfId: 78022, tool: 'Add-ons (.mcpack / .mcaddon)',
  wiki: ['en', 'Minecraft: Bedrock Edition'], install: { base: 'open' }, note: true,
  links: [{ label: 'MCPEDL', url: 'https://mcpedl.com/' }],
  cfClasses: [{ kind: 'addons', classId: 4984 }, { kind: 'maps', classId: 6913 }, { kind: 'skins', classId: 6925 },
    { kind: 'texturepacks', classId: 6929 }, { kind: 'scripts', classId: 6940 }] };

/** Los juegos que Yahir pidió primero (salen siempre en Explorar y en «Nuevo proyecto»). */
export const FEATURED = ['ark', '7dtd', 'rust', 'terraria', 'tcg', 'hogwarts', 'repo'];

export const MOD_GAMES: GameInfo[] = [
  { id: 'ark', name: 'ARK: Survival Ascended', appid: 2399830, cfId: 83374, nexus: 'asksurvivalevolved', tool: 'CurseForge', note: true,
    cfClasses: [{ kind: 'mods', classId: 6072 }] },
  { id: '7dtd', name: '7 Days to Die', appid: 251570, nexus: '7daystodie', tool: 'Mods (carpeta Mods)',
    install: { base: 'game', dir: 'Mods', unzip: true, perMod: true }, layout: 'mods' },
  { id: 'rust', name: 'Rust', appid: 252490, nexus: 'rust', tool: 'Oxide / uMod · Carbon (servidor)', anticheat: true, note: true,
    links: [{ label: 'uMod', url: 'https://umod.org/plugins' }, { label: 'Carbon', url: 'https://carbonmod.gg/plugins' }] },
  { id: 'terraria', name: 'Terraria', appid: 105600, cfId: 431, nexus: 'terraria', workshop: 1281930, tool: 'tModLoader', note: true,
    install: { base: 'documents', dir: 'My Games/Terraria/tModLoader/Mods', unzip: false },
    loader: { name: 'tModLoader', check: '', url: 'https://store.steampowered.com/app/1281930/tModLoader/' },
    cfClasses: [{ kind: 'mods', classId: 4744 }, { kind: 'maps', classId: 3 }] },
  { id: 'tcg', name: 'TCG Card Shop Simulator', appid: 3070070, nexus: 'tcgcardshopsimulator', thunderstore: 'tcg-card-shop-simulator', tool: 'BepInEx',
    install: { base: 'game', dir: 'BepInEx/plugins', unzip: true, perMod: true },
    loader: { name: 'BepInEx', check: 'BepInEx/core', url: 'https://thunderstore.io/c/tcg-card-shop-simulator/p/BepInEx/BepInExPack/' },
    share: { layout: 'bepinex', exes: ['Card Shop Simulator.exe'] } },
  { id: 'repo', name: 'R.E.P.O.', appid: 3241660, thunderstore: 'repo', tool: 'BepInEx',
    install: { base: 'game', dir: 'BepInEx/plugins', unzip: true, perMod: true },
    loader: { name: 'BepInEx', check: 'BepInEx/core', url: 'https://thunderstore.io/c/repo/p/BepInEx/BepInExPack/' },
    share: { layout: 'bepinex', exes: ['REPO.exe'] } },
  // Schedule I usa MelonLoader (no BepInEx). La versión normal es IL2CPP; la rama «alternate» de Steam es Mono.
  { id: 'schedule1', name: 'Schedule I', appid: 3164500, nexus: 'schedule1', thunderstore: 'schedule-i', tool: 'MelonLoader',
    install: { base: 'game', dir: 'Mods', unzip: true }, layout: 'melon', share: { layout: 'melon', exes: ['Schedule I.exe'] },
    loader: { name: 'MelonLoader', check: 'MelonLoader/net6/MelonLoader.dll', url: 'https://thunderstore.io/c/schedule-i/p/LavaGang/MelonLoader/' } },
  { id: 'hogwarts', name: 'Hogwarts Legacy', appid: 990080, cfId: 87986, nexus: 'hogwartslegacy', tool: 'Mods .pak',
    install: { base: 'game', dir: 'Phoenix/Content/Paks/~mods', unzip: true }, cfClasses: [{ kind: 'mods', classId: 7466 }] },
  { id: 'stardew', nexus: 'stardewvalley', name: 'Stardew Valley', appid: 413150, cfId: 669, tool: 'SMAPI' },
  { id: 'skyrim', nexus: 'skyrimspecialedition', name: 'Skyrim', appid: 489830, tool: 'Nexus Mods' },
  { id: 'fallout4', nexus: 'fallout4', name: 'Fallout 4', appid: 377160, tool: 'Nexus Mods' },
  { id: 'factorio', name: 'Factorio', appid: 427520, tool: 'Factorio Mod Portal', links: [{ label: 'Factorio Mod Portal', url: 'https://mods.factorio.com/' }] },
  { id: 'rimworld', nexus: 'rimworld', name: 'RimWorld', appid: 294100, tool: 'Steam Workshop' },
  { id: 'sims4', nexus: 'thesims4', name: 'The Sims 4', appid: 1222670, cfId: 78062, tool: 'CurseForge' },
  { id: 'satisfactory', nexus: 'satisfactory', name: 'Satisfactory', appid: 526870, tool: 'Satisfactory Mod Manager' },
  { id: 'zomboid', nexus: 'projectzomboid', name: 'Project Zomboid', appid: 108600, tool: 'Steam Workshop' },
  { id: 'cities', nexus: 'citiesskylines', name: 'Cities: Skylines', appid: 255710, tool: 'Steam Workshop' },
  { id: 'palworld', nexus: 'palworld', name: 'Palworld', appid: 1623730, cfId: 85196, tool: 'Mods y servidores' },
  { id: 'helldivers2', nexus: 'helldivers2', name: 'Helldivers 2', appid: 553850, cfId: 85440, tool: 'Mods' },
  { id: 'starbound', nexus: 'starbound', name: 'Starbound', appid: 211820, tool: 'Steam Workshop' },
  { id: 'dst', name: 'Don’t Starve Together', appid: 322330, tool: 'Steam Workshop' },
  { id: 'spaceeng', name: 'Space Engineers', appid: 244850, tool: 'Steam Workshop' },
  { id: 'valheim', nexus: 'valheim', name: 'Valheim', appid: 892970, thunderstore: 'valheim', tool: 'BepInEx',
    install: { base: 'game', dir: 'BepInEx/plugins', unzip: true, perMod: true },
    loader: { name: 'BepInEx', check: 'BepInEx/core', url: 'https://thunderstore.io/c/valheim/p/denikson/BepInExPack_Valheim/' } },
  { id: 'gmod', name: 'Garry’s Mod', appid: 4000, tool: 'Steam Workshop' },
  { id: 'hytale', name: 'Hytale', cfId: 70216, tool: 'Mods', wiki: ['en', 'Hytale'] },
];
export const ALL_GAMES = [MINECRAFT, BEDROCK, ...MOD_GAMES];
export const gameById = (id: string, extra: GameInfo[] = []) => ALL_GAMES.find(g => g.id === id) ?? extra.find(g => g.id === id);

/**
 * Fuentes de mods de un juego, en orden. CurseForge solo si la llave permite ese juego (cfAllowed = ids de /v1/games);
 * si no se pudo saber (cfAllowed null) se ofrece solo cuando el juego no tiene otra fuente, para que salga el aviso de la llave.
 * Así nunca aparece «CurseForge no ofrece este juego»: la opción que no sirve no se muestra.
 */
export function pickSources(g: GameInfo, cfAllowed: ReadonlySet<number> | null, steamKey = false): ModSource[] {
  if (g.id === MINECRAFT.id) return ['modrinth', 'curseforge'];
  const out: ModSource[] = [];
  const others = !!g.nexus || !!g.thunderstore;
  if (g.cfId != null && (cfAllowed ? cfAllowed.has(g.cfId) : !others)) out.push('curseforge');
  if (g.nexus) out.push('nexus');
  if (g.thunderstore) out.push('thunderstore');
  if (g.workshop && steamKey) out.push('workshop');   // solo con la llave de Steam Web API (opcional)
  return out;
}

/** Nombre sin mayúsculas, acentos ni signos (para comparar lo que dan Steam, Epic, CurseForge y Nexus). */
export const normName = (x: string) => x.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
/** Juego del catálogo con ese nombre o ese AppID de Steam. */
export function matchGame(name: string, appid?: number, list: GameInfo[] = ALL_GAMES): GameInfo | undefined {
  if (appid) { const g = list.find(x => x.appid === appid); if (g) return g; }
  const n = normName(name); if (!n) return undefined;
  return list.find(g => normName(g.name) === n);
}

/** Página de un mod en cada fuente. */
export function modPageUrl(source: ModSource, g: GameInfo, projectId: string): string {
  if (source === 'nexus') return `https://www.nexusmods.com/${g.nexus}/mods/${projectId}`;
  if (source === 'thunderstore') { const [ns, name] = projectId.split('/'); return `https://thunderstore.io/c/${g.thunderstore}/p/${ns}/${name}/`; }
  if (source === 'modrinth') return `https://modrinth.com/project/${projectId}`;
  if (source === 'workshop') return `https://steamcommunity.com/sharedfiles/filedetails/?id=${projectId}`;
  return `https://www.curseforge.com/projects/${projectId}`;
}
export const SOURCE_NAME: Record<ModSource, string> = { modrinth: 'Modrinth', curseforge: 'CurseForge', nexus: 'Nexus Mods', thunderstore: 'Thunderstore', workshop: 'Steam Workshop' };

/** Imagen pública de la ficha de Steam (cabecera). Se descarga al momento y se guarda en caché; nunca va en el instalador. */
export const steamHeaderUrl = (appid: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`;
/** API de Wikipedia que da la imagen principal de un artículo (miniatura de 640 px). */
export const wikiImageApi = ([lang, title]: [string, string]) =>
  `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=thumbnail&pithumbsize=640&redirects=1&titles=${encodeURIComponent(title)}`;

/** Texto plano de una descripción con HTML (Nexus manda «<br />», «&amp;»…): sin etiquetas y con los signos de verdad. */
export function cleanText(html: string): string {
  const ent: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
  return String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*|#39);/gi, (m, e: string) => {
      if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16) || 32);
      if (/^#\d+$/.test(e)) return String.fromCodePoint(Number(e.slice(1)) || 32);
      return ent[e.toLowerCase()] ?? m;
    }).replace(/\s+/g, ' ').trim();
}

/** Plataforma de un archivo según su nombre (ARK en CurseForge sube uno por plataforma: -windows-, -ps5-, -xboxxs-, -windowsserver-). */
export type FilePlatform = 'pc' | 'server' | 'ps5' | 'xbox';
export function filePlatform(fileName: string): FilePlatform | null {
  const n = fileName.toLowerCase();
  if (/(windows|linux)[-_ ]?server|dedicated|(^|[-_ .])server([-_ .]|$)/.test(n)) return 'server';
  if (/(^|[-_ .])ps[45]([-_ .]|$)|playstation/.test(n)) return 'ps5';
  if (/xbox/.test(n)) return 'xbox';
  if (/(^|[-_ .])(windows|win64|win|pc|steam)([-_ .]|$)/.test(n)) return 'pc';
  return null;
}

/** Archivos que solo sirven en Minecraft Bedrock. */
export const BEDROCK_FILE = /\.(mcpack|mcaddon|mcworld|mctemplate)$/i;
/** ¿Este archivo puede ir en un proyecto de este juego? (un .mcaddon solo en Bedrock; en Bedrock solo add-ons o .zip). */
export function fileFitsGame(gameId: string, fileName: string): boolean {
  if (gameId === 'bedrock') return BEDROCK_FILE.test(fileName) || /\.zip$/i.test(fileName);
  return !BEDROCK_FILE.test(fileName);
}

/** Tras bajar una parte de un add-on de Bedrock: la que falta según lo que YA tiene el proyecto de ese mod (null = ya están las dos). */
export function missingBedrockPart(got: 'rp' | 'bp', have: ('rp' | 'bp' | null)[]): 'rp' | 'bp' | null {
  const other = got === 'rp' ? 'bp' : 'rp'; return have.includes(other) ? null : other;
}

/** Parte de un add-on de Bedrock: «RP» (texturas) o «BP» (comportamiento). Muchos add-ons vienen en dos .mcpack. */
export function bedrockPart(fileName: string): 'rp' | 'bp' | null {
  const n = fileName.replace(/\.(mcpack|mcaddon|zip)$/i, '');
  if (/(^|[\s_\-.(\[])(rp|resources?([\s_-]?packs?)?)([\s_\-.)\]]|$)/i.test(n)) return 'rp';
  if (/(^|[\s_\-.(\[])(bp|behaviou?rs?([\s_-]?packs?)?)([\s_\-.)\]]|$)/i.test(n)) return 'bp';
  return null;
}
