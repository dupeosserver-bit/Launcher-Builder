import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { isWeakGpu, isWeakPc, isHeavyPackName, heavyPackFiles, applyLowEnd, undoLowEnd, lowEndStep, gpusFromCim, parseGpuList } from '../../src/options/lowEnd';
import { parseOptions } from '../../src/options/optionsTxt';
import { parsePack } from '../../src/pack/schema';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'José lowend-'));
const rp = (file: string, heavy?: boolean) => ({ source: 'embedded', file: `resourcepacks/${file}`, sha1: 'a'.repeat(40), ...(heavy === undefined ? {} : { heavy }) });
const pack = (extra: object = {}) => parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.8', minecraft: '1.20.1',
  loader: { type: 'forge', version: '47.4.10' }, memory: { minMb: 1024, maxMb: 2048 },
  resourcePacks: [rp('FreshAnimations_v1.11.2_1.20+.zip'), rp('FA+Player-v1.1.zip'), rp('Better-Leaves-9.6.zip'),
    rp("Drigo 3D Lantern's x Punchy.zip"), rp('Low Shield.zip'), rp('§6Immersive§8_§6Interfaces§8.zip', true), rp('Just 3D Potions 1.2.zip', false)],
  ...extra });
const read = (d: string) => parseOptions(fs.readFileSync(path.join(d, 'options.txt'), 'utf8'));
const RP = '["vanilla","file/FreshAnimations_v1.11.2_1.20+.zip","file/FA+Player-v1.1.zip","file/Better-Leaves-9.6.zip","file/Drigo 3D Lantern\\u0027s x Punchy.zip","file/Low Shield.zip","file/§6Immersive§8_§6Interfaces§8.zip","file/Just 3D Potions 1.2.zip"]';

