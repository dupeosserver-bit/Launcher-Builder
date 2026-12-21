import { it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { applyTier, shouldApplyTier, loadPrefs, savePrefs } from '../../src/options/tier';

it('applyTier escribe options.txt sin borrar otras claves y fusiona la config de Sodium', () => {
  const g = fs.mkdtempSync(path.join(os.tmpdir(), 'tier-'));
  fs.writeFileSync(path.join(g, 'options.txt'), 'key_key.jump:key.keyboard.space\nrenderDistance:20\n');
  fs.mkdirSync(path.join(g, 'config'));
  fs.writeFileSync(path.join(g, 'config', 'sodium-options.json'), JSON.stringify({ quality: { cloud_quality: 'FAST' }, notifications: { x: 1 } }));
  applyTier(g, 'low', 'sodium');
  const txt = fs.readFileSync(path.join(g, 'options.txt'), 'utf8');
  expect(txt).toContain('key_key.jump:key.keyboard.space'); expect(txt).toContain('renderDistance:6'); expect(txt).toContain('renderClouds:"false"');
  const j = JSON.parse(fs.readFileSync(path.join(g, 'config', 'sodium-options.json'), 'utf8'));
  expect(j.quality).toEqual({ cloud_quality: 'FAST', weather_quality: 'FAST', leaves_quality: 'FAST' });
  expect(j.notifications).toEqual({ x: 1 });
  applyTier(g, 'high', null);
  expect(fs.readFileSync(path.join(g, 'options.txt'), 'utf8')).toContain('renderDistance:16');
});

it('shouldApplyTier: al elegir, al cambiar de gama y tras actualizar el pack', () => {
  expect(shouldApplyTier({}, '1.0.0')).toBe(false);
  expect(shouldApplyTier({ tier: 'low' }, '1.0.0')).toBe(true);
  expect(shouldApplyTier({ tier: 'low', applied: { tier: 'low', packVersion: '1.0.0' } }, '1.0.0')).toBe(false);
  expect(shouldApplyTier({ tier: 'high', applied: { tier: 'low', packVersion: '1.0.0' } }, '1.0.0')).toBe(true);
  expect(shouldApplyTier({ tier: 'low', applied: { tier: 'low', packVersion: '1.0.0' } }, '1.0.1')).toBe(true);
});

it('prefs: ida y vuelta; archivo ausente o roto → {}', () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'prefs-'));
  expect(loadPrefs(r)).toEqual({});
  savePrefs(r, { tier: 'medium' }); expect(loadPrefs(r)).toEqual({ tier: 'medium' });
  fs.writeFileSync(path.join(r, 'player.json'), '{roto'); expect(loadPrefs(r)).toEqual({});
});
