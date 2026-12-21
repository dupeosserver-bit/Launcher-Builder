import { describe, it, expect } from 'vitest';
import { isRequiredNote, planNexusReqs, recommendFile, type NexusReq } from '../src/shared/deps';
import { ALL_GAMES as GAMES } from '../src/shared/games';

const req = (o: Partial<NexusReq>): NexusReq => ({ modId: '1', modName: 'X', url: '', externalRequirement: false, notes: '', ...o });

describe('dependencias (0.2.28)', () => {
  it('lee las notas de Nexus: vacío o «Required» = obligatorio', () => {
    expect(isRequiredNote('')).toBe(true);
    expect(isRequiredNote('Required')).toBe(true);
    expect(isRequiredNote(' required. ')).toBe(true);
    expect(isRequiredNote('Recommended')).toBe(false);
    expect(isRequiredNote('Required for the multiplayer patch')).toBe(false);
  });

  it('planea qué se baja solo, qué se avisa y qué va a mano', () => {
    const plan = planNexusReqs([
      req({ modId: '10', modName: 'Lib' }),
      req({ modId: '11', modName: 'Ya está' }),
      req({ modId: '12', modName: 'BepInEx 5' }),
      req({ modId: '13', modName: 'Extra', notes: 'Recommended' }),
      req({ modId: '', modName: 'Herramienta', externalRequirement: true, url: 'https://ejemplo.org/x' }),
      req({ modId: '', modName: 'Sin link', externalRequirement: true, url: 'javascript:alert(1)' }),
    ], new Set(['11']), true);
    expect(plan.install).toEqual([{ id: '10', name: 'Lib' }]);
    expect(plan.optional).toEqual(['Extra', 'Sin link']);
    expect(plan.manual).toEqual([{ name: 'Herramienta', url: 'https://ejemplo.org/x' }]);
    // Sin BepInExPack de Thunderstore, el BepInEx de Nexus sí se baja.
    expect(planNexusReqs([req({ modId: '12', modName: 'BepInEx 5' })], new Set(), false).install).toHaveLength(1);
  });

  it('marca una sola versión recomendada: la principal de PC', () => {
    const rows = [
      { id: 'a', blocked: false, platform: 'pc', kind: 'optional' },
      { id: 'b', blocked: false, platform: 'pc', kind: 'main' },
      { id: 'c', blocked: false, platform: 'pc', kind: 'main' },
    ];
    expect(recommendFile(rows).filter(r => r.recommended).map(r => r.id)).toEqual(['b']);
  });

  it('CurseForge: si la más nueva es de consola, recomienda la más nueva de PC', () => {
    const rows = [
      { id: 'ps5', blocked: false, platform: 'ps5', kind: null },
      { id: 'pc1', blocked: false, platform: 'pc', kind: 'old' },
      { id: 'pc0', blocked: false, platform: 'pc', kind: 'old' },
    ];
    expect(recommendFile(rows).find(r => r.recommended)?.id).toBe('pc1');
    expect(recommendFile([{ id: 'x', blocked: true, platform: 'pc', kind: 'main' }])[0].recommended).toBe(false);
  });

  it('TCG Card Shop Simulator se puede compartir como .exe (BepInEx)', () => {
    const tcg = GAMES.find(g => g.share && g.share.exes.includes('Card Shop Simulator.exe'));
    expect(tcg?.share?.layout).toBe('bepinex');
    expect(tcg?.anticheat).toBeFalsy();
  });
});

describe('requisitos reales de Nexus en TCG (0.2.32)', () => {
  it('EPL Card Animator y Real TCG Overhaul piden EnhancedPrefabLoader y EPL API; BepInEx de Nexus no se repite', () => {
    const r = (modId: string, modName: string, notes: string) => ({ modId, modName, url: '', externalRequirement: false, notes });
    const animator = [r('496', 'Enhanced Prefab Loader', 'Required'), r('1144', 'EPL API', 'Required'),
      r('1175', 'Real TCG Overhaul - Pokemon Pocket Shop', 'Has Animated cards'), r('1555', 'BepInEx with Configuration Manager v5.4.23.6', 'Required')];
    expect(planNexusReqs(animator, new Set(), true).install.map(x => x.id)).toEqual(['496', '1144']);
    const epl = [r('8', 'BepInEx Pack for TCG Card Shop Simulator', ''), r('1144', 'EPL API', 'REQUIRED')];
    expect(planNexusReqs(epl, new Set(['1144']), true).install).toEqual([]);
  });
});
