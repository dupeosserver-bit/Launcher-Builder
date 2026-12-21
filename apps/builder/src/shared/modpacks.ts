// 0.2.35 · Modpacks de otros juegos: Thunderstore (paquetes que solo traen dependencias) y Nexus Mods (Colecciones).
// CurseForge no tiene modpacks para estos juegos (solo para Minecraft, que ya los tiene en su propio buscador).
// Puro (sin red): lo prueba vitest y lo usa el main.
import { richText, type Block } from './modDetail';
import { parseTsDep } from './sharePlan';

export type PackSource = 'thunderstore' | 'nexus';
export type PackItem = { name: string; version: string; optional: boolean; url?: string };
export type PackDetail = {
  source: PackSource; id: string; name: string; author: string; summary: string; blocks: Block[]; images: string[];
  likes: number | null; likeKind: 'endorsements' | 'likes'; rating: number | null; ratingCount: number; downloads: number;
  updated: string | null; version: string; sizeKb: number | null; items: PackItem[]; pageUrl: string;
};

type TsVer = { version_number: string; description?: string; icon?: string; dependencies?: string[]; downloads?: number; date_created?: string; file_size?: number };
type TsPkg = { name: string; owner: string; full_name?: string; package_url: string; date_updated: string; rating_score: number;
  is_deprecated: boolean; has_nsfw_content: boolean; categories?: string[]; versions: TsVer[] };

/** Un modpack de Thunderstore: está en la categoría «Modpacks» y trae al menos 2 dependencias (si no, es un mod mal etiquetado). */
export function isTsModpack(p: TsPkg): boolean {
  return !p.is_deprecated && !p.has_nsfw_content && !!p.versions?.length && (p.categories ?? []).some(c => /modpack/i.test(c))
    && (p.versions[0].dependencies ?? []).filter(d => !!parseTsDep(d)).length >= 2;
}

/** Thunderstore: el paquete + su README → detalle (las dependencias son la lista de mods del pack). */
export function tsPackDetail(p: TsPkg, readme: string): PackDetail {
  const v = p.versions[0]; const { blocks, images } = richText(readme || v.description || '', 'markdown');
  const items = (v.dependencies ?? []).map(d => parseTsDep(d)).filter(Boolean).map(d => ({ name: d!.id.split('/')[1].replace(/_/g, ' '),
    version: d!.version ?? '', optional: false, url: `https://thunderstore.io/package/${d!.id}/` }));
  return { source: 'thunderstore', id: `${p.owner}/${p.name}`, name: p.name.replace(/_/g, ' '), author: p.owner, summary: v.description ?? '',
    blocks, images: [...(v.icon ? [v.icon] : []), ...images].slice(0, 24), likes: p.rating_score ?? null, likeKind: 'likes', rating: null, ratingCount: 0,
    downloads: p.versions.reduce((n, x) => n + (x.downloads || 0), 0), updated: p.date_updated || null, version: v.version_number,
    sizeKb: v.file_size ? Math.round(v.file_size / 1024) : null, items, pageUrl: p.package_url };
}

type NxCol = { slug: string; name: string; summary: string; description: string; endorsements: number; downloads: number; rating: number | null;
  ratingCount: number; images: string[]; author: string; updated: string | null; revision: number; sizeKb: number; pageUrl: string;
  files: { modId: number; fileId: number; modName: string; name: string; version: string; optional: boolean }[] };

/** Nexus: la colección (descripción en Markdown) → detalle. */
export function nexusPackDetail(c: NxCol, game: string): PackDetail {
  const { blocks, images } = richText(c.description || c.summary, 'markdown');
  return { source: 'nexus', id: c.slug, name: c.name, author: c.author, summary: c.summary, blocks, images: [...c.images, ...images].slice(0, 24),
    likes: c.endorsements, likeKind: 'endorsements', rating: c.rating, ratingCount: c.ratingCount, downloads: c.downloads, updated: c.updated,
    version: `rev ${c.revision}`, sizeKb: c.sizeKb || null, pageUrl: c.pageUrl,
    items: c.files.map(f => ({ name: f.modName || f.name, version: f.version, optional: f.optional, url: `https://www.nexusmods.com/${game}/mods/${f.modId}` })) };
}

/** Archivos de una colección que se bajan: los obligatorios, sin repetir mod (el primero que aparezca), como mucho 300. */
export function nexusPackPlan<T extends { modId: number; fileId: number; optional: boolean }>(files: T[]): T[] {
  const seen = new Set<number>(); const out: T[] = [];
  for (const f of files) {
    if (f.optional || !Number.isInteger(f.modId) || !Number.isInteger(f.fileId) || f.modId <= 0 || f.fileId <= 0 || seen.has(f.modId)) continue;
    seen.add(f.modId); out.push(f); if (out.length >= 300) break;
  }
  return out;
}

/** Nombre del proyecto nuevo: el del modpack, limpio y corto. */
export const packProjectName = (name: string) => String(name ?? '').replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Modpack';
