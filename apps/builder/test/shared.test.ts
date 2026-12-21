import { describe, it, expect } from 'vitest';
import { newDraft, slugify, recommendRamMb, exeFileName, acceptFile, applyLoaderVersions, normalizeDraft, bumpPatch } from '../src/shared/draft';
import { STEPS, visibleSteps, validateStep } from '../src/shared/wizard';
import { detectOptimizationMod, sodiumConfig, readSodiumOpts, DEFAULT_SODIUM } from '../src/shared/optimization';

import { applyTierToDraft } from '../src/shared/tier';

describe('applyTierToDraft', () => {
  it('aplica opciones, RAM, gama por defecto y config de Sodium', () => {
    const emb1 = { source: 'embedded' as const, file: 'mods/a.jar', sha1: 'a'.repeat(40) };
    const d0 = { ...newDraft('X'), mods: [emb1] };
    const d = applyTierToDraft({ ...d0, options: { keybinds: { 'key_key.jump': 'key.keyboard.space' }, guiScale: 2 } }, 'low', 'embeddium');
    expect(d.options).toMatchObject({ renderDistance: 6, graphicsMode: 0, guiScale: 2, keybinds: { 'key_key.jump': 'key.keyboard.space' } });
    expect(d.memory).toEqual({ minMb: 1024, maxMb: 2048 });
    expect(d.performance.defaultTier).toBe('low');
    expect((d.modConfigs['embeddium-options.json'] as any).quality.leaves_quality).toBe('FAST');
    expect(applyTierToDraft(d0, 'high', null).modConfigs).toEqual({});
    // En 1.12 no hay graphicsMode ni comillas: se usa fancyGraphics y renderClouds sin comillas.
    expect(applyTierToDraft({ ...d0, minecraft: '1.12.2' }, 'low', null).options).toMatchObject({ fancyGraphics: false, renderClouds: 'false' });
  });
});

describe('publicar', () => {
  it('bumpPatch sube el último segmento', () => {
    expect(['1.0.0', '1.2.9', 'raro', '1.0.1.2', '2', '0.1'].map(bumpPatch)).toEqual(['1.0.1', '1.2.10', '1.0.1', '1.0.1.3', '3', '0.2']);
  });
  it('valida la URL de actualización', () => {
    const d = newDraft('X');
    expect(validateStep('export', d)).toEqual([]);
    expect(validateStep('export', { ...d, updateUrl: 'https://github.com/u/r/releases/latest/download/manifest.json' })).toEqual([]);
    expect(validateStep('export', { ...d, updateUrl: 'github.com/u/r' })).toEqual(['validate.updateUrl']);
    expect(validateStep('export', { ...d, updateUrl: 'https://x.com/carpeta/' })).toEqual(['validate.updateUrl']);
    expect(validateStep('export', { ...d, updateUrl: 'http://miweb.com/manifest.json' })).toEqual(['validate.updateUrl']);
    expect(validateStep('export', { ...d, updateUrl: 'http://127.0.0.1:8765/manifest.json' })).toEqual([]);
  });
});

describe('normalizeDraft', () => {
  it('completa un borrador del Plan 2 sin campos nuevos', () => {
    const old: any = { ...newDraft('Vieja') }; delete old.overrides; delete old.performance;
    old.launcherUi = { enabled: true, accentColor: '#112233', features: { keybinds: false } };
    const d = normalizeDraft(old);
    expect(d.overrides).toEqual([]); expect(d.performance).toEqual({ defaultTier: null, playerCanChoose: false, autoLowEnd: true });
    expect(d.launcherUi.accentColor).toBe('#112233');
    expect(d.launcherUi.features).toEqual({ keybinds: false, skin: true, ram: false, options: true, variables: true, ramLocked: false });
  });
});

const emb = (file: string) => ({ source: 'embedded' as const, file, sha1: 'a'.repeat(40) });

describe('draft', () => {
  it('slugify', () => {
    expect(slugify('Mi Serie Ñandú 2!')).toBe('mi-serie-nandu-2');
    expect(slugify('A')).toBe('a-pack'); expect(slugify('  ')).toBe('mi-serie');
    expect(slugify('x'.repeat(60))).toHaveLength(41);
  });
  it('RAM recomendada', () => {
    expect([0, 50, 51, 150, 151].map(recommendRamMb)).toEqual([4096, 4096, 6144, 6144, 8192]);
  });
  it('nombre del exe', () => { expect(exeFileName('Mi Serie')).toBe('MiSerie.exe'); expect(exeFileName('***')).toBe('Launcher.exe'); });
  it('extensiones', () => {
    expect(acceptFile('mods', 'a.JAR')).toBe(true); expect(acceptFile('mods', 'a.zip')).toBe(false);
    expect(acceptFile('shaderpacks', 'b.zip')).toBe(true); expect(acceptFile('resourcepacks', 'b.jar')).toBe(false);
  });
  it('newDraft tiene id válido y valores por defecto', () => {
    const d = newDraft('Mi Serie');
    expect(d.id).toBe('mi-serie'); expect(d.packVersion).toBe('1.0.0'); expect(d.loader).toEqual({ type: 'vanilla' });
    expect(d.memory).toEqual({ minMb: 2048, maxMb: 4096 });
  });
});

