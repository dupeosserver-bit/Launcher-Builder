import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadSettings, saveSettings, curseforgeKey, maskKey, publicAuth, withAuth } from '../src/main/settings';
import { parsePack } from '@lp/core/src/pack/schema';

afterEach(() => { delete process.env.LP_CURSEFORGE_KEY; });

it('guarda en config.json, borra con cadena vacía y enmascara', () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-set-'));
  expect(loadSettings(r)).toEqual({}); expect(curseforgeKey(r)).toBe('');
  saveSettings(r, { curseforgeApiKey: 'clave-falsa-1234' });
  expect(JSON.parse(fs.readFileSync(path.join(r, 'config.json'), 'utf8'))).toEqual({ curseforgeApiKey: 'clave-falsa-1234' });
  expect(curseforgeKey(r)).toBe('clave-falsa-1234'); // Ninguna llave deja ver ni sus últimas letras (la pantalla solo dice «guardada ✓»).
  expect(maskKey('clave-falsa-1234')).toBe(''); expect(maskKey('')).toBe('');
  saveSettings(r, { curseforgeApiKey: '' }); expect(loadSettings(r)).toEqual({});
  process.env.LP_CURSEFORGE_KEY = 'desde-env'; expect(curseforgeKey(r)).toBe('desde-env');
  fs.writeFileSync(path.join(r, 'config.json'), '{roto'); expect(loadSettings(r)).toEqual({});
});

it('publicAuth: solo datos públicos no vacíos, nunca la key de CurseForge', () => {
  const s = { curseforgeApiKey: 'secreta', msClientId: ' abc ', supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: '' };
  expect(publicAuth(s)).toEqual({ msClientId: 'abc', supabaseUrl: 'https://x.supabase.co' });
  expect(JSON.stringify(publicAuth(s))).not.toContain('secreta');
  expect(publicAuth({})).toEqual({});
});

it('saveSettings borra los campos vacíos de APIs', () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-set-'));
  saveSettings(r, { msClientId: 'id', supabaseUrl: 'https://x.supabase.co' });
  saveSettings(r, { msClientId: '  ' }); expect(loadSettings(r)).toEqual({ supabaseUrl: 'https://x.supabase.co' });
});

it('withAuth inyecta auth durante la exportación y restaura el pack.json (también si falla)', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-auth-')); const p = path.join(d, 'pack.json');
  const original = JSON.stringify({ schema: 1, id: 'x1', name: 'X', packVersion: '1.0.0', minecraft: '1.21.8', loader: { type: 'vanilla' },
    memory: { minMb: 1024, maxMb: 2048 } }, null, 2);
  fs.writeFileSync(p, original);
  let seen: any = null;
  await withAuth(d, { msClientId: 'abc' }, async () => { seen = parsePack(JSON.parse(fs.readFileSync(p, 'utf8'))).auth; });
  expect(seen).toEqual({ msClientId: 'abc' }); expect(fs.readFileSync(p, 'utf8')).toBe(original);
  await expect(withAuth(d, { msClientId: 'abc' }, async () => { throw new Error('falla'); })).rejects.toThrow('falla');
  expect(fs.readFileSync(p, 'utf8')).toBe(original);
  await withAuth(d, {}, async () => { expect(JSON.parse(fs.readFileSync(p, 'utf8'))).not.toHaveProperty('auth'); });
});

