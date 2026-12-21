import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { readModKeys } from '../../src/mods/modKeys';
import { guessModKey } from '../../src/mods/modKeyNames';

// .jar falso con traducciones en assets/<mod>/lang.
function jar(dir: string, mod: string, en: Record<string, string>, es?: Record<string, string>) {
  const z = new AdmZip(); z.addFile(`assets/${mod}/lang/en_us.json`, Buffer.from(JSON.stringify(en)));
  if (es) z.addFile(`assets/${mod}/lang/es_es.json`, Buffer.from(JSON.stringify(es)));
  const f = path.join(dir, `${mod}.jar`); z.writeZip(f); return f;
}

describe('Teclas de mods', () => {
  it('reconoce las que no empiezan por «key.» si están en options.txt (Xaero, Axiom)', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-keys-'));
    const x = jar(d, 'xaerominimap', { 'gui.xaero_enlarge_map': 'Enlarge Minimap', 'gui.xaero_some_text': 'No es tecla' }, { 'gui.xaero_enlarge_map': 'Agrandar minimapa' });
    const a = jar(d, 'axiom', { 'axiom.keybind.toggle_replace_mode': 'Toggle Replace Mode', 'key.axiom.open': 'Open Axiom' });
    const keys = readModKeys([x, a], 'es_es', ['key_gui.xaero_enlarge_map', 'key_axiom.keybind.toggle_replace_mode']);
    expect(keys).toContainEqual({ key: 'key_gui.xaero_enlarge_map', label: 'Agrandar minimapa', mod: 'xaerominimap' });
    expect(keys).toContainEqual({ key: 'key_axiom.keybind.toggle_replace_mode', label: 'Toggle Replace Mode', mod: 'axiom' });
    expect(keys).toContainEqual({ key: 'key_key.axiom.open', label: 'Open Axiom', mod: 'axiom' });
    expect(keys.some(k => k.key === 'key_gui.xaero_some_text')).toBe(false);   // textos que no son teclas no entran
  });
  it('sin traducción: nombre legible y mod probable', () => {
    expect(guessModKey('key_gui.xaero_enlarge_map')).toEqual({ key: 'key_gui.xaero_enlarge_map', label: 'Enlarge map', mod: 'xaero' });
    expect(guessModKey('key_axiom.keybind.toggle_replace_mode')).toMatchObject({ label: 'Toggle replace mode', mod: 'axiom' });
    expect(guessModKey('key_key.journeymap.fullscreen')).toMatchObject({ label: 'Fullscreen', mod: 'journeymap' });
  });
});
