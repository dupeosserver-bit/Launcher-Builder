import { describe, it, expect } from 'vitest';
import { cloudPayload, draftFromCloud, mergeFiles, isBrandingPath } from '../../src/cloud/cloudDraft';

const sha = (c: string) => c.repeat(40);
const emb = { source: 'embedded' as const, file: 'mods/propio.jar', sha1: sha('a') };
const mr = { source: 'modrinth' as const, projectId: 'AANobbMI', versionId: 'v1', file: 'mods/sodium.jar', url: 'https://cdn.modrinth.com/x.jar', sha1: sha('b') };
const local = { schema: 1, id: 'serie', name: 'Serie', game: 'minecraft', packVersion: '1.0.0', minecraft: '1.21.8', loader: { type: 'fabric', version: '0.16.0' },
  memory: { minMb: 2048, maxMb: 4096 }, mods: [emb], resourcePacks: [], shaderPacks: [], options: { keybinds: { 'key.jump': 'key.keyboard.space' } },
  modConfigs: { a: 1 }, overrides: [{ path: 'config/x.toml', sha1: sha('c') }], launcherUi: { accentColor: '#e11d48' }, news: [] };

describe('proyecto completo en la nube', () => {
  it('el paquete lleva resumen, borrador editable y archivos', () => {
    const p = cloudPayload(local, { 'branding/logo.png': { sha1: sha('d'), size: 10 } });
    expect(p).toMatchObject({ v: 2, name: 'Serie', mods: 1, draft: { id: 'serie', minecraft: '1.21.8', mods: [emb] } });
    expect(p.draft).not.toHaveProperty('overrides'); expect(p.draft).not.toHaveProperty('options');
  });
  it('el celular cambia versión, loader, RAM, estilo y agrega un mod de Modrinth', () => {
    const cloud = { ...cloudPayload(local).draft, minecraft: '1.21.1', loader: { type: 'neoforge', version: '21.1.1' }, memory: { minMb: 2048, maxMb: 8192 },
      launcherUi: { accentColor: '#16a34a', logo: 'branding/logo.png' }, mods: [emb, mr] };
    const d = draftFromCloud(local, cloud)!;
    expect(d).toMatchObject({ minecraft: '1.21.1', loader: { type: 'neoforge' }, memory: { maxMb: 8192 }, launcherUi: { accentColor: '#16a34a' } });
    expect(d.mods).toEqual([emb, mr]);
    // Lo que solo existe en la PC no se toca.
    expect(d.id).toBe('serie'); expect(d.options).toEqual(local.options); expect(d.overrides).toEqual(local.overrides); expect(d.modConfigs).toEqual({ a: 1 });
  });
  it('un «embedded» que no está en la PC no se puede inventar desde la nube; sí se puede quitar', () => {
    expect(mergeFiles([emb], [{ ...emb, file: 'mods/otro.jar' }, mr])).toEqual([mr]);
    expect(mergeFiles([emb], [])).toEqual([]);
    expect(mergeFiles([emb], [{ source: 'modrinth', projectId: 'x' }])).toEqual([]);   // entrada rota: se ignora
  });
  it('datos inválidos o rutas fuera de branding/ no se aplican', () => {
    expect(draftFromCloud(local, { packVersion: 'uno' })).toBeNull();
    expect(draftFromCloud(local, { launcherUi: { accentColor: '#e11d48', logo: 'C:/Windows/x.png' } })).toBeNull();
    expect(draftFromCloud(local, { launcherUi: { accentColor: '#e11d48', logo: 'branding/../../x.png' } })).toBeNull();
    expect(draftFromCloud(local, null)).toBeNull();
    expect(isBrandingPath('branding/music/tema 1.mp3')).toBe(true); expect(isBrandingPath('mods/x.jar')).toBe(false);
  });
});
