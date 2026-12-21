// Fallas de la auditoría de seguridad del 14 nov 2026 (versión 0.2.22).
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { InstanceStore } from '../src/main/instances';
import { moderate } from '../src/main/community';
import { downloadTo } from '../src/main/gameMods';
import { redact } from '../src/main/log';
import * as settings from '../src/main/settings';
import { stageExe } from '../src/main/publish';
import { allowDevtools } from '../src/main/view';
import { generateSigningKey, verifyManifest } from '@lp/core/src/update/sign';
import { parsePack } from '@lp/core/src/pack/schema';
import { ownCardFiles } from '../../mobile/src/communityFiles';
import { listAllFiles } from '../../../supabase/functions/delete-account/walk';
import { rateLimitOk } from '../../../supabase/functions/curseforge-search/limit';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const fakeCipher = { available: () => true, encrypt: (t: string) => Buffer.from('ENC:' + Buffer.from(t).toString('base64')),
  decrypt: (b: Buffer) => Buffer.from(b.toString().slice(4), 'base64').toString() };

describe('B1: un id vacío o «.» no borra todos los proyectos', () => {
  it('remove / testGameDir rechazan ids raros y los proyectos siguen', async () => {
    const root = tmp('lp-b1-'); const s = new InstanceStore(root);
    const id = s.create('Mi serie'); await s.commit(id);
    for (const bad of ['', '.', '..', '../x', 'A b']) {
      await expect(s.remove(bad)).rejects.toThrow();
      expect(() => s.testGameDir(bad)).toThrow();
    }
    expect(s.isSaved(id)).toBe(true);
    expect(s.list().map(i => i.id)).toEqual([id]);
  });
});

describe('B2: borrar una ficha solo borra fotos de esa ficha', () => {
  it('el Builder ignora rutas de otra ficha', async () => {
    const removed: string[][] = [];
    const q: any = { select: () => q, eq: () => q, delete: () => q,
      single: async () => ({ data: { card: { photos: ['f1/foto-1.png', 'otra/foto.png', '../x.png'], icon: 'otra/icono.png', cover: 'f1/portada.png' } }, error: null }),
      then: (r: any) => r({ data: null, error: null }) };
    const client = { from: () => q, storage: { from: () => ({ remove: async (l: string[]) => { removed.push(l); return { data: null, error: null }; } }) } };
    await moderate(client, 'f1', 'delete');
    expect(removed).toEqual([['f1/foto-1.png', 'f1/portada.png']]);
  });
  it('el celular también', () => {
    expect(ownCardFiles('f1', { photos: ['f1/a.png', 'f2/b.png'], icon: 'f2/i.png', cover: 'f1/c.png' })).toEqual(['f1/a.png', 'f1/c.png']);
  });
});

describe('B3: «Eliminar mi cuenta» entra en subcarpetas', () => {
  it('lista los archivos de project-files/<uid>/<proyecto>/...', async () => {
    const tree: Record<string, { name: string; id: string | null }[]> = {
      u: [{ name: 'p1', id: null }, { name: 'suelto.json', id: '1' }],
      'u/p1': [{ name: 'branding', id: null }, { name: 'pack.json', id: '2' }],
      'u/p1/branding': [{ name: 'logo.png', id: '3' }],
    };
    const bucket = { list: async (prefix: string) => ({ data: tree[prefix] ?? [], error: null }) };
    expect((await listAllFiles(bucket, 'u')).sort()).toEqual(['u/p1/branding/logo.png', 'u/p1/pack.json', 'u/suelto.json']);
  });
});

describe('M4: límite de búsquedas de CurseForge por usuario', () => {
  it('la función pide permiso a la base antes de llamar a CurseForge', async () => {
    expect(await rateLimitOk({ rpc: async () => ({ data: true, error: null }) })).toBe(true);
    expect(await rateLimitOk({ rpc: async () => ({ data: false, error: null }) })).toBe(false);
    expect(await rateLimitOk({ rpc: async () => ({ data: null, error: { message: 'x' } }) })).toBe(false);
    const src = fs.readFileSync(path.join(__dirname, '../../../supabase/functions/curseforge-search/index.ts'), 'utf8');
    expect(src.indexOf('rateLimitOk(')).toBeGreaterThan(0);
    expect(src.indexOf('rateLimitOk(')).toBeLessThan(src.indexOf('api.curseforge.com/v1'));
  });
});

