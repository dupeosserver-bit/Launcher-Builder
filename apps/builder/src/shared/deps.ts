// Dependencias de mods de otros juegos (Thunderstore, CurseForge, Nexus): qué se instala solo y qué solo se avisa.
/** Requisito de Nexus (v2 GraphQL modRequirements): notes es texto libre del autor («Required», «Recommended»…). */
export type NexusReq = { modId: string; modName: string; url: string; externalRequirement: boolean; notes: string };
export type DepPlan = { install: { id: string; name: string }[]; optional: string[]; manual: { name: string; url: string }[] };

/** «Required» (o vacío) = obligatorio; «Recommended», «Optional», «Required for X» = solo se avisa. */
export const isRequiredNote = (notes: string) => {
  const n = String(notes ?? '').trim().toLowerCase();
  return !n || /^(required|requires?|needed|mandatory|must have|necesario|requerido|obligatorio)[.!]?$/.test(n);
};
/**
 * Plan para los requisitos de un mod de Nexus. Los que ya tiene el proyecto no se repiten. El cargador (BepInEx de Nexus)
 * no se baja si el juego ya pone su BepInExPack de Thunderstore (dos BepInEx juntos se pisan).
 */
export function planNexusReqs(reqs: NexusReq[], have: Set<string>, hasLoaderPack: boolean): DepPlan {
  const out: DepPlan = { install: [], optional: [], manual: [] };
  for (const r of reqs) {
    if (r.externalRequirement || !/^\d+$/.test(String(r.modId))) { if (r.url && /^https:\/\//.test(r.url)) out.manual.push({ name: r.modName, url: r.url }); else out.optional.push(r.modName); continue; }
    if (have.has(String(r.modId))) continue;
    if (hasLoaderPack && /^bepinex\b/i.test(r.modName)) continue;
    if (isRequiredNote(r.notes)) out.install.push({ id: String(r.modId), name: r.modName }); else out.optional.push(r.modName);
  }
  return out;
}

/** Marca UNA versión recomendada (como «Forge 47.2 recomendada»): la principal más nueva que sirve en PC y se puede bajar.
 *  Nexus: la que el autor marcó como principal; Thunderstore: la última; CurseForge marca «vieja» todo menos la más nueva,
 *  que a veces es de PS5/Xbox: entonces vale la más nueva de PC. */
export function recommendFile<T extends { blocked: boolean; platform: string | null; kind?: string | null }>(rows: T[]): (T & { recommended: boolean })[] {
  const pc = (f: T) => !f.blocked && (f.platform === 'pc' || f.platform === null);
  const pick = rows.find(f => pc(f) && f.kind === 'main') ?? rows.find(f => pc(f) && f.kind !== 'old') ?? rows.find(pc);
  return rows.map(f => ({ ...f, recommended: f === pick }));
}
