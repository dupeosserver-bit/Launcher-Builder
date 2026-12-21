import { describe, it, expect } from 'vitest';
import { forgeVersions, neoforgeVersions, fabricVersions, neoforgeArtifact, neoforgeVersionsUrl, loaderTooOld } from '../../src/versions/recommend';

describe('recomendaciones', () => {
  it('forge: marca recommended y ordena de más nueva a más vieja', () => {
    const r = forgeVersions({ '1.20.1-recommended': '47.2.0', '1.20.1-latest': '47.3.0' },
      ['1.20.1-47.1.0', '1.20.1-47.3.0', '1.20.1-47.2.0'], '1.20.1');
    expect(r.map(v => v.version)).toEqual(['47.3.0', '47.2.0', '47.1.0']);
    expect(r.find(v => v.recommended)!.version).toBe('47.2.0');
  });
  it('forge: sin recommended, recomienda latest', () => {
    expect(forgeVersions({ '1.21-latest': '51.0.3' }, ['1.21-51.0.3'], '1.21')[0])
      .toEqual({ version: '51.0.3', recommended: true, stable: true });
  });
  it('neoforge: filtra por MC y recomienda la estable más nueva', () => {
    const r = neoforgeVersions(['20.4.200', '21.1.5', '21.1.10', '21.1.11-beta', '21.0.1'], '1.21.1');
    expect(r.map(v => v.version)).toEqual(['21.1.11-beta', '21.1.10', '21.1.5']);
    expect(r.find(v => v.recommended)!.version).toBe('21.1.10');
  });
  it('neoforge: MC 1.21 usa prefijo 21.0.', () => {
    expect(neoforgeVersions(['21.0.1', '21.1.5'], '1.21').map(v => v.version)).toEqual(['21.0.1']);
  });
  it('neoforge: versiones de MC por año (26.3) usan el mismo prefijo', () => {
    const r = neoforgeVersions(['21.1.5', '26.3.0.76', '26.3.0.77', '26.30.0.1'], '26.3');
    expect(r.map(v => v.version)).toEqual(['26.3.0.77', '26.3.0.76']);
    expect(r[0].recommended).toBe(true);
  });
  it('forge viejo: reconoce la recomendada aunque lleve «-1.7.10» al final', () => {
    const r = forgeVersions({ '1.7.10-recommended': '10.13.4.1614' }, ['1.7.10-10.13.4.1566-1.7.10', '1.7.10-10.13.4.1614-1.7.10'], '1.7.10');
    expect(r.find(v => v.recommended)!.version).toBe('10.13.4.1614-1.7.10');
  });
  it('neoforge 1.20.1: usa la lista de net.neoforged:forge y descarta la entrada suelta 47.1.82', () => {
    const r = neoforgeVersions(['1.20.1-47.1.5', '1.20.1-47.1.106', '1.20.1-47.1.99', '47.1.82'], '1.20.1');
    expect(r.map(v => v.version)).toEqual(['47.1.106', '47.1.99', '47.1.5']);
    expect(r[0].recommended).toBe(true);
    expect(neoforgeVersionsUrl('1.20.1')).toMatch(/net\/neoforged\/forge$/);
    expect(neoforgeVersionsUrl('1.20.2')).toMatch(/net\/neoforged\/neoforge$/);
  });
  it('neoforge: artefacto del instalador según la versión de Minecraft', () => {
    expect(neoforgeArtifact('1.20.1', '47.1.106')).toEqual({ project: 'forge', version: '1.20.1-47.1.106' });
    expect(neoforgeArtifact('1.20.1', '1.20.1-47.1.106')).toEqual({ project: 'forge', version: '1.20.1-47.1.106' });
    expect(neoforgeArtifact('1.21.1', '21.1.77')).toEqual({ project: 'neoforge', version: '21.1.77' });
  });
  it('loaderTooOld: NeoForge antes de 1.20.1 y Fabric antes de 1.14', () => {
    expect(loaderTooOld('neoforge', '1.20')).toBe(true);
    expect(loaderTooOld('neoforge', '1.19.2')).toBe(true);
    expect(loaderTooOld('neoforge', '1.20.1')).toBe(false);
    expect(loaderTooOld('neoforge', '1.21.4')).toBe(false);
    expect(loaderTooOld('neoforge', '26.1')).toBe(false);
    expect(loaderTooOld('fabric', '1.13.2')).toBe(true);
    expect(loaderTooOld('fabric', '1.14')).toBe(false);
    expect(loaderTooOld('forge', '1.7.10')).toBe(false);
  });
  it('fabric: recomienda el primer estable', () => {
    const r = fabricVersions([{ loader: { version: '0.16.1-beta', stable: false } },
      { loader: { version: '0.16.0', stable: true } }, { loader: { version: '0.15.11', stable: true } }]);
    expect(r.find(v => v.recommended)!.version).toBe('0.16.0');
    expect(r).toHaveLength(3);
  });
});
