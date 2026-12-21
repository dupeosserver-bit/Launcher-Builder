import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { readModIds } from '../../src';

const jar = (files: Record<string, string>) => {
  const z = new AdmZip(); for (const [n, c] of Object.entries(files)) z.addFile(n, Buffer.from(c));
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-jar-')), 'm.jar'); z.writeZip(p); return p;
};

it('fabric.mod.json', () => expect(readModIds(jar({ 'fabric.mod.json': '{"id":"sodium","version":"1"}' }))).toEqual(['sodium']));
it('mods.toml con varios mods', () => expect(readModIds(jar({ 'META-INF/mods.toml': '[[mods]]\nmodId="embeddium"\n[[mods]]\n  modId = "other"' }))).toEqual(['embeddium', 'other']));
it('neoforge.mods.toml', () => expect(readModIds(jar({ 'META-INF/neoforge.mods.toml': "[[mods]]\nmodId='rubidium'" }))).toEqual(['rubidium']));
it('archivo que no es zip → []', () => { const p = path.join(os.tmpdir(), 'lp-bad.jar'); fs.writeFileSync(p, 'x'); expect(readModIds(p)).toEqual([]); });

import { readModKeys } from '../../src/mods/modKeys';
import AdmZipK from 'adm-zip';
import osK from 'node:os'; import pathK from 'node:path'; import fsK from 'node:fs';
describe('readModKeys', () => {
  it('lee las teclas de las traducciones del mod', () => {
    const z = new AdmZipK();
    z.addFile('assets/xaero/lang/en_us.json', Buffer.from(JSON.stringify({ 'key.xaero.map': 'Open map', 'key.categories.xaero': 'Xaero', 'gui.x': 'y' })));
    z.addFile('assets/xaero/lang/es_es.json', Buffer.from(JSON.stringify({ 'key.xaero.map': 'Abrir mapa' })));
    const jar = pathK.join(fsK.mkdtempSync(pathK.join(osK.tmpdir(), 'lp-mk-')), 'x.jar'); z.writeZip(jar);
    expect(readModKeys([jar, jar + '.missing'])).toEqual([{ key: 'key_key.xaero.map', label: 'Abrir mapa', mod: 'xaero' }]);
    expect(readModKeys([jar], 'en_us')[0].label).toBe('Open map');
  });
});
