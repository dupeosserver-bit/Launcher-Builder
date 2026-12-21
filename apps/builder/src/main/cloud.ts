// Proyectos en la nube (tabla projects de Supabase): los mismos en el Builder de la PC y en la app del celular.
// Sin Electron para poder probarlo con Vitest. Viaja el proyecto completo (versión 2: borrador editable + archivos de branding/)
// para que el celular lo edite todo; los mods/packs subidos como archivo, configs y opciones se quedan en la PC.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import type { InstanceStore } from './instances';
import type { Draft } from '../shared/draft';
import { cloudPayload, draftFromCloud, isBrandingPath, MAX_CLOUD_FILE, type CloudFiles } from '@lp/core/src/cloud/cloudDraft';
import { readGameMods } from '@lp/core/src/cloud/gameModRefs';
import { gameById, MINECRAFT } from '../shared/games';

export type CloudRow = { id: string; name: string; game: string; pack_version: string; data: any; device: string | null; updated_at: string };
export type CloudTable = {
  /** Cuenta con la sesión iniciada (null = sin sesión: no se sincroniza). */
  owner(): Promise<string | null>;
  list(): Promise<CloudRow[]>;
  upsert(row: CloudRow): Promise<void>;
  remove(id: string): Promise<void>;
  /** Archivos de branding/ en el almacén project-files (<dueño>/<proyecto>/<ruta>). Sin ellos solo viaja el borrador. */
  putFile?(path: string, data: Buffer, contentType: string): Promise<void>;
  getFile?(path: string): Promise<Buffer>;
};
export type SyncResult = { pushed: number; pulled: number; created: number; deleted: number };

/** Lo que ve y edita el celular: resumen + borrador completo editable + archivos de branding/ subidos. */
export const cloudData = (d: Draft, files: CloudFiles = {}) => cloudPayload(d, files);
const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml' };
const sha1 = (b: Buffer) => crypto.createHash('sha1').update(b).digest('hex');

/** Proyectos antiguos (solo resumen): el celular podía cambiar nombre, versión del pack y color. */
function fromSummary(d: Draft, row: CloudRow): Draft {
  const accent = row.data?.launcherUi?.accentColor;
  return { ...d, name: String(row.name || d.name).slice(0, 80), packVersion: /^\d+(\.\d+){0,5}$/.test(row.pack_version) ? row.pack_version : d.packVersion,
    launcherUi: { ...d.launcherUi, accentColor: typeof accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : d.launcherUi.accentColor } };
}
/** Cambios del celular: el borrador completo si viene y es válido; si no, solo el resumen. */
const fromCloud = (d: Draft, row: CloudRow): Draft => (row.data?.v >= 2 ? draftFromCloud(d, row.data.draft) : null) ?? fromSummary(d, row);
/** Proyecto nuevo que llegó de la nube: con el juego de la fila (Bedrock, 7 Days…), solo si es un juego del catálogo.
 *  En proyectos que ya están en la PC el juego no cambia (draftFromCloud deja el de la PC). */
function newFromCloud(d: Draft, row: CloudRow): Draft {
  const out = fromCloud(d, row);
  const g = gameById(String(row.game || row.data?.draft?.game || ''));
  if (!g || g.id === MINECRAFT.id) return out;
  return { ...out, game: g.id, ...(g.appid ? { steamAppId: g.appid } : {}) } as Draft;
}

// Proyectos borrados en la PC: su fila se borra de la nube en la próxima sincronización (así no «revive» desde allí).
const tombFile = (root: string) => path.join(root, 'cloud-deleted.json');
const readTombs = (root: string): string[] => { try { return JSON.parse(fs.readFileSync(tombFile(root), 'utf8')); } catch { return []; } };
const writeTombs = (root: string, ids: string[]) => fs.writeFileSync(tombFile(root), JSON.stringify([...new Set(ids)]));
export function markDeleted(root: string, cloudId: string | undefined) { if (cloudId) writeTombs(root, [...readTombs(root), cloudId]); }
// Filas que esta PC subió o trajo alguna vez. Si una de ellas ya no tiene proyecto aquí, se borró en la PC (aunque fuera a
// mitad de una subida, sin marca de borrado): se borra de la nube y NUNCA se vuelve a crear como proyecto vacío.
// Solo las filas nuevas hechas en el celular (con su «+») se crean en la PC.
const knownFile = (root: string) => path.join(root, 'cloud-known.json');
const readKnown = (root: string): string[] => { try { return JSON.parse(fs.readFileSync(knownFile(root), 'utf8')); } catch { return []; } };
const addKnown = (root: string, id: string) => { const k = readKnown(root); if (!k.includes(id)) fs.writeFileSync(knownFile(root), JSON.stringify([...k, id])); };

