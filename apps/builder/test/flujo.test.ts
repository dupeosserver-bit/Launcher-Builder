// Flujo del asistente: quitar dependencias sin uso, avance y NeoForge sin versión (reseñas 2026-11-12).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { unusedDeps, claimDeps, newDraft } from '../src/shared/draft';
import { progressPct, initialVisited, validateStep } from '../src/shared/wizard';
import { InstanceStore } from '../src/main/instances';
import { addRemote, planRemote, type Clients } from '../src/main/sources';
import type { Candidate } from '@lp/core/src/sources/types';

const cand = (id: string, deps: string[] = []): Candidate => ({ source: 'modrinth', projectId: id, title: id, deps: deps.map(projectId => ({ projectId, type: 'required' as const })),
  entry: { source: 'modrinth', projectId: id, versionId: 'v' + id, file: `mods/${id}.jar`, url: `https://cdn.modrinth.com/${id}.jar`, sha1: id.padEnd(40, '0').slice(0, 40) } });
// Mod Menu trae Fabric API y Placeholder; Sodium también usa Fabric API.
const ALL: Record<string, Candidate> = { modmenu: cand('modmenu', ['fabricapi', 'placeholder']), sodium: cand('sodium', ['fabricapi']), fabricapi: cand('fabricapi'), placeholder: cand('placeholder') };
const clients = (): Clients => ({
  modrinth: { search: async () => [], best: async id => ALL[id] ?? null, versionCandidate: async () => null, versions: async () => [], details: async () => ({ body: '', format: 'markdown', links: [] }) },
  curseforge: () => { throw new Error('sin key'); } });
const fabricStore = () => {
  const s = new InstanceStore(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-flujo-'))); const id = s.create('X');
  s.save(id, { ...s.load(id).draft, minecraft: '1.21.1', loader: { type: 'fabric', version: '0.16.0' } }); return { s, id };
};

describe('quitar un mod y sus dependencias sin uso', () => {
  it('las dependencias recuerdan qué mod las trajo; una compartida cuenta a los dos', async () => {
    const { s, id } = fabricStore();
    await addRemote(s, id, 'mods', 'modrinth', 'modmenu', clients());
    const d = (await addRemote(s, id, 'mods', 'modrinth', 'sodium', clients())).draft;
    const by = Object.fromEntries(d.mods.map(m => [m.file, m.depOf]));
    expect(by).toEqual({ 'mods/modmenu.jar': undefined, 'mods/fabricapi.jar': ['mods/modmenu.jar', 'mods/sodium.jar'],
      'mods/placeholder.jar': ['mods/modmenu.jar'], 'mods/sodium.jar': undefined });
    // persona02: al quitar Mod Menu quedaba «placeholder» huérfano. Fabric API sigue (la usa Sodium).
    expect(unusedDeps(d.mods, ['mods/modmenu.jar'])).toEqual(['mods/placeholder.jar']);
    expect(unusedDeps(d.mods, ['mods/modmenu.jar', 'mods/sodium.jar']).sort()).toEqual(['mods/fabricapi.jar', 'mods/placeholder.jar']);
  });
  it('quitar el mod lo borra como dueño; si se deja la dependencia, no se vuelve a proponer', async () => {
    const { s, id } = fabricStore();
    await addRemote(s, id, 'mods', 'modrinth', 'modmenu', clients());
    const d = s.removeFile(id, 'mods', 'mods/modmenu.jar');
    expect(d.mods.find(m => m.file === 'mods/placeholder.jar')?.depOf).toEqual([]);
    expect(unusedDeps(d.mods, ['mods/sodium.jar'])).toEqual([]);
  });
  it('en cadena y sin tocar lo que eligió el creador', () => {
    const mods = [{ file: 'a' }, { file: 'b', depOf: ['a'] }, { file: 'c', depOf: ['b'] }, { file: 'd' }];
    expect(unusedDeps(mods, ['a'])).toEqual(['b', 'c']);
    expect(unusedDeps(mods, ['d'])).toEqual([]);
  });
  it('elegir a mano un mod que era dependencia hace que deje de serlo', () => {
    const mods = [{ file: 'x', depOf: ['a'] }];
    expect(claimDeps(mods, undefined, [{ file: 'x', picked: true }])).toEqual([{ file: 'x' }]);
    expect(claimDeps(mods, 'b', [{ file: 'x', picked: false }])).toEqual([{ file: 'x', depOf: ['a', 'b'] }]);
  });
  it('«Revisar» muestra el mod con sus dependencias sin tocar el pack', async () => {
    const { s, id } = fabricStore();
    expect(await planRemote(s, id, 'mods', 'modrinth', 'modmenu', clients())).toMatchObject({ titles: ['modmenu', 'fabricapi', 'placeholder'] });
    expect(s.load(id).draft.mods).toEqual([]);
  });
});

describe('avance del asistente', () => {
  it('paso 12 de 12 es 100 %', () => {
    expect(progressPct(11, 12)).toBe(100); expect(progressPct(0, 12)).toBe(8); expect(progressPct(3, 12, true)).toBe(100);
  });
  it('solo los pasos abiertos llevan palomita; proyectos de antes, hasta donde llegaron', () => {
    const steps = ['brand', 'style', 'layout', 'software', 'export'] as const;
    expect(initialVisited({ visited: ['software', 'export'], lastStep: 'export' }, [...steps])).toEqual(['software', 'export']);
    expect(initialVisited({ lastStep: 'layout' }, [...steps])).toEqual(['brand', 'style', 'layout']);
  });
  it('NeoForge en 1.19.2 pide cambiar de loader en vez de «elige una versión»', () => {
    const d = { ...newDraft('X'), minecraft: '1.19.2', loader: { type: 'neoforge' as const, version: '' } };
    expect(validateStep('version', d)).toEqual(['flujo.loaderTooOld']);
    expect(validateStep('version', { ...d, minecraft: '1.21.1' })).toEqual(['validate.loader']);
  });
});
