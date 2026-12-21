import { tierOptions, TIER_SODIUM, tierMemory, type Tier } from '@lp/core/src/options/presets';
import { sodiumConfig, type OptimizationMod } from '@lp/core/src/options/optimization';
import type { Draft } from './draft';
export { TIERS, type Tier } from '@lp/core/src/options/presets';

/** Aplica una gama: opciones codificadas para la versión del pack (sin tocar keybinds ni otras claves), RAM, gama por defecto y la config de Sodium o su port. */
export function applyTierToDraft(d: Draft, tier: Tier, opt: OptimizationMod | null): Draft {
  const n: Draft = { ...d, options: { ...d.options, ...tierOptions(tier, d.minecraft) }, memory: tierMemory(tier, d.mods.length),
    performance: { ...d.performance, defaultTier: tier } };
  if (opt) { const c = sodiumConfig(opt, TIER_SODIUM[tier]); n.modConfigs = { ...d.modConfigs, [c.file]: c.content }; }
  return n;
}
