export type OptimizationMod = 'sodium' | 'embeddium' | 'rubidium';
const MODS: OptimizationMod[] = ['sodium', 'embeddium', 'rubidium'];
export const detectOptimizationMod = (ids: string[]) => MODS.find(m => ids.includes(m)) ?? null;

/** Id probable de un mod por su nombre de archivo ("sodium-fabric-0.5.jar" → "sodium"). */
export const modIdFromFileName = (file: string) => (file.split('/').pop() ?? '').toLowerCase().match(/^[a-z]+/)?.[0] ?? '';

type Q = 'DEFAULT' | 'FAST' | 'FANCY';
export type SodiumOpts = { entityCulling: boolean; fogOcclusion: boolean; blockFaceCulling: boolean;
  animateOnlyVisible: boolean; chunkThreads: number; leaves: Q; weather: Q };
export const DEFAULT_SODIUM: SodiumOpts = { entityCulling: true, fogOcclusion: true, blockFaceCulling: true,
  animateOnlyVisible: true, chunkThreads: 0, leaves: 'DEFAULT', weather: 'DEFAULT' };

// Mismo formato en Sodium y sus ports (Embeddium/Rubidium); los campos que falten los rellena el mod.
export function sodiumConfig(mod: OptimizationMod, o: SodiumOpts): { file: string; content: object } {
  return { file: `${mod}-options.json`, content: {
    quality: { weather_quality: o.weather, leaves_quality: o.leaves },
    performance: { chunk_builder_threads: o.chunkThreads, animate_only_visible_textures: o.animateOnlyVisible,
      use_entity_culling: o.entityCulling, use_fog_occlusion: o.fogOcclusion, use_block_face_culling: o.blockFaceCulling },
  } };
}

/** Recupera las opciones del panel desde lo ya guardado en modConfigs. */
export function readSodiumOpts(content: unknown): SodiumOpts {
  const c = (content ?? {}) as any; const p = c.performance ?? {}; const q = c.quality ?? {};
  return { entityCulling: p.use_entity_culling ?? true, fogOcclusion: p.use_fog_occlusion ?? true,
    blockFaceCulling: p.use_block_face_culling ?? true, animateOnlyVisible: p.animate_only_visible_textures ?? true,
    chunkThreads: p.chunk_builder_threads ?? 0, leaves: q.leaves_quality ?? 'DEFAULT', weather: q.weather_quality ?? 'DEFAULT' };
}
