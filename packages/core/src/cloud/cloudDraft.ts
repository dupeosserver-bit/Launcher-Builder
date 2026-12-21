// Proyecto completo en la nube (projects.data, versión 2): el celular edita lo mismo que la PC salvo lo que solo existe
// en la PC (mods/packs subidos como archivo, configs, opciones del juego). Puro (sin Node): lo usan el Builder y el celular.
import { PackFileSchema, PackSchema, type PackFile } from '../pack/schema';

export const CLOUD_V = 2;
/** Archivos de branding/ (logo, fondo, música, medios del menú) que viajan a la nube; los más grandes se quedan en la PC. */
export const MAX_CLOUD_FILE = 25 * 1024 * 1024;
export type CloudFiles = Record<string, { sha1: string; size: number }>;
/** Rutas que se pueden sincronizar: solo dentro de branding/, sin «..» ni rutas absolutas. */
export const isBrandingPath = (rel: string) => /^branding\/[A-Za-z0-9 ._()\-/]+$/.test(rel) && !rel.split('/').includes('..');

type AnyDraft = Record<string, any>;
/** Lo que el celular puede editar (todo lo demás se queda como está en la PC). */
const EDITABLE = ['name', 'packVersion', 'minecraft', 'loader', 'memory', 'performance', 'launcherUi', 'news'] as const;

/** Resumen ligero (lo que ya mostraba el celular) + el borrador completo + los archivos de branding subidos. */
export function cloudPayload(d: AnyDraft, files: CloudFiles = {}) {
  return { v: CLOUD_V, name: d.name, packVersion: d.packVersion, minecraft: d.minecraft, loader: d.loader?.type, mods: d.mods?.length ?? 0,
    launcherUi: { accentColor: d.launcherUi?.accentColor, title: d.launcherUi?.title, server: d.launcherUi?.server },
    draft: { ...Object.fromEntries(EDITABLE.map(k => [k, d[k]])), game: d.game, id: d.id,
      mods: d.mods ?? [], resourcePacks: d.resourcePacks ?? [], shaderPacks: d.shaderPacks ?? [] },
    files };
}

/**
 * Lista de mods/packs de la nube sobre la local: los de Modrinth/CurseForge vienen tal cual (validados); los «embedded»
 * (archivo subido en la PC) solo se conservan si siguen en la PC (el celular los puede quitar, no agregar).
 */
export function mergeFiles(local: PackFile[], cloud: unknown): PackFile[] {
  if (!Array.isArray(cloud)) return local;
  const embedded = new Map(local.filter(f => f.source === 'embedded').map(f => [f.file, f]));
  const out: PackFile[] = []; const seen = new Set<string>();
  for (const raw of cloud) {
    const p = PackFileSchema.safeParse(raw); if (!p.success) continue;
    const f = p.data.source === 'embedded' ? embedded.get(p.data.file) : p.data;
    if (f && !seen.has(f.file)) { seen.add(f.file); out.push(f); }
  }
  return out;
}

/**
 * Borrador local + cambios del celular. Devuelve null si lo de la nube no es válido (entonces la PC no lo aplica).
 * El id del pack, el juego, las configs, opciones y archivos subidos siguen siendo los de la PC.
 */
export function draftFromCloud<D extends AnyDraft>(local: D, cloud: unknown): D | null {
  if (!cloud || typeof cloud !== 'object') return null;
  const c = cloud as AnyDraft;
  const merged: AnyDraft = { ...local };
  for (const k of EDITABLE) if (c[k] !== undefined) merged[k] = c[k];
  merged.mods = mergeFiles(local.mods ?? [], c.mods);
  merged.resourcePacks = mergeFiles(local.resourcePacks ?? [], c.resourcePacks);
  merged.shaderPacks = mergeFiles(local.shaderPacks ?? [], c.shaderPacks);
  // Rutas de imágenes/medios: solo dentro de branding/ (nada de rutas del sistema).
  const ui = merged.launcherUi ?? {};
  for (const k of ['logo', 'background', 'icon', 'mascot'] as const) if (ui[k] !== undefined && !isBrandingPath(String(ui[k]))) return null;
  // Un proyecto a medias (p. ej. sin versión de Minecraft) no pasa el esquema completo: se rechaza solo si el cambio
  // de la nube AGREGA errores que el borrador local no tenía.
  const issues = (d: AnyDraft) => { const r = PackSchema.safeParse({ ...d, schema: 1, options: { keybinds: {}, ...(d.options ?? {}) } });
    return new Set(r.success ? [] : r.error.issues.map(i => `${i.path.join('.')}|${i.code}`)); };
  const before = issues(local);
  return [...issues(merged)].every(i => before.has(i)) ? merged as D : null;
}