it('withAuth pone options.version de la versión de Minecraft (los launchers viejos la escriben tal cual en options.txt)', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-auth-')); const p = path.join(d, 'pack.json');
  const base = { schema: 1, id: 'x1', name: 'X', packVersion: '1.0.0', loader: { type: 'forge', version: '47.4.10' }, memory: { minMb: 1024, maxMb: 2048 } };
  const original = JSON.stringify({ ...base, minecraft: '1.20.1', options: { guiScale: '3', keybinds: { 'key_key.drop': 'key.keyboard.q' } } }, null, 2);
  fs.writeFileSync(p, original);
  let seen: any = null;
  await withAuth(d, {}, async () => { seen = parsePack(JSON.parse(fs.readFileSync(p, 'utf8'))).options; });
  expect(seen.version).toBe('3465'); expect(seen.guiScale).toBe('3'); expect(seen.keybinds['key_key.drop']).toBe('key.keyboard.q');
  expect(fs.readFileSync(p, 'utf8')).toBe(original);   // el proyecto no cambia
  // Versión vieja guardada en el proyecto (p. ej. de un options.txt de otra versión): manda la de Minecraft del pack.
  fs.writeFileSync(p, JSON.stringify({ ...base, minecraft: '1.21.1', options: { version: '3465', keybinds: {} } }));
  await withAuth(d, {}, async () => { seen = JSON.parse(fs.readFileSync(p, 'utf8')).options; });
  expect(seen.version).toBe('3955');
  // Minecraft sin versión conocida: no se inventa.
  fs.writeFileSync(p, JSON.stringify({ ...base, minecraft: '1.12.2', options: { keybinds: {} } }));
  await withAuth(d, {}, async () => { seen = JSON.parse(fs.readFileSync(p, 'utf8')).options; });
  expect(seen).not.toHaveProperty('version');
});

