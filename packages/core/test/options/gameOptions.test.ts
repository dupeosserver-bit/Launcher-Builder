import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { GAME_OPTIONS, mcAtLeast, optionsFor, readOption, writeOption } from '../../src/options/gameOptions';
import { setOptions, patchOptions, readOptions } from '../../src/options/applyOptions';

const def = (id: string) => GAME_OPTIONS.find(o => o.id === id)!;

describe('gameOptions', () => {
  it('compara versiones', () => {
    expect(mcAtLeast('1.20.1', '1.19')).toBe(true);
    expect(mcAtLeast('1.16', '1.16')).toBe(true);
    expect(mcAtLeast('1.12.2', '1.16')).toBe(false);
    expect(mcAtLeast('24w14a', '1.19')).toBe(true);
  });

  it('usa las claves y codificación de cada versión', () => {
    expect(writeOption(def('graphicsMode'), '2', '1.20.1')).toEqual(['graphicsMode', 2]);
    expect(writeOption(def('graphicsMode'), '1', '1.12.2')).toEqual(['fancyGraphics', true]);
    expect(writeOption(def('renderClouds'), 'fast', '1.20.1')).toEqual(['renderClouds', '"fast"']);
    expect(writeOption(def('renderClouds'), 'fast', '1.18.2')).toEqual(['renderClouds', 'fast']);
    expect(writeOption(def('fov'), 90, '1.20.1')).toEqual(['fov', 0.5]);
    expect(writeOption(def('mouseSensitivity'), 100, '1.20.1')).toEqual(['mouseSensitivity', 0.5]);
    expect(writeOption(def('maxFps'), 260, '1.20.1')).toEqual(['maxFps', 260]);
    expect(optionsFor('1.16.5').some(o => o.id === 'simulationDistance')).toBe(false);
  });

  it('lee options.txt y muestra los textos del juego', () => {
    const v = { fov: '0.0', gamma: '1.0', renderClouds: '"false"', fancyGraphics: 'false', enableVsync: 'true', maxFps: '260' };
    expect(readOption(def('fov'), v, '1.20.1')).toBe(70);
    expect(readOption(def('gamma'), v, '1.20.1')).toBe(100);
    expect(readOption(def('renderClouds'), v, '1.20.1')).toBe('false');
    expect(readOption(def('graphicsMode'), v, '1.12.2')).toBe('0');
    expect(readOption(def('enableVsync'), v, '1.20.1')).toBe(true);
    expect(readOption(def('particles'), v, '1.20.1')).toBeUndefined();
    const fps = def('maxFps'); if (fps.kind !== 'slider') throw 0;
    expect(fps.show(260)).toEqual({ k: 'mc.unlimited' });
    expect([fps.min, fps.max, fps.step]).toEqual([10, 260, 10]);
  });

  it('editar conserva el resto de options.txt', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-opt-'));
    fs.writeFileSync(path.join(dir, 'options.txt'), 'version:3465\nlang:es_es\nmaxFps:60\n');
    setOptions(dir, Object.fromEntries([writeOption(def('maxFps'), 140, '1.20.1')]));
    expect(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8')).toBe('version:3465\nlang:es_es\nmaxFps:140\n');
    patchOptions(dir, { maxFps: null, fov: 0.5, 'key_key.jump': 'key.keyboard.j' });
    expect(readOptions(dir)).toEqual({ version: '3465', lang: 'es_es', fov: '0.5', 'key_key.jump': 'key.keyboard.j' });
    expect(() => patchOptions(dir, { 'bad\nkey': 1 })).toThrow();
    expect(() => patchOptions(dir, { fov: '1\nmaxFps:5' })).toThrow();
    expect(() => patchOptions(dir, { 'key_key.jump': 'rm -rf' })).toThrow();
  });
});

describe('keyShown', () => {
  it('no enseña nombres internos de options.txt', async () => {
    const { keyShown } = await import('../../src/options/gameOptions');
    expect(keyShown('key.keyboard.left.shift')).toEqual({ k: 'txt.key.left', v: { key: 'Shift' } });
    expect(keyShown('key.keyboard.right.control')).toEqual({ k: 'txt.key.right', v: { key: 'Ctrl' } });
    expect(keyShown('key.keyboard.space')).toEqual({ k: 'txt.key.space' });
    expect(keyShown('key.mouse.left')).toEqual({ k: 'txt.mouse.left' });
    expect(keyShown('key.mouse.5')).toEqual({ k: 'txt.mouse.n', v: { n: '5' } });
    expect(['key.keyboard.e', 'key.keyboard.f5', 'key.keyboard.page.up', 'key.keyboard.keypad.1', 'key.keyboard.left.bracket', 'key.keyboard.caps.lock', 'key.keyboard.up']
      .map(keyShown)).toEqual(['E', 'F5', 'Page Up', 'Num 1', '[', 'Caps Lock', '↑']);
  });
});
