// Bedrock: los add-ons se «activaban» (se abría el .mcpack) pero no aparecían en el mundo. Ahora se ponen en el mundo.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { analyze, applyToWorld, installedUuids, listWorlds, needsBeta, packKind, parseManifest, readPacks } from '../src/main/bedrock';

const RP = 'aaaaaaaa-0000-4000-8000-000000000001'; const BP = 'bbbbbbbb-0000-4000-8000-000000000002';
const man = (name: string, uuid: string, type: string, extra: any = {}) => JSON.stringify({ format_version: 2,
  header: { name, uuid, version: [1, 2, 3], min_engine_version: [1, 20, 0], ...(extra.header ?? {}) },
  modules: [{ type, uuid: uuid.replace(/.$/, '9'), version: [1, 0, 0] }], ...(extra.deps ? { dependencies: extra.deps } : {}) });
function addon(dir: string, name: string, parts: Record<string, string>) {
  const z = new AdmZip(); for (const [k, v] of Object.entries(parts)) z.addFile(k, Buffer.from(v)); const f = path.join(dir, name); z.writeZip(f); return f;
}
function fakeMojang(root: string) {
  const mojang = path.join(root, 'Minecraft Bedrock', 'Users', '123', 'games', 'com.mojang');
  const w = path.join(mojang, 'minecraftWorlds', 'abc=');
  fs.mkdirSync(w, { recursive: true }); fs.writeFileSync(path.join(w, 'level.dat'), 'x'); fs.writeFileSync(path.join(w, 'levelname.txt'), 'Mi mundo');
  fs.writeFileSync(path.join(w, 'world_behavior_packs.json'), '[]');
  fs.writeFileSync(path.join(w, 'world_resource_packs.json'), '[\n\t{\n\t\t"pack_id" : "cccccccc-0000-4000-8000-000000000003",\n\t\t"version" : [ 1, 0, 0 ]\n\t}\n]');
  return { mojang, w };
}

describe('manifest de Bedrock', () => {
  it('lee BOM, comentarios y comas de más; tipo de pack; API Beta', () => {
    const m = parseManifest('\uFEFF{ // hola\n "header": { "name": "a // b", "uuid": "x" }, }');
    expect(m.header.name).toBe('a // b');
    expect(packKind([{ type: 'resources' }])).toBe('rp'); expect(packKind([{ type: 'data' }])).toBe('bp'); expect(packKind([{ type: 'script' }])).toBe('bp');
    expect(needsBeta({ dependencies: [{ module_name: '@minecraft/server', version: '1.9.0-beta' }] })).toBe(true);
    expect(needsBeta({ header: { description: '§gEnable: §cBeta APIs' } })).toBe(true);   // como «Pick up & Carry» en la PC de Yahir
    expect(needsBeta({ header: { description: 'Muebles' } })).toBe(false);
  });
});

describe('analizar y activar en un mundo', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-bedrock-'));
  it('solo RP (el caso real): avisa que falta el BP', () => {
    const f = addon(root, 'Furniture RP.mcpack', { 'manifest.json': man('Modern Furniture RP', RP, 'resources') });
    const a = analyze(readPacks(f));
    expect(a.missingParts).toEqual([{ name: 'Modern Furniture RP', need: 'bp' }]);
  });
  it('.mcaddon con las dos partes (y .mcpack metidos dentro) + dependencia que falta', () => {
    const inner = new AdmZip(); inner.addFile('manifest.json', Buffer.from(man('Carry RP', RP, 'resources')));
    const f = addon(root, 'carry.mcaddon', { 'Carry RP.mcpack': '', 'BP/manifest.json': man('Carry BP', BP, 'script',
      { deps: [{ uuid: RP, version: [1, 2, 3] }, { module_name: '@minecraft/server', version: '1.10.0-beta' }, { uuid: 'dddddddd-0000-4000-8000-000000000004', version: [1, 0, 0] }] }) });
    const z = new AdmZip(f); z.deleteFile('Carry RP.mcpack'); z.addFile('Carry RP.mcpack', inner.toBuffer()); z.writeZip(f);
    const packs = readPacks(f);
    expect(packs.map(p => p.kind).sort()).toEqual(['bp', 'rp']);
    const a = analyze(packs);
    expect(a.missingParts).toEqual([]); expect(a.beta).toEqual(['Carry BP']);
    expect(a.unmetDeps.map(d => d.uuid)).toEqual(['dddddddd-0000-4000-8000-000000000004']);
    expect(analyze(packs, new Set(['dddddddd-0000-4000-8000-000000000004'])).unmetDeps).toEqual([]);
  });
  it('pone los packs en el mundo: carpetas, world_*_packs.json y copia de antes', () => {
    const { mojang, w } = fakeMojang(fs.mkdtempSync(path.join(root, 'm-')));
    const f = addon(root, 'ok.mcaddon', { 'RP/manifest.json': man('Muebles RP', RP, 'resources'), 'RP/textures/a.png': 'png',
      'BP/manifest.json': man('Muebles BP', BP, 'data'), 'BP/entities/x.json': '{}', 'BP/../../fuera.txt': 'mal' });
    const worlds = listWorlds([mojang]); expect(worlds.map(x => x.name)).toEqual(['Mi mundo']);
    const r = applyToWorld(readPacks(f), worlds[0]);
    expect(r.added.sort()).toEqual(['Muebles BP', 'Muebles RP']);
    expect(JSON.parse(fs.readFileSync(path.join(w, 'world_behavior_packs.json'), 'utf8'))).toEqual([{ pack_id: BP, version: [1, 2, 3] }]);
    const rps = JSON.parse(fs.readFileSync(path.join(w, 'world_resource_packs.json'), 'utf8'));
    expect(rps.map((x: any) => x.pack_id)).toEqual([RP, 'cccccccc-0000-4000-8000-000000000003']);   // lo que ya tenía el mundo se queda
    expect(fs.existsSync(path.join(w, 'world_resource_packs.json.lb-antes'))).toBe(true);
    expect(fs.readFileSync(path.join(mojang, 'behavior_packs', 'Muebles BP', 'entities', 'x.json'), 'utf8')).toBe('{}');
    expect(fs.existsSync(path.join(mojang, 'resource_packs', 'Muebles RP', 'textures', 'a.png'))).toBe(true);
    expect(fs.existsSync(path.join(mojang, 'fuera.txt'))).toBe(false);
    expect(installedUuids([mojang]).has(BP)).toBe(true);
    // Otra vez: no se duplica ni crea «Muebles BP 2».
    const r2 = applyToWorld(readPacks(f), worlds[0]);
    expect(r2.already.sort()).toEqual(['Muebles BP', 'Muebles RP']);
    expect(fs.readdirSync(path.join(mojang, 'behavior_packs'))).toEqual(['Muebles BP']);
    expect(JSON.parse(fs.readFileSync(path.join(w, 'world_behavior_packs.json'), 'utf8'))).toHaveLength(1);
  });
  it('un «mundo» fuera de minecraftWorlds se rechaza', () => {
    const { mojang } = fakeMojang(fs.mkdtempSync(path.join(root, 'x-')));
    expect(() => applyToWorld([], { id: 'x', name: 'x', dir: path.join(root, 'otro'), mojang })).toThrow('bedrock.badWorld');
  });
});
