// Detalle de un mod de otros juegos (Nexus Mods, CurseForge, Thunderstore): descripción completa limpia (sin HTML crudo
// ni <br />), autor, números, fechas, tamaño, categorías, requisitos y galería. Puro: lo prueba vitest y lo usa el main.

/** Trozo de texto; con href es un enlace (solo https). */
export type Span = { text: string; href?: string };
export type Block = { t: 'h' | 'p' | 'li' | 'quote'; parts: Span[] };
export type ModDetail = {
  blocks: Block[]; author: { name: string; url?: string } | null;
  downloads: number | null; likes: number | null; likeKind: 'endorsements' | 'likes' | 'rating';
  version: string | null; created: string | null; updated: string | null; sizeKb: number | null;
  categories: string[]; requires: { name: string; url?: string }[]; gallery: string[]; pageUrl: string;
};
export type FileKind = 'main' | 'optional' | 'old' | 'misc' | 'update' | null;

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»' };
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
  if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16) || 32);
  if (/^#\d+$/.test(e)) return String.fromCodePoint(Number(e.slice(1)) || 32);
  return ENT[e.toLowerCase()] ?? m;
});
const httpsUrl = (u: string | undefined | null) => { const s = decode(String(u ?? '').trim()); return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : undefined; };

// Marcas internas para bloques y enlaces mientras se limpia: \u0001 = corte de bloque, \u0002…\u0003 = enlace.
const BR = '\u0001'; const L0 = '\u0002'; const L1 = '\u0003'; const LS = '\u0004';
const link = (href: string | undefined, text: string) => href ? `${L0}${href}${LS}${text}${L1}` : text;

/** HTML, BBCode (Nexus) o Markdown (Thunderstore) → bloques de texto y la lista de imágenes (para la galería). */
export function richText(src: string, format: 'html' | 'bbcode' | 'markdown'): { blocks: Block[]; images: string[] } {
  const images: string[] = []; const img = (u?: string) => { const h = httpsUrl(u); if (h && !images.includes(h)) images.push(h); return ''; };
  let s = String(src ?? '').replace(/\r\n?/g, '\n');
  if (format === 'markdown') {
    s = s.replace(/```[\s\S]*?```/g, m => m.replace(/```\w*/g, ''))
      .replace(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g, (_m, u) => img(u))
      .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_m, t, u) => link(httpsUrl(u), t))
      .replace(/^#{1,6}\s+(.+)$/gm, (_m, t) => `${BR}#${t}${BR}`)
      .replace(/^\s*[-*+]\s+(.+)$/gm, (_m, t) => `${BR}•${t}${BR}`)
      .replace(/^\s*\d+\.\s+(.+)$/gm, (_m, t) => `${BR}•${t}${BR}`)
      .replace(/^>\s?(.+)$/gm, (_m, t) => `${BR}>${t}${BR}`)
      .replace(/(\*\*|__|`|~~)/g, '').replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|$)/g, '$1$2')
      .replace(/^\s*([-*_]\s*){3,}$/gm, BR).replace(/\n{2,}/g, BR).replace(/<br\s*\/?>/gi, BR).replace(/<[^>]+>/g, '');
  } else {
    if (format === 'bbcode') s = s.replace(/\[img[^\]]*\]([^[]+)\[\/img\]/gi, (_m, u) => img(u))
      .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_m, u, t) => link(httpsUrl(u.replace(/^["']|["']$/g, '')), t))
      .replace(/\[url\]([^[]+)\[\/url\]/gi, (_m, u) => link(httpsUrl(u), u))
      .replace(/\[(size=[56]|heading)\]([\s\S]*?)\[\/(size|heading)\]/gi, (_m, _a, t) => `${BR}#${t}${BR}`)
      .replace(/\[\*\]/g, `${BR}•`).replace(/\[\/?(list|ul|ol)[^\]]*\]/gi, BR)
      .replace(/\[quote[^\]]*\]([\s\S]*?)\[\/quote\]/gi, (_m, t) => `${BR}>${t.replace(/\n/g, ' ')}${BR}`)
      .replace(/\[(line|hr)\]/gi, BR).replace(/\[\/?(center|right|left|spoiler|youtube)[^\]]*\]/gi, BR)
      .replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, '').replace(/\n{2,}/g, BR).replace(/\n/g, BR);
    s = s.replace(/<img[^>]*\ssrc=["']([^"']+)["'][^>]*>/gi, (_m, u) => img(u))
      .replace(/<a[^>]*\shref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, u, t) => link(httpsUrl(u), t.replace(/<[^>]+>/g, '')))
      .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_m, t) => `${BR}#${t}${BR}`)
      .replace(/<li[^>]*>/gi, `${BR}•`).replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, t) => `${BR}>${t}${BR}`)
      .replace(/<br\s*\/?>|<\/?(p|div|ul|ol|table|tr|hr)[^>]*>|<\/li>/gi, BR).replace(/<[^>]+>/g, '');
    if (format === 'html') s = s.replace(/\n/g, ' ');
  }
  const blocks: Block[] = [];
  for (const raw of decode(s).split(BR)) {
    const line = raw.replace(/[ \t ]+/g, ' ').trim(); if (!line || line === '•' || line === '>' || line === '#') continue;
    const t: Block['t'] = line.startsWith('#') ? 'h' : line.startsWith('•') ? 'li' : line.startsWith('>') ? 'quote' : 'p';
    const body = t === 'p' ? line : line.slice(1).trim(); if (!body) continue;
    const parts: Span[] = [];
    for (const piece of body.split(new RegExp(`(${L0}[^${L1}]*${L1})`))) {
      if (!piece) continue;
      const m = new RegExp(`^${L0}([^${LS}]*)${LS}([^${L1}]*)${L1}$`).exec(piece);
      if (m) { const text = m[2].trim() || m[1]; parts.push({ text, href: m[1] }); }
      else parts.push({ text: piece.replace(/[\u0002-\u0004]/g, '') });
    }
    if (parts.some(p => p.text.trim())) blocks.push({ t, parts });
  }
  return { blocks: blocks.slice(0, 400), images: images.slice(0, 24) };
}

