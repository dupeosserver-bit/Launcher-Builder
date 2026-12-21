// 0.2.23 — «Actualizar desde modpack…»: qué se reemplaza y qué se conserva del proyecto.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import AdmZip from 'adm-zip';
import { InstanceStore } from '../src/main/instances';
import { importModpack, type ImportDeps } from '../src/main/importer';
import { planModpackUpdate, applyModpackUpdate, undoModpackUpdate, cancelModpackUpdate, mergeModpackDraft, summarizeUpdate, contentKey, scratchDir } from '../src/main/modpackUpdate';
import { newDraft, type Draft } from '../src/shared/draft';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const sha = (c: string) => c.repeat(40);
const mrpack = (name: string, index: object, files: Record<string, string>) => {
  const z = new AdmZip(); z.addFile('modrinth.index.json', Buffer.from(JSON.stringify(index)));
  for (const [k, v] of Object.entries(files)) z.addFile(k, Buffer.from(v));
  const f = path.join(tmp('lp-upd-zip-'), name); z.writeZip(f); return f;
};
const mf = (p: string, h: string, host = 'cdn.modrinth.com') => ({ path: p, hashes: { sha1: h }, downloads: [`https://${host}/${p}`], fileSize: 1 });
// Modrinth conoce sodium, lithium e iris por su sha1; «extra» viene de GitHub y va dentro del pack.
const KNOWN: Record<string, { projectId: string; versionId: string; url: string }> = {
  [sha('a')]: { projectId: 'AANobbMI', versionId: 'S5', url: 'https://cdn.modrinth.com/mods/sodium-0.5.jar' },
  [sha('b')]: { projectId: 'gvQqBUqZ', versionId: 'L1', url: 'https://cdn.modrinth.com/mods/lithium-1.0.jar' },
  [sha('c')]: { projectId: 'AANobbMI', versionId: 'S6', url: 'https://cdn.modrinth.com/mods/sodium-0.6.jar' },
  [sha('d')]: { projectId: 'YL57xq9U', versionId: 'I1', url: 'https://cdn.modrinth.com/mods/iris-1.7.jar' },
};
const deps: ImportDeps = {
  modrinth: { byHashes: async (hs: string[]) => Object.fromEntries(hs.filter(h => KNOWN[h]).map(h => [h, KNOWN[h]])) },
  curseforge: () => { throw new Error('no debería usarse'); },
  download: async (u, dest) => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, `bajado de ${u}`); },
};
const V104 = mrpack('los-panas-1.0.4.mrpack', { formatVersion: 1, game: 'minecraft', versionId: '1.0.4', name: 'Los panas',
  dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.11' },
  files: [mf('mods/sodium-0.5.jar', sha('a')), mf('mods/lithium-1.0.jar', sha('b')), mf('mods/extra-1.0.jar', sha('e'), 'github.com')] },
  { 'overrides/config/b.toml': 'b=1', 'overrides/config/igual.toml': 'igual', 'overrides/options.txt': 'renderDistance:8\n' });
const V105 = mrpack('los-panas-1.0.5.mrpack', { formatVersion: 1, game: 'minecraft', versionId: '1.0.5', name: 'Los panas (nuevo nombre)',
  dependencies: { minecraft: '1.20.4', 'fabric-loader': '0.16.9' },
  files: [mf('mods/sodium-0.6.jar', sha('c')), mf('mods/iris-1.7.jar', sha('d')), mf('mods/extra-1.1.jar', sha('f'), 'github.com')] },
  { 'overrides/config/b.toml': 'b=2', 'overrides/config/igual.toml': 'igual', 'overrides/config/nuevo.toml': 'n',
    'overrides/options.txt': 'renderDistance:4\nfov:0.8\nkey_key.jump:key.keyboard.j\n' });

