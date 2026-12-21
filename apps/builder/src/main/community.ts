// Comunidad: enviar un launcher a revisión y ver los aprobados. Usa el mismo cliente de Supabase de la cuenta del
// Builder (las reglas RLS de la migración 0001 deciden qué se puede: el dueño envía «en revisión»; todos ven lo aprobado).
import fs from 'node:fs'; import path from 'node:path';
import type { InstanceStore } from './instances';

/** icon / cover: imagen elegida para el icono y la portada de la ficha (si no, se usan las del proyecto). */
export type CommunityForm = { description: string; tags: string[]; photos: string[]; icon?: string | null; cover?: string | null };
/** Reseña de una revisión (tabla community_reviews, migración 0006): solo la leen el creador del envío y el admin. */
export type Review = { id: string; status: string; note: string; created_at: string };
export type CommunityItem = { id: string; status: string; created_at: string; card: any; photo?: string | null; mine: boolean;
  /** Icono y portada de la ficha (enlaces firmados de 1 hora). */
  icon?: string | null; cover?: string | null;
  project?: string | null; sent_at?: string; reviews?: Review[];
  /** Ya lo revisaron antes y el creador lo volvió a mandar. */
  resubmitted?: boolean;
  /** Proyecto de este equipo enlazado a ese envío (para «Corregir y reenviar»). */
  localId?: string | null };

const PHOTO_EXT: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
export const MAX_PHOTOS = 5; export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/** Fotos válidas: imagen PNG/JPG/WebP de hasta 3 MB, como mucho 5. */
export function checkPhotos(paths: string[]): string[] {
  if (paths.length > MAX_PHOTOS) throw new Error(`Máximo ${MAX_PHOTOS} fotos.`);
  for (const p of paths) {
    if (!PHOTO_EXT[path.extname(p).toLowerCase()]) throw new Error(`«${path.basename(p)}» no es una imagen PNG, JPG o WebP.`);
    if (!fs.existsSync(p) || fs.statSync(p).size > MAX_PHOTO_BYTES) throw new Error(`«${path.basename(p)}» pesa más de 3 MB.`);
  }
  return paths;
}