const SLACK = 1000;   // los relojes de la PC y del servidor no coinciden al milisegundo

export async function syncProjects(store: InstanceStore, root: string, table: CloudTable, now = Date.now): Promise<SyncResult> {
  const r: SyncResult = { pushed: 0, pulled: 0, created: 0, deleted: 0 };
  const owner = await table.owner(); if (!owner) return r;
  const rows = await table.list(); const byId = new Map(rows.map(x => [x.id, x]));
  const tombs = readTombs(root); const seen = new Set<string>();
  // Dos proyectos de la PC con la misma fila de la nube (p. ej. una copia de la carpeta): se pisarían entre sí y un cambio
  // del celular caería en el equivocado. Se queda la fila el editado más recientemente; los demás reciben una fila nueva.
  const byCloud = new Map<string, { id: string; at: number }[]>();
  for (const { id } of store.list()) { const { meta } = store.savedData(id);
    if (meta.cloudId && (!meta.cloudOwner || meta.cloudOwner === owner)) byCloud.set(meta.cloudId, [...(byCloud.get(meta.cloudId) ?? []), { id, at: meta.updatedAt ?? 0 }]); }
  // El que se queda la fila sube lo suyo de inmediato: la fila podría tener el contenido del otro y no debe aplicarse aquí.
  const forcePush = new Set<string>();
  for (const group of byCloud.values()) if (group.length > 1) {
    const [keep, ...rest] = group.sort((a, b) => b.at - a.at); forcePush.add(keep.id);
    for (const { id } of rest) store.setSavedMeta(id, { cloudId: undefined, cloudAt: undefined, cloudFiles: undefined });
  }
  const push = async (id: string, cloudId: string) => {
    const { draft, meta } = store.savedData(id); const at = meta.updatedAt || now();
    // Archivos de branding/: se suben solo los que cambiaron desde la última vez (los de más de 25 MB se quedan en la PC).
    const files: CloudFiles = {}; const sent: Record<string, string> = {};
    if (table.putFile) for (const f of store.savedBranding(id)) {
      const size = fs.statSync(f.abs).size; if (size > MAX_CLOUD_FILE || !isBrandingPath(f.rel)) continue;
      const buf = fs.readFileSync(f.abs); const h = sha1(buf);
      if (meta.cloudFiles?.[f.rel] !== h) await table.putFile(`${owner}/${cloudId}/${f.rel}`, buf, MIME[path.extname(f.rel).toLowerCase()] ?? 'application/octet-stream');
      files[f.rel] = { sha1: h, size }; sent[f.rel] = h;
    }
    addKnown(root, cloudId);   // antes de subir: si se borra durante la subida, la fila se reconoce como suya
    // Mods guardados desde el celular: la PC no los edita; se suben los que hay ahora en la nube (o los últimos que se trajeron).
    const row = byId.get(cloudId); const gameMods = row ? readGameMods(row.data) : meta.gameMods ?? [];
    await table.upsert({ id: cloudId, name: draft.name, game: (draft as any).game ?? 'minecraft', pack_version: draft.packVersion,
      data: { ...cloudData(draft, files), ...(gameMods.length ? { gameMods } : {}) }, device: 'pc', updated_at: new Date(at).toISOString() });
    // Se borró en la PC mientras se subía: la fila recién subida se quita ya.
    if (!store.isSaved(id)) { await table.remove(cloudId); return; }
    store.setSavedMeta(id, { cloudId, cloudAt: at, cloudOwner: owner, gameMods, ...(table.putFile ? { cloudFiles: sent } : {}) }); r.pushed++;
  };
  // Archivos que cambiaron en el celular: se bajan los que faltan o son distintos (un fallo no frena lo demás).
  const pullFiles = async (id: string, row: CloudRow) => {
    const files = (row.data?.files ?? {}) as CloudFiles; if (!table.getFile) return;
    const have = new Map(store.savedBranding(id).map(f => [f.rel, f.abs])); const got: Record<string, string> = {};
    for (const [rel, f] of Object.entries(files)) {
      if (!isBrandingPath(rel) || typeof f?.sha1 !== 'string') continue;
      const abs = have.get(rel); if (abs && sha1(fs.readFileSync(abs)) === f.sha1) { got[rel] = f.sha1; continue; }
      try { const buf = await table.getFile(`${owner}/${row.id}/${rel}`); if (sha1(buf) === f.sha1) { store.writeSavedFile(id, rel, buf); got[rel] = f.sha1; } }
      catch { /* sin red o archivo borrado: se intenta en la próxima sincronización */ }
    }
    store.setSavedMeta(id, { cloudFiles: got });
  };
  for (const { id } of store.list()) {
    const { meta } = store.savedData(id);
    if (meta.cloudOwner && meta.cloudOwner !== owner) continue;   // proyecto de otra cuenta: no se mezcla
    if (meta.cloudId) { seen.add(meta.cloudId); addKnown(root, meta.cloudId); }
    const row = meta.cloudId ? byId.get(meta.cloudId) : undefined;
    if (!row || forcePush.has(id)) { await push(id, meta.cloudId ?? crypto.randomUUID()); continue; }
    const cloudAt = Date.parse(row.updated_at); const last = meta.cloudAt ?? 0;
    const localChanged = meta.updatedAt > last + SLACK; const cloudChanged = cloudAt > last + SLACK;
    if (cloudChanged && (!localChanged || cloudAt > meta.updatedAt)) {
      store.patchSavedDraft(id, d => fromCloud(d, row)); await pullFiles(id, row);
      store.setSavedMeta(id, { updatedAt: cloudAt, cloudAt, gameMods: readGameMods(row.data) }); r.pulled++;
    // Fila con el formato viejo (solo resumen): se sube el proyecto completo aunque no haya cambios,
    // para que el celular edite el proyecto real y no uno vacío.
    } else if (localChanged || !(row.data?.v >= 2 && row.data?.draft)) await push(id, row.id);
  }
  const known = readKnown(root);
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    // A mitad de un «Guardar» (u abrir/borrar) un proyecto puede faltar en la lista: no se crea ni se borra nada; la próxima vez.
    if (store.busy()) continue;
    if (tombs.includes(row.id) || known.includes(row.id)) { await table.remove(row.id); r.deleted++; continue; }
    const at = Date.parse(row.updated_at) || now();
    addKnown(root, row.id);
    const nid = await store.createSaved(row.name || 'Launcher', d => newFromCloud(d, row),
      { cloudId: row.id, cloudAt: at, updatedAt: at, cloudOwner: owner, gameMods: readGameMods(row.data) });
    await pullFiles(nid, row);
    r.created++;
  }
  // Ya procesados (borrados o que ya no existen en la nube): se quitan de la lista; los marcados durante la sincronización se quedan.
  writeTombs(root, readTombs(root).filter(t => !tombs.includes(t)));
  return r;
}

/** Tabla projects con el cliente de Supabase de la cuenta del Builder (misma sesión, RLS: solo los del dueño). */
export function supabaseTable(client: any): CloudTable {
  const ok = <T>(res: { data: T; error: any }) => { if (res.error) throw new Error(res.error.message); return res.data; };
  return {
    owner: async () => (await client.auth.getSession()).data.session?.user?.id ?? null,
    list: async () => ok(await client.from('projects').select('id,name,game,pack_version,data,device,updated_at')) as CloudRow[],
    upsert: async row => { ok(await client.from('projects').upsert(row)); },
    remove: async id => { ok(await client.from('projects').delete().eq('id', id)); },
    putFile: async (p, data, contentType) => { ok(await client.storage.from('project-files').upload(p, data, { contentType, upsert: true })); },
    getFile: async p => Buffer.from(await (ok(await client.storage.from('project-files').download(p)) as Blob).arrayBuffer()),
  };
}
