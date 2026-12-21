// Mods de otros juegos (Bedrock, ARK, 7 Days, Terraria, TCG, Hogwarts…) guardados desde el celular en el proyecto de la nube
// (projects.data.gameMods). Son solo referencias: el celular no baja nada; el Builder de la PC los baja y los pone en el juego.
// Puro (sin Node): lo usa la app del celular y lo puede leer la PC.

export type GameModRef = { source: 'curseforge' | 'nexus' | 'thunderstore'; projectId: string; title: string; pageUrl?: string;
  kind?: string; addedAt: string };

const SOURCES = new Set(['curseforge', 'nexus', 'thunderstore']);
const ID = /^[\w.-]{1,40}(\/[\w.-]{1,80})?$/;

/** Lista válida a partir de lo que haya en data.gameMods (ignora lo que no tenga forma de referencia). */
export function readGameMods(data: unknown): GameModRef[] {
  const raw = (data as { gameMods?: unknown } | null)?.gameMods;
  if (!Array.isArray(raw)) return [];
  const out: GameModRef[] = []; const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    const ref: GameModRef = { source: x.source as GameModRef['source'], projectId: String(x.projectId ?? ''), title: String(x.title ?? '').slice(0, 120),
      ...(typeof x.pageUrl === 'string' && /^https:\/\//.test(x.pageUrl) ? { pageUrl: x.pageUrl } : {}),
      ...(typeof x.kind === 'string' ? { kind: x.kind.slice(0, 30) } : {}), addedAt: String(x.addedAt ?? '') };
    if (!SOURCES.has(ref.source) || !ID.test(ref.projectId) || seen.has(refKey(ref))) continue;
    seen.add(refKey(ref)); out.push(ref);
  }
  return out;
}

export const refKey = (r: { source: string; projectId: string }) => `${r.source}:${r.projectId}`;

/** Agrega una referencia. `added: false` si ya estaba (no se repite). */
export function addGameMod(list: GameModRef[], ref: Omit<GameModRef, 'addedAt'>, now = new Date()): { list: GameModRef[]; added: boolean } {
  if (list.some(r => refKey(r) === refKey(ref))) return { list, added: false };
  return { list: [...list, { ...ref, addedAt: now.toISOString() }], added: true };
}

export const removeGameMod = (list: GameModRef[], key: string) => list.filter(r => refKey(r) !== key);

/** Los guardados desde el celular que la PC todavía no bajó (`have` = claves «fuente:id» de lo ya bajado). */
export function pendingGameMods(list: GameModRef[], have: Iterable<string>): GameModRef[] {
  const got = new Set(have); return list.filter(r => !got.has(refKey(r)));
}