/** Proyecto «Los panas» importado de la 1.0.4 y configurado por el creador como en el Builder. */
async function proyectoConfigurado() {
  const root = tmp('lp-upd-root-');
  fs.writeFileSync(path.join(root, 'signing.key'), 'LLAVE-SECRETA-CIFRADA');
  const store = new InstanceStore(root);
  const { id } = await importModpack(store, V104, deps);
  store.setBranding(id, 'logo', Buffer.from('PNG-LOGO'));
  const { draft } = store.load(id);
  const mine: Draft = { ...draft, name: 'Los panas', id: 'los-panas-serie', packVersion: '1.0.4',
    memory: { minMb: 3072, maxMb: 8192 }, javaArgs: ['-XX:+UseG1GC'], env: { MI_VAR: '1' },
    options: { ...draft.options, renderDistance: '12', keybinds: { 'key_key.jump': 'key.keyboard.space' } },
    optionsPolicy: 'everyUpdate', performance: { defaultTier: 'high', playerCanChoose: true },
    launcherUi: { ...draft.launcherUi, accentColor: '#22c55e', title: 'Los Panas SMP', afterLaunch: 'close',
      features: { ...draft.launcherUi.features, ram: true, ramLocked: true }, socials: [{ icon: 'discord', url: 'https://discord.gg/panas' }] as any },
    updateUrl: 'https://mi-vps.example/los-panas/manifest.json', updateKey: 'A'.repeat(43) + '=',
    news: [{ id: 'n1', title: 'Hola', text: 'Bienvenidos', at: 1, hidden: false, until: null }], modConfigs: { sodium: { x: 1 } } };
  store.save(id, mine);
  // Config puesta a mano en el paso Configs (no viene en ningún modpack).
  const extra = tmp('lp-upd-cfg-'); fs.mkdirSync(path.join(extra, 'config')); fs.writeFileSync(path.join(extra, 'config', 'mia.json'), '{"mia":true}');
  await store.addOverrideTree(id, extra, '');
  return { root, store, id };
}

const USER_FIELDS = ['name', 'id', 'game', 'memory', 'javaArgs', 'env', 'optionsPolicy', 'performance', 'launcherUi', 'updateUrl', 'updateKey', 'news', 'modConfigs'] as const;
const pick = (d: Draft) => Object.fromEntries(USER_FIELDS.map(k => [k, (d as any)[k]]));