describe('B7: mods de CurseForge de otros juegos con sha1', () => {
  it('downloadTo rechaza un archivo con otra huella y no lo deja', async () => {
    const dir = tmp('lp-b7-'); const dest = path.join(dir, 'mod.zip');
    const f = (async () => new Response('contenido')) as unknown as typeof fetch;
    await expect(downloadTo('https://x.org/mod.zip', dest, f, 'a'.repeat(40))).rejects.toThrow();
    expect(fs.existsSync(dest)).toBe(false);
    const good = crypto.createHash('sha1').update('contenido').digest('hex');
    await downloadTo('https://x.org/mod.zip', dest, f, good); expect(fs.readFileSync(dest, 'utf8')).toBe('contenido');
  });
  it('gamesIpc pasa el sha1 de CurseForge al bajar', () => {
    const src = fs.readFileSync(path.join(__dirname, '../src/main/gamesIpc.ts'), 'utf8');
    expect(src).toMatch(/hashes\??\.find\(h => h\.algo === 1\)/);
  });
});

describe('B8: el registro tapa tokens desde 16 caracteres', () => {
  it('redact oculta un token corto del VPS', () => {
    expect(redact('subida con token Ab12Cd34Ef56Gh78 falló')).not.toContain('Ab12Cd34Ef56Gh78');
    expect(redact('versión 1.20.1 de forge-47.3.0')).toBe('versión 1.20.1 de forge-47.3.0');
  });
});

describe('B6: Builder con CSP y sin DevTools instalado', () => {
  it('index.html trae Content-Security-Policy', () => {
    const html = fs.readFileSync(path.join(__dirname, '../src/renderer/index.html'), 'utf8');
    expect(html).toMatch(/http-equiv="Content-Security-Policy"/); expect(html).toMatch(/object-src 'none'/);
  });
  it('DevTools solo en desarrollo', () => {
    expect(allowDevtools(false)).toBe(true); expect(allowDevtools(true)).toBe(false);
  });
});

describe('A1: llave de firma del creador', () => {
  afterEach(() => { settings.setSecretCipher(null); settings.setEdition(null); });
  it('se genera una vez, se guarda cifrada y el respaldo se puede volver a importar', () => {
    const r = tmp('lp-key-'); settings.setSecretCipher(fakeCipher);
    const k = settings.signingKey(r);
    expect(settings.signingKey(r)).toEqual(k);
    const raw = fs.readFileSync(path.join(r, 'signing.key'), 'utf8');
    expect(raw).not.toContain(k.privateKey);
    const backup = settings.signingKeyBackup(r);
    const r2 = tmp('lp-key2-'); settings.importSigningKey(r2, backup);
    expect(settings.signingKey(r2)).toEqual(k);
    expect(() => settings.importSigningKey(r2, JSON.stringify({ kind: 'launcher-builder-signing-key', v: 1, publicKey: generateSigningKey().publicKey, privateKey: k.privateKey }))).toThrow();
  });
  it('withAuth pone la llave pública en el pack.json exportado y lo deja como estaba', async () => {
    const dir = tmp('lp-wa-'); const pk = generateSigningKey().publicKey;
    const pack = { schema: 1, id: 'mi-serie', name: 'S', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 } };
    fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack));
    const seen = await settings.withAuth(dir, {}, async () => parsePack(JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'))), pk);
    expect(seen.updateKey).toBe(pk);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8')).updateKey).toBeUndefined();
  });
  it('la firma del Builder la acepta el launcher', async () => {
    const core = await import('@lp/core/src/update/sign');
    const r = tmp('lp-key3-'); const k = settings.signingKey(r);
    const m = { format: 1 as const, packVersion: '1.0.1', packJson: { sha1: 'a'.repeat(40), size: 1 }, files: [] };
    expect(verifyManifest(core.signManifest(m, 'mi-serie', k.privateKey), 'mi-serie', k.publicKey)).toBe(true);
  });
});

describe('M1: la demo ya no trae la llave de CurseForge', () => {
  const KEY = '$2a$10$' + 'A'.repeat(53);
  const write = (j: unknown) => { const f = path.join(tmp('lp-ed-'), 'edition.json'); fs.writeFileSync(f, JSON.stringify(j)); return f; };
  afterEach(() => { settings.setEdition(null); settings.setSecretCipher(null); });
  it('una demo con llave no vale; sin llave, el amigo pone la suya o busca por la nube', () => {
    expect(settings.readEdition(write({ id: 'demo', brand: 'X', curseforgeApiKey: KEY }))).toBeNull();
    const ed = settings.readEdition(write({ id: 'demo', brand: 'Mexicanland', dataDir: 'LauncherBuilderDemo', supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'sb_publishable_abc' }));
    expect(ed).toEqual({ id: 'demo', brand: 'Mexicanland', supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'sb_publishable_abc' });
    settings.setEdition(ed);
    const r = tmp('lp-demo-');
    expect(settings.curseforgeKey(r)).toBe('');
    expect(settings.loadSettings(r).supabaseUrl).toBe('https://x.supabase.co');   // busca por curseforge-search
    settings.setCurseforgeKey(r, 'llave-del-amigo-123');
    expect(settings.curseforgeKey(r)).toBe('llave-del-amigo-123');
  });
  it('make-demo ya no lee ninguna llave', () => {
    const src = fs.readFileSync(path.join(__dirname, '../scripts/make-demo.cjs'), 'utf8');
    expect(src).not.toMatch(/CURSEFORGE_API_KEY|curseforgeApiKey/);
  });
});