describe('Ajustes portátiles (exportar / importar)', async () => {
  const { toPortable, fromPortable } = await import('../src/main/settings');
  it('nunca exporta la key de CurseForge', () => {
    const p = toPortable({ curseforgeApiKey: 'secreta', msClientId: 'a', supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon', wallDim: 40 }, { theme: 'dark' });
    expect(JSON.stringify(p)).not.toContain('secreta');
    expect(p).toMatchObject({ api: { msClientId: 'a', supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon' }, wallDim: 40, ui: { theme: 'dark' } });
  });
  it('al importar descarta lo que no toca y rechaza otros archivos', () => {
    const r = fromPortable({ kind: 'launcher-builder-settings', v: 1, api: { msClientId: 'a', curseforgeApiKey: 'x' }, ui: { theme: 'light', otra: 'no' }, wallDim: 500 });
    expect(r.api).toEqual({ msClientId: 'a' }); expect(r.ui).toEqual({ theme: 'light' }); expect(r.wallDim).toBe(90);
    expect(() => fromPortable({ hola: 1 })).toThrow(/no es de ajustes/);
  });
});

describe('Key de CurseForge cifrada', async () => {
  const { setSecretCipher, setCurseforgeKey, curseforgeKey } = await import('../src/main/settings');
  // Cifrado falso para la prueba (el real es safeStorage de Windows).
  const fake = { available: () => true, encrypt: (t: string) => Buffer.from(`ENC:${[...t].reverse().join('')}`), decrypt: (b: Buffer) => [...b.toString().slice(4)].reverse().join('') };
  it('se guarda cifrada, sin texto plano en config.json', () => {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-k-')); setSecretCipher(fake);
    setCurseforgeKey(r, 'clave-falsa-9999');
    expect(fs.readFileSync(path.join(r, 'curseforge.key'), 'utf8')).not.toContain('clave-falsa-9999');
    expect(fs.existsSync(path.join(r, 'config.json')) ? fs.readFileSync(path.join(r, 'config.json'), 'utf8') : '').not.toContain('clave-falsa');
    expect(curseforgeKey(r)).toBe('clave-falsa-9999');
    setCurseforgeKey(r, ''); expect(fs.existsSync(path.join(r, 'curseforge.key'))).toBe(false);
    setSecretCipher(null);
  });
  it('una key vieja en texto plano se pasa sola a cifrada', () => {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-k-'));
    fs.writeFileSync(path.join(r, 'config.json'), JSON.stringify({ curseforgeApiKey: 'vieja-1234', msClientId: 'x' }));
    setSecretCipher(fake);
    expect(curseforgeKey(r)).toBe('vieja-1234');
    expect(JSON.parse(fs.readFileSync(path.join(r, 'config.json'), 'utf8'))).toEqual({ msClientId: 'x' });
    expect(curseforgeKey(r)).toBe('vieja-1234');
    setSecretCipher(null);
  });
});

describe('Llave de Steam Web API (opcional) cifrada', async () => {
  const { setSecretCipher, setSteamKey, steamKey } = await import('../src/main/settings');
  const fake = { available: () => true, encrypt: (t: string) => Buffer.from(`ENC:${[...t].reverse().join('')}`), decrypt: (b: Buffer) => [...b.toString().slice(4)].reverse().join('') };
  it('se guarda cifrada en steam.key y se borra con cadena vacía', () => {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-st-')); setSecretCipher(fake);
    setSteamKey(r, 'STEAMFALSA1234');
    expect(fs.readFileSync(path.join(r, 'steam.key'), 'utf8')).not.toContain('STEAMFALSA1234');
    expect(fs.readFileSync(path.join(r, 'config.json'), 'utf8')).not.toContain('STEAMFALSA');
    expect(steamKey(r)).toBe('STEAMFALSA1234');
    setSteamKey(r, ''); expect(fs.existsSync(path.join(r, 'steam.key'))).toBe(false); expect(steamKey(r)).toBe('');
    setSecretCipher(null);
  });
});

describe('Mi servidor (VPS): token de subida cifrado', async () => {
  const { setSecretCipher, setUpdateServerToken, updateServerToken, setUpdateServerUrl, loadSettings: load, toPortable } = await import('../src/main/settings');
  const fake = { available: () => true, encrypt: (t: string) => Buffer.from(`ENC:${[...t].reverse().join('')}`), decrypt: (b: Buffer) => [...b.toString().slice(4)].reverse().join('') };
  it('el token va cifrado en vps.key, nunca en config.json ni en los ajustes portátiles', () => {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-vps-')); setSecretCipher(fake);
    setUpdateServerUrl(r, 'https://updates.ejemplo.org'); setUpdateServerToken(r, 'TOKENSECRETO123456');
    expect(fs.readFileSync(path.join(r, 'vps.key'), 'utf8')).not.toContain('TOKENSECRETO');
    expect(fs.readFileSync(path.join(r, 'config.json'), 'utf8')).not.toContain('TOKENSECRETO');
    expect(updateServerToken(r)).toBe('TOKENSECRETO123456');
    expect(load(r).updateServer).toBe('https://updates.ejemplo.org');
    expect(JSON.stringify(toPortable(load(r)))).not.toContain('TOKENSECRETO');
    setUpdateServerToken(r, ''); expect(fs.existsSync(path.join(r, 'vps.key'))).toBe(false); expect(updateServerToken(r)).toBe('');
    setSecretCipher(null);
  });
});

describe('Edición demo: sin llaves secretas (0.2.22)', async () => {
  const s = await import('../src/main/settings');
  const KEY = '$2a$10$' + 'A'.repeat(53);   // llave falsa con el formato de CurseForge
  const write = (j: unknown) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-ed-')), 'edition.json'); fs.writeFileSync(f, JSON.stringify(j)); return f; };
  afterEach(() => s.setEdition(null));
  it('el amigo pone sus conexiones; nada de Nexus ni Microsoft de la edición', () => {
    const ed = s.readEdition(write({ id: 'demo', brand: 'Mexicanland', dataDir: 'LauncherBuilderDemo', nexusApiKey: 'no', msClientId: 'no' }));
    expect(ed).toEqual({ id: 'demo', brand: 'Mexicanland' });
    s.setEdition(ed);
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-demo-'));
    expect(s.lockedConnections()).toBe(false);
    s.saveSettings(r, { supabaseUrl: 'https://x.supabase.co' });
    expect(s.loadSettings(r).supabaseUrl).toBe('https://x.supabase.co');
  });
  it('una demo o una de amigos con llave de CurseForge no se usa', () => {
    expect(s.readEdition(write({ id: 'demo', brand: 'X', curseforgeApiKey: KEY }))).toBeNull();
    expect(s.readEdition(write({ id: 'amigos', brand: 'X', curseforgeApiKey: KEY }))).toBeNull();
  });
});
