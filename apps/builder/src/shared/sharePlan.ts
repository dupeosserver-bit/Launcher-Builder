// «Crear .exe para compartir»: a qué ruta (relativa a la carpeta del juego) va cada archivo de cada mod.
// Lógica pura: la usa el main al armar el .exe y las pruebas. Las mismas reglas de «permitido» las revisa otra vez el
// instalador (apps/share-stub/ShareInstaller.cs), así un paquete armado a mano tampoco puede escribir fuera.
export type ShareLayout = 'bepinex' | 'mods' | 'melon';

/** Archivos que BepInEx necesita en la raíz del juego (el «doorstop» que lo carga). Nada más va en la raíz. */
export const BEP_ROOT_FILES = ['winhttp.dll', 'doorstop_config.ini', '.doorstop_version'];
/** MelonLoader (Schedule I…): el «proxy» que lo carga va en la raíz; lo demás solo en estas carpetas. */
export const MELON_ROOT_FILES = ['winhttp.dll', 'version.dll'];
const MELON_DIRS: Record<string, string> = { melonloader: 'MelonLoader', mods: 'Mods', plugins: 'Plugins', userlibs: 'UserLibs', userdata: 'UserData' };
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Ruta relativa limpia con «/» (sin «..», absolutas, unidades, caracteres prohibidos ni nombres reservados). null = no vale. */
export function cleanRel(name: string): string | null {
  const parts = String(name).replace(/\\/g, '/').split('/').filter(p => p !== '' && p !== '.');
  if (!parts.length || String(name).startsWith('/') || String(name).startsWith('\\')) return null;
  for (const p of parts) {
    if (p === '..' || /[<>:"|?*\u0000-\u001f]/.test(p) || /[. ]$/.test(p) || RESERVED.test(p.split('.')[0])) return null;
  }
  const rel = parts.join('/'); return rel.length > 240 ? null : rel;
}

/** ¿Puede ir esta ruta en el juego con este tipo de instalación? (igual que Installer.Allowed del .exe). */
export function allowedSharePath(layout: ShareLayout, rel: string): boolean {
  const parts = rel.split('/');
  if (layout === 'bepinex') {
    if (parts.length === 1) return BEP_ROOT_FILES.includes(parts[0].toLowerCase());
    return parts[0].toLowerCase() === 'bepinex';
  }
  if (layout === 'melon') {
    if (parts.length === 1) return MELON_ROOT_FILES.includes(parts[0].toLowerCase());
    return parts[0].toLowerCase() in MELON_DIRS;
  }
  return parts.length >= 2 && parts[0].toLowerCase() === 'mods';
}

/** Carpeta de un paquete («Dueño/Nombre» de Thunderstore o nombre de archivo) → «Dueño-Nombre», seguro para Windows. */
export const pkgFolder = (id: string) => (String(id).replace(/[\\/]+/g, '-').replace(/\.(zip|dll)$/i, '').replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[.]+/, '').slice(0, 80)) || 'mod';
/** El cargador (BepInExPack) se pone en la raíz del juego, no dentro de plugins. */
export const isLoaderPack = (projectId: string) => /(^|\/)BepInExPack([_-][A-Za-z0-9]+)?$/i.test(String(projectId));
/** MelonLoader de Thunderstore («LavaGang/MelonLoader»): va en la raíz del juego. */
export const isMelonPack = (projectId: string) => /^LavaGang\/MelonLoader$/i.test(String(projectId));

/** Archivos de un paquete de Thunderstore que no son del mod (se quedan fuera para no ensuciar la carpeta). */
const TS_META = /^(manifest\.json|icon\.png|readme\.md|changelog\.md|license(\.txt|\.md)?)$/i;

/**
 * Destino de un archivo de un zip de Thunderstore con BepInEx (como r2modman):
 * - el cargador (BepInExPack): lo de dentro de «BepInExPack/» va a la raíz del juego;
 * - «plugins/» o «BepInEx/plugins/» → BepInEx/plugins/<paquete>/…; «patchers/» → BepInEx/patchers/<paquete>/…;
 * - «config/» → BepInEx/config/… (las configs no llevan carpeta del paquete); «core/» → BepInEx/core/<paquete>/…;
 * - lo demás (.dll sueltos) → BepInEx/plugins/<paquete>/….
 * null = se ignora (metadatos o ruta mala).
 */
export function bepinexTarget(entry: string, pkg: string, loader: boolean, prefix?: string | null): string | null {
  let rel = cleanRel(entry); if (!rel) return null;
  if (loader) {
    if (prefix) { if (!rel.toLowerCase().startsWith(prefix.toLowerCase())) return null; rel = rel.slice(prefix.length); }
    else { const m = /^[^/]*BepInExPack[^/]*\/(.+)$/i.exec(rel); if (m) rel = m[1]; }
    return rel && allowedSharePath('bepinex', rel) ? rel : null;
  }
  if (!rel.includes('/') && TS_META.test(rel)) return null;
  const inner = rel.replace(/^BepInEx\//i, '');
  const [top, ...rest] = inner.split('/');
  const sub = rest.join('/'); const t = top.toLowerCase();
  if (rest.length && t === 'plugins') return `BepInEx/plugins/${pkg}/${sub}`;
  if (rest.length && t === 'patchers') return `BepInEx/patchers/${pkg}/${sub}`;
  if (rest.length && t === 'core') return `BepInEx/core/${pkg}/${sub}`;
  if (rest.length && t === 'config') return `BepInEx/config/${sub}`;
  return `BepInEx/plugins/${pkg}/${inner}`;
}

/**
 * ¿Este zip es BepInEx en sí (el cargador)? Lo es si trae winhttp.dll (el «doorstop») junto a BepInEx/core/.
 * Así se reconoce también el BepInEx que se baja de Nexus («BepInEx Pack for …»), no solo el de Thunderstore.
 * Devuelve la carpeta que hay que quitar delante ('' = ya está en la raíz) o null si no es el cargador.
 */
export function loaderPrefix(entries: string[]): string | null {
  const files = entries.map(e => cleanRel(e)).filter((x): x is string => !!x);
  for (const f of files) {
    const m = /^(.*\/)?winhttp\.dll$/i.exec(f); if (!m) continue;
    const pre = m[1] ?? '';
    if (files.some(x => x.toLowerCase().startsWith(`${pre}bepinex/core/`.toLowerCase()))) return pre;
  }
  return null;
}

/**
 * ¿Este zip es MelonLoader en sí? Lo es si trae MelonLoader/<net…>/MelonLoader.dll con el proxy (winhttp.dll o version.dll)
 * en la misma carpeta de arriba. Devuelve la carpeta que hay que quitar delante ('' = raíz) o null.
 * (El «MelonLoader» de Nexus es solo MelonLoader.Installer.exe: no es el cargador y no se pone.)
 */
export function melonPrefix(entries: string[]): string | null {
  const files = entries.map(e => cleanRel(e)).filter((x): x is string => !!x);
  for (const f of files) {
    const m = /^(.*\/)?(winhttp|version)\.dll$/i.exec(f); if (!m) continue;
    const pre = m[1] ?? '';
    if (files.some(x => x.toLowerCase().startsWith(pre.toLowerCase()) && /^melonloader\/[^/]+\/melonloader\.dll$/i.test(x.slice(pre.length)))) return pre;
  }
  return null;
}

/**
 * MelonLoader: dónde va cada archivo de un zip de mod (como r2modman). Si la ruta tiene una carpeta Mods/, Plugins/,
 * UserLibs/ o UserData/ (aunque venga dentro de otra, «MiMod/Mods/x.dll»), va a esa carpeta del juego. Un .dll suelto
 * va a Mods/, y lo que está junto a él (su .json) también. Lo demás (léeme, licencia) no se pone.
 */
export function melonPlan(entries: string[]): { entry: string; rel: string }[] {
  const files = entries.map(e => ({ entry: e, rel: cleanRel(e) })).filter((x): x is { entry: string; rel: string } => !!x.rel);
  const out: { entry: string; rel: string }[] = []; const loose: { entry: string; rel: string }[] = [];
  const dllDirs = new Set<string>();
  for (const f of files) {
    const parts = f.rel.split('/');
    const i = parts.slice(0, -1).findIndex(p => p.toLowerCase() in MELON_DIRS && p.toLowerCase() !== 'melonloader');
    if (i >= 0) { out.push({ entry: f.entry, rel: `${MELON_DIRS[parts[i].toLowerCase()]}/${parts.slice(i + 1).join('/')}` }); continue; }
    if (/\.dll$/i.test(f.rel)) dllDirs.add(parts.slice(0, -1).join('/'));
    loose.push(f);
  }
  for (const f of loose) {
    const parts = f.rel.split('/'); const dir = parts.slice(0, -1).join('/');
    if (!dllDirs.has(dir) || (!dir && TS_META.test(parts[0]))) continue;
    if (/\.(dll|json|cfg|txt|png|jpg|ya?ml|ini|xml|bundle|assets?)$/i.test(f.rel) && !/^(readme|license|changelog)/i.test(parts[parts.length - 1])) out.push({ entry: f.entry, rel: `Mods/${parts[parts.length - 1]}` });
  }
  return out;
}

/** ¿Para qué versión del juego es este .dll de MelonLoader? il2cpp = la normal de Schedule I; mono = la rama «alternate». */
export function dllBranch(text: string): 'il2cpp' | 'mono' | null {
  if (/Il2Cpp/.test(text)) return 'il2cpp';
  return /MelonLoader/.test(text) ? 'mono' : null;
}

/**
 * 7 Days to Die: dónde va cada archivo de un zip. Cada carpeta que tiene un ModInfo.xml es un mod y va a Mods/<esa carpeta>/,
 * aunque el zip la traiga anidada («Mod/Mod/ModInfo.xml» o «Mods/Mod/…»). Si el ModInfo.xml está en la raíz del zip, va a
 * Mods/<paquete>/. Lo que no cuelga de ningún ModInfo.xml (léeme, fotos) no se pone. Sin ningún ModInfo.xml: como antes.
 */
export function modsPlan(entries: string[], pkg: string): { entry: string; rel: string }[] {
  const files = entries.map(e => ({ entry: e, rel: cleanRel(e) })).filter((x): x is { entry: string; rel: string } => !!x.rel);
  const roots = files.filter(f => /(^|\/)modinfo\.xml$/i.test(f.rel)).map(f => f.rel.replace(/(^|\/)[^/]+$/, '')).sort((a, b) => a.length - b.length);
  const top = roots.filter((r, i) => !roots.slice(0, i).some(o => o === '' || r.startsWith(`${o}/`)));   // un mod dentro de otro no cuenta aparte
  if (!top.length) {
    const tops = new Set(files.map(f => f.rel.replace(/^Mods\//i, '').split('/')[0]));
    const one = tops.size === 1 && files.every(f => f.rel.replace(/^Mods\//i, '').includes('/'));
    return files.map(f => ({ entry: f.entry, rel: modsTarget(f.rel, pkg, one) })).filter((x): x is { entry: string; rel: string } => !!x.rel);
  }
  const out: { entry: string; rel: string }[] = [];
  for (const f of files) {
    const r = top.find(o => o === '' || f.rel.toLowerCase().startsWith(`${o.toLowerCase()}/`)); if (r === undefined) continue;
    const name = r === '' ? pkg : (cleanRel(r.split('/').pop() ?? '') ?? pkg);
    out.push({ entry: f.entry, rel: `Mods/${name}/${r === '' ? f.rel : f.rel.slice(r.length + 1)}` });
  }
  return out;
}

/**
 * ModInfo.xml del formato viejo (V1: todo dentro de <ModInfo>) → formato V2, que el juego pide desde la Alpha 21
 * («ModInfo.xml in legacy format. V2 required to load mod»). null = ya era V2 (o no se entiende y se deja igual).
 */
export function modInfoV2(xml: string): string | null {
  const m = /<ModInfo>([\s\S]*?)<\/ModInfo>/i.exec(xml); if (!m) return null;
  let inner = m[1];
  const name = /<Name\s+value="([^"]*)"/i.exec(inner)?.[1];
  if (!name) return null;
  if (!/<DisplayName\s/i.test(inner)) inner = inner.replace(/(<Name\s+value="[^"]*"\s*\/>)/i, `$1\n\t<DisplayName value="${name}" />`);
  const body = inner.split(/\r?\n/).map(l => l.replace(/^\t\t/, '\t')).join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
  return `<?xml version="1.0" encoding="UTF-8" ?>\n<xml>\n${body}\n</xml>\n`;
}

/** 7 Days to Die y parecidos: cada mod en su carpeta dentro de Mods/ (si el zip ya trae una sola carpeta, se usa esa). */
export function modsTarget(entry: string, pkg: string, oneFolder: boolean): string | null {
  const rel = cleanRel(entry); if (!rel) return null;
  const inner = rel.replace(/^Mods\//i, '');
  return oneFolder ? `Mods/${inner}` : `Mods/${pkg}/${inner}`;
}

/** Destino de un archivo suelto (no zip) del proyecto: un .dll va a plugins/<paquete>/, en Mods/ va a Mods/<paquete>/. */
export function looseTarget(layout: ShareLayout, fileName: string, pkg: string): string | null {
  const n = cleanRel(fileName); if (!n || n.includes('/')) return null;
  if (layout === 'melon') return /\.dll$/i.test(n) ? `Mods/${n}` : null;
  return layout === 'bepinex' ? `BepInEx/plugins/${pkg}/${n}` : `Mods/${pkg}/${n}`;
}

/** «Dueño-Nombre-1.2.3» (dependencia de Thunderstore) → { id: 'Dueño/Nombre', version }. */
export function parseTsDep(dep: string): { id: string; version: string } | null {
  const m = /^([A-Za-z0-9_]+)-([A-Za-z0-9_]+)-(\d+\.\d+\.\d+)$/.exec(String(dep).trim());
  return m ? { id: `${m[1]}/${m[2]}`, version: m[3] } : null;
}

/** Id del paquete para compartir (va en la carpeta .lb-share del amigo): minúsculas, letras, números y guiones. */
export const shareId = (proj: string) => (String(proj).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+/, '').slice(0, 60)) || 'mods';

/** Configs que se copian de la carpeta del juego (BepInEx/config): solo texto de configuración, nada ejecutable. */
export const CONFIG_EXT = /\.(cfg|json|txt|ya?ml|ini|xml|toml)$/i;

/**
 * Plan de un zip de mod: a qué ruta (relativa a la carpeta del juego) va cada entrada. Lo usan «Poner en el juego» y el
 * .exe para compartir, así los dos ponen todo igual. loader = es BepInEx en sí (va a la raíz del juego).
 */
export function zipPlan<E extends { entryName: string }>(layout: ShareLayout, entries: E[], projectId: string): { e: E; rel: string; loader: boolean }[] {
  const pkg = pkgFolder(projectId); const names = entries.map(e => e.entryName);
  if (layout === 'bepinex') {
    const pre = loaderPrefix(names); const loader = isLoaderPack(projectId) || pre !== null;
    return entries.map(e => ({ e, rel: bepinexTarget(e.entryName, pkg, loader, pre), loader })).filter((x): x is { e: E; rel: string; loader: boolean } => !!x.rel);
  }
  const byName = new Map(entries.map(e => [e.entryName, e]));
  if (layout === 'melon') {
    const pre = melonPrefix(names);
    if (pre !== null || isMelonPack(projectId)) {
      return entries.map(e => { let r = cleanRel(e.entryName); if (r && pre) r = r.toLowerCase().startsWith(pre.toLowerCase()) ? r.slice(pre.length) : null;
        return { e, rel: r && allowedSharePath('melon', r) ? r : '', loader: true }; }).filter(x => !!x.rel);
    }
    return melonPlan(names).map(p => ({ e: byName.get(p.entry) as E, rel: p.rel, loader: false }));
  }
  return modsPlan(names, pkg).map(p => ({ e: byName.get(p.entry) as E, rel: p.rel, loader: false }));
}