describe('GPU débil', () => {
  it('reconoce las débiles por nombre', () => {
    for (const n of ['NVIDIA GeForce GT 710', 'NVIDIA GeForce GT 730', 'NVIDIA GeForce GT 1030', 'Intel(R) HD Graphics 620',
      'Intel(R) UHD Graphics 630', 'AMD Radeon(TM) Vega 8 Graphics', 'AMD Radeon(TM) R5 Graphics', 'NVIDIA GeForce 210', 'AMD Radeon HD 6450'])
      expect(isWeakGpu({ name: n }), n).toBe(true);
    for (const n of ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce GTX 1650', 'AMD Radeon RX 580', 'Intel(R) Arc(TM) A750 Graphics'])
      expect(isWeakGpu({ name: n, vramMb: 4096 }), n).toBe(false);
  });
  it('poca VRAM cuenta como débil (si se conoce)', () => {
    expect(isWeakGpu({ name: 'Tarjeta rara X', vramMb: 1024 })).toBe(true);
    expect(isWeakGpu({ name: 'Tarjeta rara X', vramMb: 4096 })).toBe(false);
    expect(isWeakGpu({ name: 'Tarjeta rara X' })).toBe(false);
  });
  it('PC débil solo si TODAS las tarjetas reales lo son (laptop con integrada + dedicada no)', () => {
    expect(isWeakPc([{ name: 'NVIDIA GeForce GT 710', vramMb: 2048 }, { name: 'Microsoft Basic Display Adapter' }])).toBe(true);
    expect(isWeakPc([{ name: 'Intel(R) UHD Graphics 630' }, { name: 'NVIDIA GeForce RTX 3060 Laptop GPU', vramMb: 6144 }])).toBe(false);
    expect(isWeakPc([])).toBe(false);
    expect(isWeakPc([{ name: 'Microsoft Basic Display Adapter' }])).toBe(false);
  });
});

describe('lectura de tarjetas', () => {
  it('Win32_VideoController (una o varias) y LP_FAKE_GPU', () => {
    expect(gpusFromCim({ Name: 'NVIDIA GeForce GT 710', AdapterRAM: 1073741824 })).toEqual([{ name: 'NVIDIA GeForce GT 710', vramMb: 1024 }]);
    expect(gpusFromCim([{ Name: 'Intel(R) UHD Graphics 630', AdapterRAM: 0 }, { Name: null }, { Name: ' RTX ', AdapterRAM: 4293918720 }]))
      .toEqual([{ name: 'Intel(R) UHD Graphics 630' }, { name: 'RTX', vramMb: 4095 }]);
    expect(parseGpuList('NVIDIA GeForce GT 710|1024;Microsoft Basic Display Adapter')).toEqual([
      { name: 'NVIDIA GeForce GT 710', vramMb: 1024 }, { name: 'Microsoft Basic Display Adapter' }]);
  });
});

describe('packs pesados', () => {
  it('por defecto: Fresh Animations / FA+ / 3D / Better Leaves; lo que marque el creador manda', () => {
    expect(isHeavyPackName('FreshAnimations_v1.11.2_1.20+.zip')).toBe(true);
    expect(isHeavyPackName('-1.21.2 Fresh Moves v3.1 (With Animated Eyes).zip')).toBe(true);
    expect(isHeavyPackName('Low Shield.zip')).toBe(false);
    expect(heavyPackFiles(pack())).toEqual(['FreshAnimations_v1.11.2_1.20+.zip', 'FA+Player-v1.1.zip', 'Better-Leaves-9.6.zip',
      "Drigo 3D Lantern's x Punchy.zip", '§6Immersive§8_§6Interfaces§8.zip']);
  });
});

describe('modo Baja', () => {
  const setup = () => {
    const d = dir();
    fs.writeFileSync(path.join(d, 'options.txt'), `version:3465\nrenderDistance:10\ngraphicsMode:1\nkey_key.casinomx.ayuda:key.keyboard.j\nresourcePacks:${RP}\nincompatibleResourcePacks:["file/Drigo 3D Lantern\\u0027s x Punchy.zip"]\n`);
    fs.mkdirSync(path.join(d, 'config'));
    fs.writeFileSync(path.join(d, 'config', 'DistantHorizons.toml'), '[client]\n\t[client.advanced.debugging]\n\t\trendererMode = "DEFAULT"\n');
    fs.writeFileSync(path.join(d, 'config', 'oculus.properties'), 'shaderPack=Comp.zip\nenableShaders=true\n');
    return d;
  };
  it('aplica la gama Baja, quita los packs pesados (en el mismo orden), apaga Distant Horizons y shaders', () => {
    const d = setup(); applyLowEnd(d, pack(), null);
    const m = read(d);
    expect(m.get('renderDistance')).toBe('6'); expect(m.get('simulationDistance')).toBe('5'); expect(m.get('graphicsMode')).toBe('0');
    expect(m.get('particles')).toBe('2'); expect(m.get('renderClouds')).toBe('"false"'); expect(m.get('entityShadows')).toBe('false');
    expect(m.get('biomeBlendRadius')).toBe('0');
    expect(JSON.parse(m.get('resourcePacks')!)).toEqual(['vanilla', 'file/Low Shield.zip', 'file/Just 3D Potions 1.2.zip']);
    expect(JSON.parse(m.get('incompatibleResourcePacks')!)).toEqual([]);
    expect(m.get('key_key.casinomx.ayuda')).toBe('key.keyboard.j'); expect(m.get('version')).toBe('3465');
    expect(fs.readFileSync(path.join(d, 'config', 'DistantHorizons.toml'), 'utf8')).toContain('rendererMode = "DISABLED"');
    expect(fs.readFileSync(path.join(d, 'config', 'oculus.properties'), 'utf8')).toContain('enableShaders=false');
  });
  it('undoLowEnd deja todo como estaba antes del modo Baja', () => {
    const d = setup(); const before = fs.readFileSync(path.join(d, 'options.txt'), 'utf8');
    applyLowEnd(d, pack(), null); applyLowEnd(d, pack(), null);   // dos veces: el respaldo es el de antes de la primera
    undoLowEnd(d);
    expect(read(d)).toEqual(parseOptions(before));
    expect(fs.readFileSync(path.join(d, 'config', 'DistantHorizons.toml'), 'utf8')).toContain('rendererMode = "DEFAULT"');
    expect(fs.readFileSync(path.join(d, 'config', 'oculus.properties'), 'utf8')).toContain('enableShaders=true');
    expect(fs.existsSync(path.join(d, '.lp-lowend.json'))).toBe(false);
  });
  it('sin Distant Horizons ni Oculus no crea sus archivos', () => {
    const d = dir(); fs.writeFileSync(path.join(d, 'options.txt'), 'version:3465\n'); applyLowEnd(d, pack(), null);
    expect(fs.existsSync(path.join(d, 'config', 'DistantHorizons.toml'))).toBe(false);
    expect(fs.existsSync(path.join(d, 'config', 'oculus.properties'))).toBe(false);
  });
});

describe('lowEndStep (qué hace el launcher al jugar)', () => {
  const weak = [{ name: 'NVIDIA GeForce GT 710', vramMb: 1024 }]; const strong = [{ name: 'NVIDIA GeForce RTX 3060', vramMb: 6144 }];
  it('primera vez con PC débil: lo activa, lo aplica y avisa', () => {
    const r = lowEndStep({}, pack(), () => weak);
    expect(r).toMatchObject({ apply: true, notice: true, lowEnd: { on: true, detected: true, gpu: 'NVIDIA GeForce GT 710', applied: '1.8' } });
  });
  it('primera vez con PC buena: no hace nada (y no vuelve a detectar)', () => {
    const r = lowEndStep({}, pack(), () => strong);
    expect(r).toMatchObject({ apply: false, notice: false, lowEnd: { on: false, detected: false } });
    expect(lowEndStep({ lowEnd: r.lowEnd }, pack(), () => { throw new Error('no debe detectar'); }).apply).toBe(false);
  });
  it('el creador lo apagó: no detecta', () => {
    const r = lowEndStep({}, pack({ performance: { autoLowEnd: false } }), () => weak);
    expect(r.apply).toBe(false); expect(r.lowEnd).toBeUndefined();
  });
  it('ya activo: se reaplica solo cuando cambió la versión del pack', () => {
    expect(lowEndStep({ lowEnd: { on: true, detected: true, applied: '1.8' } }, pack(), () => weak).apply).toBe(false);
    expect(lowEndStep({ lowEnd: { on: true, detected: true, applied: '1.7' } }, pack(), () => weak)).toMatchObject({ apply: true, notice: false });
    expect(lowEndStep({ lowEnd: { on: false, detected: true } }, pack(), () => weak).apply).toBe(false);
  });
  it('si la detección falla no se rompe el juego', () => {
    const r = lowEndStep({}, pack(), () => { throw new Error('sin GPU'); });
    expect(r.apply).toBe(false); expect(r.lowEnd).toMatchObject({ on: false, detected: false });
  });
});
