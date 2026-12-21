// Valores de cada gama; puro (lo usan el renderer del Builder y el launcher).
import { DEFAULT_SODIUM, type SodiumOpts } from './optimization';
import { LOW_RAM_MB } from '../launch/variables';
import { GAME_OPTIONS, mcAtLeast, readOption, writeOption, type Raw } from './gameOptions';

export type Tier = 'low' | 'medium' | 'high';
export const TIERS: { id: Tier; label: string }[] = [{ id: 'low', label: 'Baja' }, { id: 'medium', label: 'Media' }, { id: 'high', label: 'Alta' }];
/** Resource packs pesados por defecto (modo PC básica, lowEnd.ts); el creador lo cambia en el Builder con «heavy». */
export const isHeavyPackName = (file: string) =>
  /fresh\s*_?(?:animations|moves)|fa\+|\b3d\b|better[-_ ]?leaves/i.test(file.split('/').pop() ?? file);
export const recommendRamMb =(mods: number) => mods <= 50 ? 4096 : mods <= 150 ? 6144 : 8192;

// Claves de options.txt en formato 1.19+ (renderClouds entre comillas); para escribirlas usa tierOptions(tier, mc).
export const TIER_OPTIONS: Record<Tier, Record<string, string | number | boolean>> = {
  low: { renderDistance: 6, simulationDistance: 5, graphicsMode: 0, maxFps: 60, particles: 2, entityDistanceScaling: 0.5,
    biomeBlendRadius: 0, mipmapLevels: 0, renderClouds: '"false"', entityShadows: false },
  medium: { renderDistance: 10, simulationDistance: 8, graphicsMode: 1, maxFps: 120, particles: 1, entityDistanceScaling: 0.75,
    biomeBlendRadius: 2, mipmapLevels: 2, renderClouds: '"fast"', entityShadows: true },
  high: { renderDistance: 16, simulationDistance: 12, graphicsMode: 1, maxFps: 260, particles: 0, entityDistanceScaling: 1,
    biomeBlendRadius: 5, mipmapLevels: 4, renderClouds: '"true"', entityShadows: true },
};

/** Valores de la gama codificados para la versión: antes de 1.19 sin comillas, antes de 1.16 fancyGraphics, etc.
 *  (Minecraft ignora un valor con el formato de otra versión y deja el suyo por defecto). */
export function tierOptions(tier: Tier, mc: string): Record<string, Raw> {
  const out: Record<string, Raw> = {};
  for (const [k, v] of Object.entries(TIER_OPTIONS[tier])) {
    const def = GAME_OPTIONS.find(d => d.key('1.21') === k);
    if (!def) { out[k] = v; continue; }
    if (def.since && !mcAtLeast(mc, def.since)) continue;
    const ui = readOption(def, { [k]: v }, '1.21'); if (ui === undefined) continue;
    const [key, raw] = writeOption(def, ui, mc); out[key] = raw;
  }
  return out;
}

export const TIER_SODIUM: Record<Tier, SodiumOpts> = {
  low: { ...DEFAULT_SODIUM, leaves: 'FAST', weather: 'FAST' },
  medium: { ...DEFAULT_SODIUM },
  high: { ...DEFAULT_SODIUM, leaves: 'FANCY', weather: 'FANCY' },
};

export function tierMemory(tier: Tier, mods: number): { minMb: number; maxMb: number } {
  const rec = recommendRamMb(mods);
  const maxMb = tier === 'low' ? Math.max(2048, rec - 2048) : tier === 'medium' ? rec : Math.min(rec + 2048, 12288);
  return { minMb: Math.min(tier === 'low' ? 1024 : 2048, maxMb), maxMb };
}

/** Nunca pedir más RAM de la que el PC puede dar: deja 2 GB al sistema (múltiplos de 512, mínimo 1 GB). */
export function capMemory(m: { minMb: number; maxMb: number }, totalMb: number): { minMb: number; maxMb: number } {
  const limit = Math.max(1024, Math.floor((totalMb - 2048) / 512) * 512);
  const maxMb = Math.min(m.maxMb, limit);
  return { minMb: Math.min(m.minMb, maxMb), maxMb };
}

/** Rango de RAM que ve el jugador: no baja de la mínima del creador ni pasa de lo que da su PC (2 GB para el sistema).
 *  value = lo que eligió (o la recomendada del creador), ya dentro del rango. Bloqueada = fija en la recomendada. */
export function playerRamRange(pack: { minMb: number; maxMb: number }, locked: boolean, totalMb: number, chosenMb?: number | null) {
  const max = capMemory({ minMb: 1024, maxMb: Number.MAX_SAFE_INTEGER }, totalMb).maxMb;
  const min = Math.min(Math.max(1024, pack.minMb), max);
  const rec = Math.min(Math.max(pack.maxMb, min), max);
  const want = locked || chosenMb == null || !Number.isFinite(chosenMb) ? rec : chosenMb;
  return { min, max, rec, value: Math.min(max, Math.max(min, Math.round(want))), locked };
}

/** Memoria con la que se abre el juego: la del jugador (si no está bloqueada) dentro de su rango; -Xms nunca pasa de -Xmx. */
export function playerMemory(pack: { minMb: number; maxMb: number }, locked: boolean, totalMb: number, chosenMb?: number | null): { minMb: number; maxMb: number } {
  const r = playerRamRange(pack, locked, totalMb, chosenMb);
  return { minMb: Math.min(r.min, r.value), maxMb: r.value };
}

/** Tope de RAM para Java según la PC (0.2.28): con 8 GB, darle 8 GB a Java hace que Windows use el disco (5 FPS).
 *  8 GB o menos → 4 GB; 12 GB o menos → 6 GB; más → sin tope (manda lo del creador). os.totalmem da algo menos que la etiqueta. */
export function pcRamCapMb(totalMb: number): number {
  return totalMb <= LOW_RAM_MB ? 4096 : totalMb <= 12800 ? 6144 : Number.MAX_SAFE_INTEGER;
}

/** RAM del creador limitada por la PC: el máximo es el menor de los dos y el mínimo nunca pasa del máximo. */
export function pcMemory(m: { minMb: number; maxMb: number }, totalMb: number): { minMb: number; maxMb: number } {
  const maxMb = Math.min(m.maxMb, pcRamCapMb(totalMb));
  return { minMb: Math.min(m.minMb, maxMb), maxMb };
}

/** RAM con la que se abre el juego: la que eligió el jugador en Ajustes (si no está bloqueada) se respeta;
 *  si no, la de su gama o la del creador, sin pasar del tope de su PC (pcRamCapMb). */
export function launchMemory(m: { minMb: number; maxMb: number }, o: { locked: boolean; totalMb: number;
  chosenMb?: number | null; tierMb?: number | null }): { minMb: number; maxMb: number } {
  const pc = pcMemory(m, o.totalMb);
  if (!o.locked && o.chosenMb) return playerMemory(pc, false, o.totalMb, o.chosenMb);
  if (!o.locked && o.tierMb) return playerMemory(pc, false, o.totalMb, Math.min(o.tierMb, pc.maxMb));
  return playerMemory(pc, true, o.totalMb);
}
