// Nube del celular: el mismo proyecto que la PC (projects.data versión 2 = borrador completo + archivos de branding/).
// El celular no descarga ni juega: edita el borrador y sube imágenes/música; la PC baja lo que falte al sincronizar.
import { createClient } from '@supabase/supabase-js';
import { cloudPayload, isBrandingPath, MAX_CLOUD_FILE, type CloudFiles } from '../../../packages/core/src/cloud/cloudDraft';
import { newDraft, normalizeDraft, type Draft } from '../../builder/src/shared/draft';
import { readGameMods, type GameModRef } from '../../../packages/core/src/cloud/gameModRefs';
import { KeyError } from './sources';

export const sb = createClient(import.meta.env.VITE_SUPABASE_URL ?? '', import.meta.env.VITE_SUPABASE_ANON_KEY ?? '');
export type Project = { id: string; name: string; game: string; pack_version: string; data: any; device: string | null; updated_at: string };

/** Borrador para editar: el completo si la PC ya lo subió; si no (proyecto viejo o creado aquí), uno nuevo con el resumen. */
export function loadDraft(p: Project): Draft {
  const base = newDraft(p.name || 'Launcher');
  const cloud = p.data?.v >= 2 && p.data.draft ? p.data.draft : null;
  if (cloud) return normalizeDraft({ ...base, ...cloud, launcherUi: { ...base.launcherUi, ...(cloud.launcherUi ?? {}) } } as Draft);
  return normalizeDraft({ ...base, name: p.name || base.name, packVersion: p.pack_version || base.packVersion,
    launcherUi: { ...base.launcherUi, ...(p.data?.launcherUi?.accentColor ? { accentColor: p.data.launcherUi.accentColor } : {}) } });
}
export const filesOf = (p: Project): CloudFiles => ({ ...(p.data?.files ?? {}) });

/** data de la fila tal como está ahora en la nube (justo antes de escribir). */
async function freshData(p: Project): Promise<Record<string, unknown>> {
  const r = await sb.from('projects').select('data').eq('id', p.id).single();
  if (r.error) throw new Error(r.error.message);
  return (r.data as { data?: Record<string, unknown> } | null)?.data ?? {};
}

/** Guarda el proyecto completo (la PC lo aplica en su próxima sincronización). */
export async function saveProject(p: Project, d: Draft, files: CloudFiles): Promise<Project> {
  // Lo que el celular no edita (data.gameMods y otros campos) se toma de la fila de ahora, no de la que se abrió.
  const data = await freshData(p);
  const gm = readGameMods(data);
  const row = { name: d.name, pack_version: d.packVersion, data: { ...data, ...cloudPayload(d, files), ...(gm.length ? { gameMods: gm } : {}) }, device: 'celular', updated_at: new Date().toISOString() };
  const r = await sb.from('projects').update(row).eq('id', p.id).select().single();
  if (r.error) throw new Error(r.error.message);
  return r.data as Project;
}

async function sha1(buf: ArrayBuffer) {
  const h = await crypto.subtle.digest('SHA-1', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const clean = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'archivo';

/** Sube una imagen/vídeo/música elegida en el celular a branding/<carpeta>/ y devuelve su ruta y su entrada de archivos. */
export async function uploadBranding(p: Project, file: File, folder = ''): Promise<{ rel: string; entry: { sha1: string; size: number } }> {
  if (file.size > MAX_CLOUD_FILE) throw new KeyError('m.err.tooBig');
  const user = (await sb.auth.getSession()).data.session?.user; if (!user) throw new KeyError('m.err.login');
  const dot = file.name.lastIndexOf('.'); const ext = dot > 0 ? file.name.slice(dot).toLowerCase() : '';
  const stem = clean(dot > 0 ? file.name.slice(0, dot) : file.name);
  const rel = `branding/${folder ? `${folder}/` : ''}${stem}-${Date.now()}${ext}`;
  if (!isBrandingPath(rel)) throw new KeyError('m.err.badName');
  const buf = await file.arrayBuffer();
  const up = await sb.storage.from('project-files').upload(`${user.id}/${p.id}/${rel}`, buf, { contentType: file.type || 'application/octet-stream', upsert: true });
  if (up.error) throw new Error(up.error.message);
  return { rel, entry: { sha1: await sha1(buf), size: file.size } };
}

/** Enlace para ver un archivo de branding/ en el celular (privado; vale 1 hora). */
const urlCache = new Map<string, string>();
export async function fileUrl(p: Project, rel: string | undefined): Promise<string | undefined> {
  if (!rel || !isBrandingPath(rel)) return undefined;
  const key = `${p.id}/${rel}`; if (urlCache.has(key)) return urlCache.get(key);
  const user = (await sb.auth.getSession()).data.session?.user; if (!user) return undefined;
  const r = await sb.storage.from('project-files').createSignedUrl(`${user.id}/${p.id}/${rel}`, 3600);
  const url = r.data?.signedUrl; if (url) urlCache.set(key, url); return url;
}

/** Guarda la lista de mods de otro juego en el proyecto (solo cambia data.gameMods; lo demás queda igual). */
export async function saveGameMods(p: Project, list: GameModRef[]): Promise<Project> {
  // Sobre la fila recién leída: la PC pudo subir cambios desde que se abrió (no se pisan con los de antes).
  const data = await freshData(p);
  const r = await sb.from('projects').update({ data: { ...data, gameMods: list }, device: 'celular', updated_at: new Date().toISOString() })
    .eq('id', p.id).select().single();
  if (r.error) throw new Error(r.error.message);
  return r.data as Project;
}
