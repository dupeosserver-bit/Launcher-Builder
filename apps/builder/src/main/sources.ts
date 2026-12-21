// Buscar y añadir contenido de Modrinth/CurseForge al pack. Sin Electron (testeable con clientes falsos).
import type { Modrinth } from '@lp/core/src/sources/modrinth';
import type { CurseForge } from '@lp/core/src/sources/curseforge';
import { resolveAdd, toExisting } from '@lp/core/src/sources/resolve';
import type { Dep, ProjectDetails, ProjectVersion, SearchHit, SearchKind, SearchTarget, SortBy, Source, Target } from '@lp/core/src/sources/types';
import type { InstanceStore } from './instances';
import { applyLinkUpdates, claimDeps, type Draft, type FileKind } from '../shared/draft';
import { linkFiles, lookalikes, type LinkIo } from '@lp/core/src/mods/crossSource';
import type { PackFile } from '@lp/core/src/pack/schema';

export type Clients = { modrinth: Pick<Modrinth, 'search' | 'best' | 'versionCandidate' | 'versions' | 'details'>;
  curseforge: () => Pick<CurseForge, 'search' | 'best' | 'versions' | 'details' | 'fileCandidate'> };

function target(store: InstanceStore, id: string, kind: FileKind): { draft: Draft; t: Target };
function target(store: InstanceStore, id: string, kind: SearchKind): { draft: Draft; t: SearchTarget };
function target(store: InstanceStore, id: string, kind: SearchKind): { draft: Draft; t: SearchTarget } {
  const { draft } = store.load(id);
  // Los modpacks traen su propia versión: se pueden buscar antes de elegirla.
  if (!draft.minecraft && kind !== 'modpacks') throw new Error('Elige primero la versión de Minecraft (paso Versión).');
  return { draft, t: { minecraft: draft.minecraft, loader: draft.loader.type, kind } };
}
const client = (c: Clients, s: Source) => s === 'modrinth' ? c.modrinth : c.curseforge();

export async function searchRemote(store: InstanceStore, id: string, kind: SearchKind, source: Source, q: string, page: number, c: Clients, sort: SortBy = 'relevance'): Promise<SearchHit[]> {
  const { t } = target(store, id, kind); return client(c, source).search(q, t, page, sort);
}

export async function versionsRemote(store: InstanceStore, id: string, kind: SearchKind, source: Source, projectId: string, c: Clients): Promise<ProjectVersion[]> {
  const { t } = target(store, id, kind); return client(c, source).versions(projectId, t);
}

export const detailsRemote = (source: Source, projectId: string, c: Clients): Promise<ProjectDetails> => client(c, source).details(projectId);

/** Qué se añadiría (el elegido y sus dependencias) sin tocar el pack: para «Revisar y confirmar». */
export async function planRemote(store: InstanceStore, id: string, kind: FileKind, source: Source, projectId: string, c: Clients, versionId?: string) {
  const { plan } = await resolveRemote(store, id, kind, source, projectId, c, versionId);
  return { titles: plan.add.map(a => a.title), warnings: plan.warnings };
}

/** versionId: la versión elegida en el desplegable; sin ella, la mejor para la instancia. */
export async function addRemote(store: InstanceStore, id: string, kind: FileKind, source: Source, projectId: string, c: Clients, versionId?: string) {
  const { draft, plan } = await resolveRemote(store, id, kind, source, projectId, c, versionId);
  // Las dependencias recuerdan qué mod las trajo: al quitarlo se ofrece quitarlas también.
  const root = plan.add[0]?.entry.file;
  const entries = plan.add.map((a, i) => i === 0 ? a.entry : { ...a.entry, depOf: [root!] });
  let next = entries.length ? store.addEntries(id, entries) : draft;
  if (plan.reused.length) { next = { ...next, mods: claimDeps(next.mods, root, plan.reused) }; store.save(id, next); }
  return { draft: next, added: plan.add.map(a => a.title), warnings: plan.warnings };
}

async function resolveRemote(store: InstanceStore, id: string, kind: FileKind, source: Source, projectId: string, c: Clients, versionId?: string) {
  const { draft, t } = target(store, id, kind);
  const picked = !versionId ? await client(c, source).best(projectId, t)
    : source === 'modrinth' ? await c.modrinth.versionCandidate(versionId, kind) : await c.curseforge().fileCandidate(projectId, versionId, kind);
  if (!picked) throw new Error(`No hay una versión para Minecraft ${t.minecraft}${kind === 'mods' ? ` y ${t.loader}` : ''}.`);
  const depT: Target = { ...t, kind: 'mods' };   // las dependencias siempre son mods
  const get = (s: Source, d: Dep) => s === 'modrinth'
    ? (d.projectId ? c.modrinth.best(d.projectId, depT) : c.modrinth.versionCandidate(d.versionId!, 'mods'))
    : c.curseforge().best(d.projectId!, depT);
  const existing = [...draft.mods, ...draft.resourcePacks, ...draft.shaderPacks].map(toExisting);
  return { draft, plan: await resolveAdd(existing, picked, get) };
}

export type LinkUpdate = { links?: PackFile['links']; modIds?: string[] };
/**
 * Enlaza los archivos del pack con su página «gemela» (mismo jar en Modrinth y CurseForge) y lo guarda en el proyecto.
 * Devuelve los cambios por ruta y, para `fresh` (archivos recién añadidos), los que «parecen el mismo mod».
 */
export async function linkInstance(store: InstanceStore, id: string, io: LinkIo, fresh: string[] = []) {
  const { draft } = store.load(id); const updates: Record<string, LinkUpdate> = {};
  const next = { ...draft };
  for (const field of ['mods', 'resourcePacks', 'shaderPacks'] as const) {
    const r = await linkFiles(draft[field], io);
    if (!r.changed.length) continue;
    next[field] = r.files;
    for (const f of r.files) if (r.changed.includes(f.file)) updates[f.file] = { links: f.links, modIds: f.modIds };
  }
  // Se vuelve a leer por si el borrador cambió mientras se descargaba; solo se tocan links/modIds.
  if (Object.keys(updates).length) store.save(id, applyLinkUpdates(store.load(id).draft, updates));
  const similar = fresh.flatMap(file => lookalikes(next.mods, file).map(o => ({ file, other: o.file, modId: o.modId })));
  return { updates, similar };
}