/** Cargador de un archivo (BepInEx, MelonLoader…) por su nombre o sus dependencias. null si no se sabe. */
export function fileLoader(name: string, deps: string[] = []): string | null {
  const all = [name, ...deps].join(' ');
  if (/bepinex/i.test(all)) return 'BepInEx';
  if (/melon\s*loader|melonloader/i.test(all)) return 'MelonLoader';
  if (/\bumm\b|unity\s*mod\s*manager/i.test(all)) return 'UMM';
  return null;
}
/** Categoría de archivo de Nexus → tipo. */
export function nexusFileKind(cat: string): FileKind {
  switch (cat.toUpperCase()) {
    case 'MAIN': return 'main'; case 'OPTIONAL': return 'optional'; case 'OLD_VERSION': return 'old';
    case 'UPDATE': return 'update'; case 'MISCELLANEOUS': return 'misc'; default: return null;
  }
}
/** Tipo de versión de CurseForge (1 = estable, 2 = beta, 3 = alfa): el más nuevo es el principal, el resto «viejo». */
export const cfFileKind = (i: number) => i === 0 ? 'main' as const : 'old' as const;

const num = (v: unknown) => Number.isFinite(Number(v)) && v != null && v !== '' ? Number(v) : null;
const iso = (v: unknown, secs = false) => { if (v == null || v === '') return null; const d = new Date(secs ? Number(v) * 1000 : String(v)); return isNaN(+d) ? null : d.toISOString(); };