/** Ficha pública: solo datos del pack para mostrar (nunca rutas locales, llaves ni datos de la cuenta). */
export function communityCard(draft: any, form: Pick<CommunityForm, 'description' | 'tags'>) {
  return { name: String(draft.name).slice(0, 80), packVersion: draft.packVersion, game: draft.game ?? 'minecraft', minecraft: draft.minecraft,
    loader: draft.loader?.type, mods: draft.mods?.length ?? 0, resourcePacks: draft.resourcePacks?.length ?? 0, shaders: draft.shaderPacks?.length ?? 0,
    ramMb: draft.memory?.maxMb, accent: draft.launcherUi?.accentColor,
    description: String(form.description ?? '').trim().slice(0, 2000),
    tags: [...new Set((form.tags ?? []).map(t => String(t).trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, 8), photos: [] as string[] };
}

const ok = <T>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };

/** Imagen válida para icono/portada (mismas reglas que las fotos) o null. */
const usable = (p: string | null | undefined): string | null => {
  if (!p) return null; try { return checkPhotos([p])[0]; } catch { return null; }
};

/** Icono y portada que se suben: lo que eligió el creador; si no, los del proyecto (icono o logo, y el fondo si es imagen).
 *  Un archivo elegido que no sirve es un error; uno del proyecto que no sirve (video, muy pesado) simplemente se omite. */
export function communityArt(form: Pick<CommunityForm, 'icon' | 'cover'>, project: { icon?: string | null; logo?: string | null; background?: string | null }) {
  const chosen = (p: string | null | undefined) => p ? checkPhotos([p])[0] : null;
  return { icon: chosen(form.icon) ?? usable(project.icon) ?? usable(project.logo), cover: chosen(form.cover) ?? usable(project.background),
    iconChosen: !!form.icon, coverChosen: !!form.cover };
}
const projectArt = (store: InstanceStore, id: string) =>
  ({ icon: store.savedBrandingPath(id, 'icon'), logo: store.savedBrandingPath(id, 'logo'), background: store.savedBrandingPath(id, 'background') });

/** Sube icono y portada a community/<id de la ficha>/ con nombres nuevos (no pisan los de antes). */
async function uploadArt(client: any, id: string, files: { icon?: string | null; cover?: string | null }, tag: string) {
  const out: { icon?: string; cover?: string } = {};
  for (const k of ['icon', 'cover'] as const) {
    const p = files[k]; if (!p) continue;
    const ext = path.extname(p).toLowerCase(); const name = `${id}/${k === 'icon' ? 'icono' : 'portada'}-${tag}${ext}`;
    ok(await client.storage.from('community').upload(name, fs.readFileSync(p), { contentType: PHOTO_EXT[ext], upsert: false }));
    out[k] = name;
  }
  return out;
}

export async function submitLauncher(client: any, store: InstanceStore, id: string, form: CommunityForm): Promise<{ id: string }> {
  const user = (await client.auth.getSession()).data.session?.user;
  if (!user) throw new Error('community.needLogin');
  if (!store.isSaved(id)) throw new Error('community.saveFirst');
  const photos = checkPhotos(form.photos ?? []);
  const art = communityArt(form, projectArt(store, id));
  const { draft, meta } = store.savedData(id);
  const card = communityCard(draft, form);
  if (!card.description) throw new Error('community.needDescription');
  // Solo se enlaza al proyecto de la nube si es de esta cuenta (si no, la llave foránea fallaría).
  const project = meta.cloudId && meta.cloudOwner === user.id ? meta.cloudId : null;
  const row = ok(await client.from('community').insert({ project, card, status: 'en_revision' }).select('id').single()) as { id: string };
  const uploaded = await uploadPhotos(client, row.id, photos);
  const pics = await uploadArt(client, row.id, art, Date.now().toString(36));
  if (uploaded.length || pics.icon || pics.cover) ok(await client.from('community').update({ card: { ...card, photos: uploaded, ...pics }, status: 'en_revision' }).eq('id', row.id));
  return { id: row.id };
}

/** Sube las fotos a community/<id de la ficha>/. Con `tag`, nombres nuevos (no pisan las de antes, que se borran después). */
async function uploadPhotos(client: any, id: string, photos: string[], tag = ''): Promise<string[]> {
  const uploaded: string[] = [];
  for (const [i, p] of photos.entries()) {
    const ext = path.extname(p).toLowerCase(); const name = `${id}/foto-${tag ? `${tag}-` : ''}${i + 1}${ext}`;
    ok(await client.storage.from('community').upload(name, fs.readFileSync(p), { contentType: PHOTO_EXT[ext], upsert: false }));
    uploaded.push(name);
  }
  return uploaded;
}

/** «Corregir y reenviar»: el creador arregla su proyecto, rehace la ficha desde lo guardado y la manda otra vez a revisión.
 *  Fotos nuevas = reemplazan a las de antes; sin fotos nuevas se quedan las que había. Las reseñas anteriores no se tocan. */
export async function resubmitLauncher(client: any, store: InstanceStore, communityId: string, localId: string, form: CommunityForm): Promise<{ id: string }> {
  const user = (await client.auth.getSession()).data.session?.user;
  if (!user) throw new Error('community.needLogin');
  if (!store.isSaved(localId)) throw new Error('community.saveFirst');
  const prev = ok(await client.from('community').select('id,owner,status,card').eq('id', communityId).maybeSingle()) as any;
  if (!prev || prev.owner !== user.id) throw new Error('community.notMine');
  if (prev.status === 'en_revision') throw new Error('community.alreadyInReview');
  const photos = checkPhotos(form.photos ?? []);
  const art = communityArt(form, projectArt(store, localId));
  const { draft, meta } = store.savedData(localId);
  const card = communityCard(draft, form);
  if (!card.description) throw new Error('community.needDescription');
  const project = meta.cloudId && meta.cloudOwner === user.id ? meta.cloudId : null;
  const old: string[] = Array.isArray(prev.card?.photos) ? prev.card.photos : [];
  const tag = Date.now().toString(36);
  // Primero vuelve a revisión: a una ficha aprobada su dueño no puede subirle fotos (migración 0007).
  ok(await client.from('community').update({ status: 'en_revision' }).eq('id', communityId));
  const uploaded = photos.length ? await uploadPhotos(client, communityId, photos, tag) : [];
  // Icono y portada: uno nuevo elegido reemplaza al de antes; si no, se queda el de antes (o el del proyecto si no había).
  const oldArt: { icon?: string; cover?: string } = { icon: prev.card?.icon || undefined, cover: prev.card?.cover || undefined };
  const pics = await uploadArt(client, communityId, { icon: art.iconChosen || !oldArt.icon ? art.icon : null,
    cover: art.coverChosen || !oldArt.cover ? art.cover : null }, tag);
  const replaced = (['icon', 'cover'] as const).filter(k => pics[k] && oldArt[k]).map(k => oldArt[k]!);
  ok(await client.from('community').update({ project, card: { ...card, photos: photos.length ? uploaded : old,
    ...(oldArt.icon ? { icon: oldArt.icon } : {}), ...(oldArt.cover ? { cover: oldArt.cover } : {}), ...pics }, status: 'en_revision' }).eq('id', communityId));
  // Las fotos viejas se borran al final: si algo falló antes, la ficha sigue con las suyas.
  const gone = [...(photos.length ? old : []), ...replaced];
  if (gone.length) await client.storage.from('community').remove(gone).catch(() => {});
  return { id: communityId };
}

/** Reseñas de esos envíos, la más nueva primero. Las reglas RLS solo devuelven las que esta cuenta puede leer. */
export async function reviewsFor(client: any, ids: string[]): Promise<Record<string, Review[]>> {
  const out: Record<string, Review[]> = {};
  if (!ids.length) return out;
  const rows = ok(await client.from('community_reviews').select('id,launcher,status,note,created_at').in('launcher', ids)
    .order('created_at', { ascending: false }).limit(500)) as any[];
  for (const r of rows) (out[r.launcher] ??= []).push({ id: r.id, status: r.status, note: r.note ?? '', created_at: r.created_at });
  return out;
}

/** Proyecto de este equipo enlazado a una fila de projects de la nube (o null). */
export function localIdFor(store: InstanceStore, cloudId: string | null | undefined): string | null {
  if (!cloudId) return null;
  for (const p of store.list()) { try { if (store.savedData(p.id).meta.cloudId === cloudId) return p.id; } catch { /* sin guardar */ } }
  return null;
}

/** Rol de la cuenta (profiles.role): 'admin' o 'creator'; null sin sesión. */
export async function myRole(client: any): Promise<'admin' | 'creator' | null> {
  const user = (await client.auth.getSession()).data.session?.user; if (!user) return null;
  const r = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return r.data?.role === 'admin' ? 'admin' : 'creator';
}

// ───────── Administrador (las reglas RLS con is_admin() deciden: a un creador no le devuelve nada ni le deja cambiar). ─────────
export type ModerateAction = 'approve' | 'reject' | 'hide' | 'delete';
const sign = async (client: any, paths: (string | null | undefined)[]) => Promise.all(paths.map(async p =>
  p ? (await client.storage.from('community').createSignedUrl(p, 3600)).data?.signedUrl ?? null : null));

/** Envíos por revisar (o en otro estado), con todas sus fotos y las reseñas anteriores (historial). Los más antiguos primero. */
export async function reviewList(client: any, status = 'en_revision'): Promise<(CommunityItem & { photos: (string | null)[] })[]> {
  const rows = ok(await client.from('community').select('id,status,created_at,sent_at,card,owner').eq('status', status).order('sent_at', { ascending: true }).limit(100)) as any[];
  const reviews = await reviewsFor(client, rows.map(r => r.id));
  return Promise.all(rows.map(async r => { const photos = await sign(client, r.card?.photos ?? []); const rv = reviews[r.id] ?? [];
    const [icon, cover] = await sign(client, [r.card?.icon, r.card?.cover]);
    return { id: r.id, status: r.status, created_at: r.created_at, sent_at: r.sent_at, card: r.card, photo: photos[0] ?? null, photos, icon, cover, mine: false,
      reviews: rv, resubmitted: r.status === 'en_revision' && rv.length > 0 }; }));
}

export const MAX_NOTE = 1000;
const STATUS_OF: Record<Exclude<ModerateAction, 'delete'>, string> = { approve: 'aprobado', reject: 'rechazado', hide: 'oculto' };

/** Aprobar / rechazar / ocultar con una nota para el creador (al rechazar es obligatoria), o borrar (con sus fotos).
 *  El estado y la nota se guardan juntos en la base (función moderate_launcher de la migración 0006). */
export async function moderate(client: any, id: string, action: ModerateAction, note = ''): Promise<void> {
  if (action === 'delete') {
    const row = ok(await client.from('community').select('card').eq('id', id).single()) as any;
    // La lista la escribe el dueño: solo se borran archivos de la carpeta de ESTA ficha (nunca los de otra).
    const files = ([...(Array.isArray(row.card?.photos) ? row.card.photos : []), row.card?.icon, row.card?.cover] as unknown[])
      .filter((p): p is string => typeof p === 'string' && p.startsWith(`${id}/`) && !p.includes('..'));
    if (files.length) ok(await client.storage.from('community').remove(files));
    ok(await client.from('community').delete().eq('id', id)); return;
  }
  const text = String(note ?? '').trim().slice(0, MAX_NOTE);
  if (action === 'reject' && !text) throw new Error('community.needNote');
  ok(await client.rpc('moderate_launcher', { launcher: id, new_status: STATUS_OF[action], note: text }));
}

/** Reportes sin resolver, con el nombre del launcher reportado. */
export async function reportList(client: any) {
  const rows = ok(await client.from('reports').select('id,reason,created_at,launcher,community(card)').eq('resolved', false).order('created_at', { ascending: false }).limit(100)) as any[];
  return rows.map(r => ({ id: r.id, reason: r.reason, created_at: r.created_at, launcher: r.launcher, name: r.community?.card?.name ?? '—' }));
}
export async function resolveReport(client: any, id: string) { ok(await client.from('reports').update({ resolved: true }).eq('id', id)); }

/** Aprobados (todos) o los míos (cualquier estado), con la primera foto como enlace firmado de 1 hora.
 *  En «los míos» van también las reseñas del admin (estado, nota y fecha). */
export async function listCommunity(client: any, which: 'approved' | 'mine'): Promise<CommunityItem[]> {
  const user = (await client.auth.getSession()).data.session?.user;
  if (which === 'mine' && !user) return [];
  let q = client.from('community').select('id,status,created_at,card,owner,project').order('created_at', { ascending: false }).limit(60);
  q = which === 'approved' ? q.eq('status', 'aprobado') : q.eq('owner', user.id);
  const rows = ok(await q) as any[];
  const reviews = which === 'mine' ? await reviewsFor(client, rows.map(r => r.id)) : {};
  return Promise.all(rows.map(async r => {
    const [photo, icon, cover] = await sign(client, [r.card?.photos?.[0], r.card?.icon, r.card?.cover]);
    const mine = !!user && r.owner === user.id;
    return { id: r.id, status: r.status, created_at: r.created_at, card: r.card, photo, icon, cover, mine, ...(which === 'mine' ? { project: r.project, reviews: reviews[r.id] ?? [] } : {}) };
  }));
}