describe('actualizar desde modpack (0.2.23)', () => {
  it('el resumen dice qué mods entran, salen y cambian de versión, y qué configs cambian', async () => {
    const { store, id } = await proyectoConfigurado();
    const { token, summary } = await planModpackUpdate(store, id, V105, deps);
    expect(summary.added).toEqual(['iris-1.7.jar']);
    expect(summary.removed).toEqual(['lithium-1.0.jar']);
    expect(summary.updated).toEqual(expect.arrayContaining([{ from: 'sodium-0.5.jar', to: 'sodium-0.6.jar' }, { from: 'extra-1.0.jar', to: 'extra-1.1.jar' }]));
    expect(summary.configs).toEqual({ added: ['config/nuevo.toml'], changed: ['config/b.toml'], onlyMine: ['config/mia.json'] });
    expect(summary.from).toEqual({ packVersion: '1.0.4', minecraft: '1.20.1', loader: 'fabric 0.15.11' });
    expect(summary.to).toEqual({ packVersion: '1.0.5', minecraft: '1.20.4', loader: 'fabric 0.16.9' });
    expect(summary.options).toEqual(['fov', 'key_key.jump', 'renderDistance']);
    // El plan no toca el proyecto.
    expect(store.load(id).draft.mods.map(m => m.file)).toContain('mods/lithium-1.0.jar');
    cancelModpackUpdate(token);
    expect(() => scratchDir(token)).toThrow(/ya no está/);
  });

  it('reemplaza contenido, configs, Minecraft y loader; conserva TODO lo del creador (llave de firma incluida)', async () => {
    const { root, store, id } = await proyectoConfigurado();
    const before = store.load(id).draft; const keyBefore = fs.readFileSync(path.join(root, 'signing.key'));
    const logo = path.join(store.packDir(id), before.launcherUi.logo!);
    const { token } = await planModpackUpdate(store, id, V105, deps);
    const { draft, backup } = await applyModpackUpdate(root, store, id, token);

    expect(pick(draft)).toEqual(pick(before));
    expect(draft.updateKey).toBe('A'.repeat(43) + '=');
    expect(fs.readFileSync(path.join(root, 'signing.key'))).toEqual(keyBefore);
    expect(fs.readFileSync(logo, 'utf8')).toBe('PNG-LOGO');
    // Opciones del creador intactas (el options.txt del modpack no se aplica si no se pide).
    expect(draft.options).toEqual(before.options);

    expect([draft.minecraft, draft.loader, draft.packVersion]).toEqual(['1.20.4', { type: 'fabric', version: '0.16.9' }, '1.0.5']);
    expect(draft.mods.map(m => m.file).sort()).toEqual(['mods/extra-1.1.jar', 'mods/iris-1.7.jar', 'mods/sodium-0.6.jar']);
    const pack = store.packDir(id);
    expect(fs.existsSync(path.join(pack, 'mods', 'extra-1.0.jar'))).toBe(false);
    expect(fs.existsSync(path.join(pack, 'mods', 'extra-1.1.jar'))).toBe(true);
    expect(fs.readFileSync(path.join(pack, 'overrides', 'config', 'b.toml'), 'utf8')).toBe('b=2');
    expect(fs.readFileSync(path.join(pack, 'overrides', 'config', 'nuevo.toml'), 'utf8')).toBe('n');
    expect(fs.readFileSync(path.join(pack, 'overrides', 'config', 'mia.json'), 'utf8')).toBe('{"mia":true}');
    expect(draft.overrides.map(o => o.path)).toEqual(['config/b.toml', 'config/igual.toml', 'config/mia.json', 'config/nuevo.toml']);
    expect(store.load(id).draft).toEqual(draft);
    expect(store.load(id).meta.dirty).toBe(true);
    // Respaldo y carpeta temporal.
    expect(fs.existsSync(path.join(root, 'respaldos', 'modpack', id, backup, 'pack', 'pack.json'))).toBe(true);
    expect(() => scratchDir(token)).toThrow();

    // Deshacer: todo como antes.
    const undone = await undoModpackUpdate(root, store, id, backup);
    expect(undone.draft).toEqual(before);
    expect(fs.existsSync(path.join(pack, 'mods', 'extra-1.0.jar'))).toBe(true);
    expect(fs.readFileSync(path.join(pack, 'overrides', 'config', 'b.toml'), 'utf8')).toBe('b=1');
    expect(fs.readFileSync(path.join(root, 'signing.key'))).toEqual(keyBefore);
  });

  it('options.txt y configs viejas solo cambian si el creador lo pide', async () => {
    const { root, store, id } = await proyectoConfigurado();
    const { token } = await planModpackUpdate(store, id, V105, deps);
    const { draft } = await applyModpackUpdate(root, store, id, token, { useModpackOptions: true, dropOldConfigs: true });
    expect(draft.options).toMatchObject({ renderDistance: '4', fov: '0.8', keybinds: { 'key_key.jump': 'key.keyboard.j' } });
    expect(draft.overrides.map(o => o.path)).toEqual(['config/b.toml', 'config/igual.toml', 'config/nuevo.toml']);
    expect(fs.existsSync(path.join(store.packDir(id), 'overrides', 'config', 'mia.json'))).toBe(false);
    expect(draft.memory).toEqual({ minMb: 3072, maxMb: 8192 });
  });

  it('la versión del pack solo sube: un modpack más viejo no la baja', () => {
    const cur = { ...newDraft('X'), packVersion: '2.0.0' }; const inc = { ...newDraft('Y'), packVersion: '1.0.5', minecraft: '1.20.1' };
    expect(mergeModpackDraft(cur, inc).packVersion).toBe('2.0.0');
    expect(mergeModpackDraft(cur, { ...inc, packVersion: '2.1.0' }).packVersion).toBe('2.1.0');
    expect(summarizeUpdate(cur, inc).to.packVersion).toBe('2.0.0');
  });

  it('un archivo idéntico conserva su entrada de antes (enlaces, dependencias)', () => {
    const m = { source: 'embedded' as const, file: 'mods/a.jar', sha1: sha('1') };
    const cur = { ...newDraft('X'), mods: [{ ...m, links: { curseforge: 5 }, depOf: ['mods/b.jar'] }] } as Draft;
    const inc = { ...newDraft('Y'), mods: [m] };
    expect(mergeModpackDraft(cur, inc).mods).toEqual(cur.mods);
  });

  it('mismo mod con otra versión en el nombre se reconoce como el mismo', () => {
    const e = (file: string) => ({ source: 'embedded' as const, file, sha1: sha('1') });
    expect(contentKey(e('mods/create-1.20.1-0.5.1.jar'))).toBe(contentKey(e('mods/create-1.20.1-6.0.0.jar')));
    expect(contentKey(e('mods/jei_v15.2.jar'))).toBe(contentKey(e('mods/jei_v16.0.jar')));
    expect(contentKey(e('mods/jei-1.jar'))).not.toBe(contentKey(e('mods/emi-1.jar')));
  });

  it('si aplicar falla a medias, el proyecto vuelve solo a como estaba (revisión 0.2.23)', async () => {
    const { root, store, id } = await proyectoConfigurado();
    const before = store.load(id).draft; const pack = store.packDir(id);
    const { token } = await planModpackUpdate(store, id, V105, deps);
    // Falta un jar del modpack nuevo en la carpeta temporal: la copia falla después de borrar los jar viejos.
    const scratch = scratchDir(token); const sid = fs.readdirSync(path.join(scratch, 'drafts')).find(n => !n.startsWith('.'))!;
    fs.rmSync(path.join(scratch, 'drafts', sid, 'pack', 'mods', 'extra-1.1.jar'));
    await expect(applyModpackUpdate(root, store, id, token)).rejects.toThrow(/No se cambió nada/);
    expect(store.load(id).draft).toEqual(before);
    expect(fs.existsSync(path.join(pack, 'mods', 'extra-1.0.jar'))).toBe(true);
    expect(fs.existsSync(path.join(pack, 'mods', 'extra-1.1.jar'))).toBe(false);
    expect(fs.readFileSync(path.join(pack, 'overrides', 'config', 'b.toml'), 'utf8')).toBe('b=1');
    expect(fs.existsSync(scratch)).toBe(false);
    // Sin restos de la restauración junto a los respaldos.
    expect(fs.readdirSync(path.join(root, 'respaldos', 'modpack', id)).filter(n => n.startsWith('.'))).toEqual([]);
  });

  it('las carpetas temporales viejas de planes sin terminar se borran (revisión 0.2.23)', async () => {
    const { store, id } = await proyectoConfigurado();
    const viejo = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-update-')); fs.writeFileSync(path.join(viejo, 'x'), 'x');
    const hace = (Date.now() - 7 * 60 * 60 * 1000) / 1000; fs.utimesSync(viejo, hace, hace);
    const reciente = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-update-'));
    const { token } = await planModpackUpdate(store, id, V105, deps);
    expect(fs.existsSync(viejo)).toBe(false);
    expect(fs.existsSync(reciente)).toBe(true);
    cancelModpackUpdate(path.basename(reciente)); cancelModpackUpdate(token);
  });

  it('una ruta inventada no sirve como plan ni como respaldo', async () => {
    const { root, store, id } = await proyectoConfigurado();
    expect(() => scratchDir('../../Windows')).toThrow(/no válida/);
    await expect(applyModpackUpdate(root, store, id, 'lp-update-noexiste')).rejects.toThrow(/ya no está/);
    await expect(undoModpackUpdate(root, store, id, '../x')).rejects.toThrow(/no válido/);
  });
});