describe('Publicar: si falla la subida no queda el .exe nuevo', () => {
  it('el .exe se arma aparte y solo reemplaza al anterior si todo salió bien', async () => {
    const dir = tmp('lp-pub-'); const exe = path.join(dir, 'Serie.exe'); fs.writeFileSync(exe, 'viejo');
    await expect(stageExe(exe, async t => fs.writeFileSync(t, 'nuevo'), async () => { throw new Error('vps.err.network'); })).rejects.toThrow('vps.err.network');
    expect(fs.readFileSync(exe, 'utf8')).toBe('viejo'); expect(fs.readdirSync(dir)).toEqual(['Serie.exe']);
    expect(await stageExe(exe, async t => fs.writeFileSync(t, 'nuevo'), async () => 7)).toBe(7);
    expect(fs.readFileSync(exe, 'utf8')).toBe('nuevo'); expect(fs.readdirSync(dir)).toEqual(['Serie.exe']);
  });
});

describe('Celular: el tipo de equipo es el que acepta la base', () => {
  it('Account.tsx usa los valores de 0004_cuenta.sql', () => {
    const sql = fs.readFileSync(path.join(__dirname, '../../../supabase/migrations/0004_cuenta.sql'), 'utf8');
    const allowed = [...(/kind in \(([^)]*)\)/.exec(sql)![1].matchAll(/'(\w+)'/g))].map(m => m[1]);
    const src = fs.readFileSync(path.join(__dirname, '../../mobile/src/Account.tsx'), 'utf8') + fs.readFileSync(path.join(__dirname, '../../mobile/src/communityFiles.ts'), 'utf8');
    const used = [...src.matchAll(/kind(?:: | === )'(\w+)'/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const k of used) expect(allowed).toContain(k);
  });
});

describe('B4: Android sin copias de seguridad de la sesión', () => {
  it('allowBackup="false"', () => {
    const f = path.join(__dirname, '../../mobile/android/app/src/main/AndroidManifest.xml');
    if (!fs.existsSync(f)) return;   // proyecto Android sin generar
    expect(fs.readFileSync(f, 'utf8')).toMatch(/android:allowBackup="false"/);
  });
});
describe('M3: «Corregir y reenviar» una ficha aprobada', () => {
  it('primero la manda a revisión y después sube las fotos (la regla nueva lo exige)', async () => {
    const { resubmitLauncher } = await import('../src/main/community');
    const root = tmp('lp-m3-'); const s = new InstanceStore(root); const id = s.create('Mi serie'); await s.commit(id);
    const png = path.join(root, 'a.png'); fs.writeFileSync(png, 'x');
    const calls: string[] = [];
    const q: any = { select: () => q, eq: () => q,
      maybeSingle: async () => ({ data: { id: 'm', owner: 'u1', status: 'aprobado', card: { photos: ['m/old.png'] } }, error: null }),
      update: (o: any) => { calls.push(`update:${o.status}`); return { eq: async () => ({ data: null, error: null }) }; } };
    const client = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) }, from: () => q,
      storage: { from: () => ({ upload: async (n: string) => { calls.push(`upload:${n.split('/')[0]}`); return { data: {}, error: null }; },
        remove: async () => { calls.push('remove'); return { data: null, error: null }; } }) } };
    await resubmitLauncher(client, s, 'm', id, { description: 'Hola', tags: [], photos: [png] });
    expect(calls[0]).toBe('update:en_revision');
    expect(calls.indexOf('upload:m')).toBeGreaterThan(0);
  });
});

describe('A1: el launcher explica el rechazo por firma', () => {
  it('updateWhy da un texto para UNSIGNED, BAD_SIGNATURE y KEY_CHANGED', async () => {
    const { updateWhy } = await import('../../launcher/src/renderer/screens/Update');
    for (const r of ['UNSIGNED', 'BAD_SIGNATURE', 'KEY_CHANGED']) expect(updateWhy(r)).toBe('update.why.signature');
  });
});
vi.restoreAllMocks();
