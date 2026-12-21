import { it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { InstanceStore } from '../src/main/instances';
import { addRemote, searchRemote, linkInstance, type Clients } from '../src/main/sources';
import type { Candidate } from '@lp/core/src/sources/types';

const cand = (id: string, deps: Candidate['deps'] = []): Candidate => ({ source: 'modrinth', projectId: id, title: id.toUpperCase(), deps,
  entry: { source: 'modrinth', projectId: id, versionId: 'v' + id, file: `mods/${id}.jar`, url: `https://cdn.modrinth.com/${id}.jar`, sha1: id.repeat(40).slice(0, 40) } });
const clients = (): Clients & { targets: any[] } => {
  const targets: any[] = [];
  return { targets,
    modrinth: { search: async (_q, t) => { targets.push(t); return []; },
      best: async (id, t) => { targets.push(t); return ({ a: cand('a', [{ projectId: 'b', type: 'required' }]), b: cand('b') } as any)[id] ?? null; },
      versionCandidate: async () => null, versions: async () => [], details: async () => { throw new Error('sin detalles'); } },
    curseforge: () => { throw new Error('Falta la key de CurseForge: añádela en Ajustes.'); } };
};
const store = () => new InstanceStore(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-src-')));

it('addRemote añade el mod y su dependencia; repetir avisa de duplicado', async () => {
  const s = store(); const id = s.create('X');
  s.save(id, { ...s.load(id).draft, minecraft: '1.20.1', loader: { type: 'fabric', version: '0.15.11' } });
  const c = clients();
  const r = await addRemote(s, id, 'mods', 'modrinth', 'a', c);
  expect(r.added).toEqual(['A', 'B']); expect(r.draft.mods.map(m => m.file)).toEqual(['mods/a.jar', 'mods/b.jar']);
  expect(s.load(id).draft.mods).toHaveLength(2);
  expect(c.targets[0]).toEqual({ minecraft: '1.20.1', loader: 'fabric', kind: 'mods' });
  const again = await addRemote(s, id, 'mods', 'modrinth', 'a', c);
  expect(again.added).toEqual([]); expect(again.warnings[0]).toMatch(/ya está/);
});

it('sin versión de Minecraft o sin key de CurseForge → error claro', async () => {
  const s = store(); const id = s.create('X');
  await expect(addRemote(s, id, 'mods', 'modrinth', 'a', clients())).rejects.toThrow(/versión de Minecraft/);
  s.save(id, { ...s.load(id).draft, minecraft: '1.20.1' });
  await expect(searchRemote(s, id, 'resourcepacks', 'curseforge', 'x', 0, clients())).rejects.toThrow(/key de CurseForge/);
});

it('addEntries encamina por carpeta y sustituye la misma ruta', () => {
  const s = store(); const id = s.create('X');
  s.addEntries(id, [cand('a').entry, { ...cand('r').entry, file: 'resourcepacks/r.zip' }]);
  const d = s.addEntries(id, [{ ...cand('a').entry, versionId: 'nueva' } as any]);
  expect(d.mods).toHaveLength(1); expect((d.mods[0] as any).versionId).toBe('nueva'); expect(d.resourcePacks.map(f => f.file)).toEqual(['resourcepacks/r.zip']);
});

it('linkInstance guarda los ids de la otra página y avisa si un mod nuevo parece el mismo', async () => {
  const s = store(); const id = s.create('X');
  const cfApple = { source: 'curseforge' as const, projectId: 248787, fileId: 1, file: 'mods/appleskin-cf.jar', url: 'https://edge.forgecdn.net/a.jar', sha1: 'c'.repeat(40) };
  const mrOther = { source: 'modrinth' as const, projectId: 'otro', versionId: 'v', file: 'mods/appleskin-fork.jar', url: 'https://cdn.modrinth.com/b.jar', sha1: 'd'.repeat(40) };
  s.save(id, { ...s.load(id).draft, minecraft: '1.20.1', name: 'Mío', mods: [cfApple, mrOther] });
  const AdmZip = (await import('adm-zip')).default; const z = new AdmZip(); z.addFile('fabric.mod.json', Buffer.from('{"id":"appleskin"}'));
  const r = await linkInstance(s, id, {
    bytes: async () => new Uint8Array(z.toBuffer()),
    modrinthBySha1: async h => (h.includes('c'.repeat(40)) ? { ['c'.repeat(40)]: { projectId: 'EsAfCjCV' } } : {}),
    curseforgeByFingerprint: async () => new Map(),
  }, ['mods/appleskin-fork.jar']);
  expect(r.updates['mods/appleskin-cf.jar']).toEqual({ links: { modrinth: 'EsAfCjCV', curseforge: 248787 }, modIds: ['appleskin'] });
  expect(s.load(id).draft.mods[0].links).toEqual({ modrinth: 'EsAfCjCV', curseforge: 248787 });
  expect(s.load(id).draft.name).toBe('Mío');
  expect(r.similar).toEqual([{ file: 'mods/appleskin-fork.jar', other: 'appleskin-cf.jar', modId: 'appleskin' }]);
});