/** Nexus v1 mods/{id}.json (+ files.json para el tamaño del principal). loader: el del juego, si lo pide (BepInEx…). */
export function fromNexus(j: any, files: { sizeKb: number; primary?: boolean; category?: string }[], game: string, loader?: { name: string; url?: string } | null): ModDetail {
  const rt = richText(String(j?.description ?? j?.summary ?? ''), 'bbcode');
  const main = files.find(f => f.primary) ?? files.find(f => f.category === 'MAIN') ?? files[0];
  const pic = httpsUrl(j?.picture_url);
  return { blocks: rt.blocks, author: j?.author || j?.uploaded_by ? { name: String(j.author || j.uploaded_by), url: httpsUrl(j.uploaded_users_profile_url) } : null,
    downloads: num(j?.mod_downloads), likes: num(j?.endorsement_count), likeKind: 'endorsements', version: j?.version ? String(j.version) : null,
    created: iso(j?.created_timestamp, true), updated: iso(j?.updated_timestamp, true), sizeKb: main ? main.sizeKb : null,
    categories: j?.category_name ? [String(j.category_name)] : [], requires: loader ? [loader] : [],
    gallery: [...(pic ? [pic] : []), ...rt.images.filter(i => i !== pic)].slice(0, 24), pageUrl: `https://www.nexusmods.com/${game}/mods/${Number(j?.mod_id)}` };
}

/** CurseForge: el mod (mods/{id}), su descripción HTML y los nombres de los mods que pide (relationType 3 = obligatorio). */
export function fromCurseforge(mod: any, html: string, deps: { id: number; name: string; url?: string }[] = []): ModDetail {
  const rt = richText(html, 'html'); const f = mod?.latestFiles?.slice?.().sort((a: any, b: any) => String(b.fileDate).localeCompare(String(a.fileDate)))[0];
  const shots = (mod?.screenshots ?? []).map((s: any) => httpsUrl(s?.url)).filter(Boolean) as string[];
  const a = mod?.authors?.[0];
  const req = (f?.dependencies ?? []).filter((d: any) => d.relationType === 3).map((d: any) => deps.find(x => x.id === d.modId) ?? { name: `#${d.modId}` });
  return { blocks: rt.blocks.length ? rt.blocks : richText(String(mod?.summary ?? ''), 'html').blocks, author: a ? { name: String(a.name), url: httpsUrl(a.url) } : null,
    downloads: num(mod?.downloadCount), likes: num(mod?.thumbsUpCount), likeKind: 'likes', version: f?.displayName ? String(f.displayName) : null,
    created: iso(mod?.dateCreated), updated: iso(mod?.dateReleased ?? mod?.dateModified), sizeKb: f?.fileLength ? Math.round(f.fileLength / 1024) : null,
    categories: (mod?.categories ?? []).map((c: any) => String(c.name)).filter(Boolean).slice(0, 8), requires: req,
    gallery: [...shots, ...rt.images.filter(i => !shots.includes(i))].slice(0, 24), pageUrl: httpsUrl(mod?.links?.websiteUrl) ?? `https://www.curseforge.com/projects/${Number(mod?.id)}` };
}

/** Thunderstore: el paquete de la API v1 y el README (Markdown) de su última versión. */
export function fromThunderstore(p: any, readme: string, community: string): ModDetail {
  const v = p?.versions?.[0] ?? {};
  const rt = richText(readme || String(v.description ?? ''), 'markdown');
  // «BepInEx-BepInExPack-5.4.2100» → «BepInExPack» con su página.
  const requires = (v.dependencies ?? []).map((d: string) => { const m = /^([^-]+)-(.+)-\d+\.\d+\.\d+$/.exec(String(d));
    return m ? { name: m[2].replace(/_/g, ' '), url: `https://thunderstore.io/c/${community}/p/${m[1]}/${m[2]}/` } : { name: String(d) }; });
  const downloads = (p?.versions ?? []).reduce((n: number, x: any) => n + (Number(x.downloads) || 0), 0);
  return { blocks: rt.blocks, author: p?.owner ? { name: String(p.owner), url: `https://thunderstore.io/c/${community}/p/${encodeURIComponent(p.owner)}/` } : null,
    downloads, likes: num(p?.rating_score), likeKind: 'likes', version: v.version_number ? String(v.version_number) : null,
    created: iso(p?.date_created), updated: iso(p?.date_updated), sizeKb: v.file_size ? Math.round(v.file_size / 1024) : null,
    categories: (p?.categories ?? []).map(String).slice(0, 8), requires, gallery: rt.images, pageUrl: httpsUrl(p?.package_url) ?? `https://thunderstore.io/c/${community}/` };
}
