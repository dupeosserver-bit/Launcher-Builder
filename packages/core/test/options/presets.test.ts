import { describe, it, expect } from 'vitest';
import { tierMemory, capMemory, playerRamRange, playerMemory, TIER_OPTIONS, TIER_SODIUM, recommendRamMb } from '../../src/options/presets';
import { PackSchema } from '../../src/pack/schema';
import { modIdFromFileName, detectOptimizationMod } from '../../src/options/optimization';

describe('gamas', () => {
  it('RAM por gama según número de mods', () => {
    expect(tierMemory('low', 0)).toEqual({ minMb: 1024, maxMb: 2048 });
    expect(tierMemory('medium', 0)).toEqual({ minMb: 2048, maxMb: 4096 });
    expect(tierMemory('high', 200)).toEqual({ minMb: 2048, maxMb: 10240 });
    expect(tierMemory('high', 0).maxMb).toBe(6144);
    expect(recommendRamMb(151)).toBe(8192);
  });
  it('capMemory deja 2 GB al sistema (Review Focus 5)', () => {
    expect(capMemory({ minMb: 2048, maxMb: 8192 }, 8192)).toEqual({ minMb: 2048, maxMb: 6144 });
    expect(capMemory({ minMb: 2048, maxMb: 8192 }, 8030)).toEqual({ minMb: 2048, maxMb: 5632 });
    expect(capMemory({ minMb: 2048, maxMb: 4096 }, 2048)).toEqual({ minMb: 1024, maxMb: 1024 });
    expect(capMemory({ minMb: 2048, maxMb: 4096 }, 32768)).toEqual({ minMb: 2048, maxMb: 4096 });
  });
  it('RAM del jugador: entre la mínima del creador y lo que da su PC; arranca en la recomendada', () => {
    const pack = { minMb: 2048, maxMb: 4096 };
    expect(playerRamRange(pack, false, 16384)).toEqual({ min: 2048, max: 14336, rec: 4096, value: 4096, locked: false });
    // Puede subirla hasta lo que da su PC (2 GB para el sistema) y no más
    expect(playerRamRange(pack, false, 16384, 12288).value).toBe(12288);
    expect(playerRamRange(pack, false, 16384, 999999).value).toBe(14336);
    // No puede bajar de la mínima
    expect(playerRamRange(pack, false, 16384, 1024).value).toBe(2048);
    expect(playerMemory(pack, false, 16384, 1024)).toEqual({ minMb: 2048, maxMb: 2048 });
    expect(playerMemory(pack, false, 16384, 8192)).toEqual({ minMb: 2048, maxMb: 8192 });
    // Bloqueada: siempre la recomendada, aunque el jugador guardara otra
    expect(playerRamRange(pack, true, 16384, 8192).value).toBe(4096);
    // PC chico: todo se recorta a lo que hay
    expect(playerRamRange(pack, false, 4096)).toEqual({ min: 2048, max: 2048, rec: 2048, value: 2048, locked: false });
  });
  it('proyectos viejos (sin ramLocked) no quedan bloqueados', () => {
    const p = PackSchema.innerType().shape.launcherUi.parse({ features: { ram: false } });
    expect(p.features.ramLocked).toBe(false);
  });
  it('baja < media < alta en distancia y FPS', () => {
    const k = (t: 'low' | 'medium' | 'high', key: string) => Number(TIER_OPTIONS[t][key]);
    for (const key of ['renderDistance', 'simulationDistance', 'maxFps'])
      expect(k('low', key) < k('medium', key) && k('medium', key) < k('high', key)).toBe(true);
    expect(TIER_OPTIONS.low.renderClouds).toBe('"false"');
    expect(TIER_SODIUM.low.leaves).toBe('FAST'); expect(TIER_SODIUM.high.weather).toBe('FANCY');
  });
  it('detecta Sodium por nombre de archivo (mods remotos no están en disco)', () => {
    expect(modIdFromFileName('mods/sodium-fabric-0.5.11+mc1.20.1.jar')).toBe('sodium');
    expect(modIdFromFileName('embeddium-0.3.31+mc1.20.1.jar')).toBe('embeddium');
    expect(detectOptimizationMod(['jei', modIdFromFileName('rubidium-0.7.1.jar')])).toBe('rubidium');
  });
});