describe('wizard', () => {
  it('el número de pasos no cambia al elegir loader (Vanilla también ve el paso Mods)', () => {
    const d = newDraft('x'); expect(visibleSteps(d)).toContain('mods'); expect(visibleSteps(d)).toHaveLength(STEPS.length);
    d.loader = { type: 'forge', version: '' }; expect(visibleSteps(d)).toContain('mods');
    expect(visibleSteps(d)).toHaveLength(STEPS.length);
  });
  it('brand: id, nombre y color', () => {
    const d = newDraft('x'); d.id = 'Mal Id'; d.name = ''; d.launcherUi.accentColor = 'red';
    expect(validateStep('brand', d)).toHaveLength(3);
  });
  it('software: Vanilla con mods no avanza', () => {
    const d = newDraft('x'); d.mods = [emb('mods/a.jar')];
    expect(validateStep('software', d)).toEqual(['validate.vanillaMods']);
  });
  it('version: requiere MC y versión de loader', () => {
    const d = newDraft('x'); expect(validateStep('version', d)).toHaveLength(1);
    d.minecraft = '1.20.1'; d.loader = { type: 'forge', version: '' };
    expect(validateStep('version', d)).toHaveLength(1);
    d.loader.version = '47.4.10'; expect(validateStep('version', d)).toEqual([]);
  });
  it('ram: mín ≤ máx y mínimos', () => {
    const d = newDraft('x'); d.memory = { minMb: 6000, maxMb: 4000 };
    expect(validateStep('ram', d).length).toBeGreaterThan(0);
  });
});

describe('optimización', () => {
  it('detecta por id', () => {
    expect(detectOptimizationMod(['jei', 'embeddium'])).toBe('embeddium');
    expect(detectOptimizationMod(['jei'])).toBeNull();
  });
  it('config de sodium e ida y vuelta', () => {
    const c = sodiumConfig('rubidium', { ...DEFAULT_SODIUM, leaves: 'FAST' });
    expect(c.file).toBe('rubidium-options.json');
    expect((c.content as any).performance.use_entity_culling).toBe(true);
    expect(readSodiumOpts(c.content)).toEqual({ ...DEFAULT_SODIUM, leaves: 'FAST' });
    expect(readSodiumOpts(undefined)).toEqual(DEFAULT_SODIUM);
  });
});

describe('applyLoaderVersions (respuesta tardía de versiones del loader)', () => {
  const list = [{ version: '47.4.12', recommended: false }, { version: '47.4.10', recommended: true }];
  const forge = (mc: string, version = '') => ({ ...newDraft('x'), minecraft: mc, loader: { type: 'forge' as const, version } });
  it('ignora la respuesta si la MC ya cambió', () => expect(applyLoaderVersions(forge('1.20.4'), 'forge', '1.20.1', list)).toBeNull());
  it('ignora la respuesta si el loader ya cambió', () => expect(applyLoaderVersions(forge('1.20.1'), 'fabric', '1.20.1', list)).toBeNull());
  it('conserva una versión ya válida', () => expect(applyLoaderVersions(forge('1.20.1', '47.4.12'), 'forge', '1.20.1', list)).toBeNull());
  it('preselecciona la recomendada', () => expect(applyLoaderVersions(forge('1.20.1'), 'forge', '1.20.1', list)?.loader).toEqual({ type: 'forge', version: '47.4.10' }));
});

describe('Proyectos de otros juegos', async () => {
  const { visibleSteps } = await import('../src/shared/wizard');
  const { newDraft } = await import('../src/shared/draft');
  const { parsePack } = await import('@lp/core/src/pack/schema');
  it('7 Days to Die tiene solo nombre y mods', () => {
    expect(visibleSteps({ ...newDraft('X'), game: '7dtd' } as any)).toEqual(['brand', 'mods']);
    expect(visibleSteps(newDraft('X'))).toContain('version');
  });
  it('el pack de otro juego no pide versión de Minecraft; el de Minecraft sí', () => {
    expect(parsePack({ ...newDraft('Serie'), game: '7dtd', steamAppId: 251570 }).game).toBe('7dtd');
    expect(() => parsePack({ ...newDraft('Serie') })).toThrow(/Minecraft/);
  });
});
