// Regresiones de los hallazgos de la revisión final del Plan 1.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'node:events';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { writeKeybinds } from '../../src/options/applyOptions';
import { keyNameFromCode, keyNameFromMouse } from '../../src/options/keyNames';
import { downloadFile } from '../../src/download/download';
import { isJavaReady, markJavaReady } from '../../src/install/java';
import { installPack } from '../../src/install/installPack';
import { watchProcess } from '../../src/launch/launchGame';
import { parsePack } from '../../src/pack/schema';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'José review-'));

describe('#1 setKeybinds valida valores', () => {
  it('rechaza valores que inyectarían líneas en options.txt', () => {
    const d = tmp();
    expect(() => writeKeybinds(d, { 'key_key.jump': 'key.keyboard.j\nfov:1' })).toThrow(/tecla inválida/i);
    expect(fs.existsSync(path.join(d, 'options.txt'))).toBe(false);
  });
  it('acepta teclas y botones del mouse válidos', () => {
    const d = tmp(); writeKeybinds(d, { 'key_key.sneak': 'key.keyboard.left.shift', 'key_key.attack': 'key.mouse.left' });
    expect(fs.readFileSync(path.join(d, 'options.txt'), 'utf8')).toContain('key_key.sneak:key.keyboard.left.shift');
  });
});

describe('#6 nombres de teclas de Minecraft', () => {
  it.each([['Space', 'key.keyboard.space'], ['ShiftLeft', 'key.keyboard.left.shift'], ['ControlRight', 'key.keyboard.right.control'],
    ['ArrowUp', 'key.keyboard.up'], ['KeyE', 'key.keyboard.e'], ['Digit1', 'key.keyboard.1'], ['F5', 'key.keyboard.f5'],
    ['Tab', 'key.keyboard.tab'], ['Escape', 'key.keyboard.unknown']])('%s → %s', (code, mc) => {
    expect(keyNameFromCode(code)).toBe(mc);
  });
  it('mouse', () => {
    expect(keyNameFromMouse(0)).toBe('key.mouse.left'); expect(keyNameFromMouse(1)).toBe('key.mouse.middle');
    expect(keyNameFromMouse(2)).toBe('key.mouse.right'); expect(keyNameFromMouse(4)).toBe('key.mouse.5');
  });
});

describe('#4 descarga con timeout', () => {
  let server: http.Server; let base = '';
  beforeAll(async () => {
    server = http.createServer((_req, res) => { res.writeHead(200); res.write('parcial'); /* nunca termina */ });
    await new Promise<void>(r => server.listen(0, r)); base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterAll(() => { server.closeAllConnections(); server.close(); });
  it('una conexión colgada falla sin dejar .part', async () => {
    const d = path.join(tmp(), 'a.jar');
    await expect(downloadFile(`${base}/x`, d, 'a'.repeat(40), { retries: 1, timeoutMs: 300 })).rejects.toThrow();
    expect(fs.existsSync(d)).toBe(false); expect(fs.existsSync(d + '.part')).toBe(false);
  });
});

describe('#2 Java a medio instalar', () => {
  it('javaw.exe sin marcador no cuenta como instalado', () => {
    const j = tmp(); fs.mkdirSync(path.join(j, 'bin')); fs.writeFileSync(path.join(j, 'bin', 'javaw.exe'), 'x');
    expect(isJavaReady(j)).toBe(false);
    markJavaReady(j); expect(isJavaReady(j)).toBe(true);
  });
});

describe('#3 jugar sin red un pack ya instalado', () => {
  it('no toca la red si el marcador coincide', async () => {
    const root = tmp(); const gameDir = path.join(root, 'game'); const javaHome = path.join(root, 'java', 'java-runtime-delta');
    fs.mkdirSync(path.join(javaHome, 'bin'), { recursive: true }); fs.writeFileSync(path.join(javaHome, 'bin', 'javaw.exe'), 'x'); markJavaReady(javaHome);
    fs.mkdirSync(path.join(gameDir, 'versions', '1.21.1'), { recursive: true });
    fs.writeFileSync(path.join(gameDir, 'versions', '1.21.1', '1.21.1.json'), '{}');
    const javaPath = path.join(javaHome, 'bin', 'javaw.exe');
    fs.writeFileSync(path.join(gameDir, '.lp-installed.json'), JSON.stringify({ packVersion: '1.0.0', files: [], versionId: '1.21.1', javaPath }));
    const pack = parsePack({ schema: 1, id: 'x1', name: 'X', packVersion: '1.0.0', minecraft: '1.21.1',
      loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 } });
    const realFetch = globalThis.fetch; globalThis.fetch = (() => { throw new Error('sin red'); }) as any;
    try {
      const r = await installPack(pack, { gameDir, payloadDir: path.join(root, '.payload'), javaDir: path.join(root, 'java') }, () => {});
      expect(r).toEqual({ versionId: '1.21.1', javaPath, manual: [] });
    } finally { globalThis.fetch = realFetch; }
  });
});

describe('#7 fallo al iniciar Java', () => {
  it("un 'error' del proceso resuelve exited en vez de colgar", async () => {
    const proc = new EventEmitter() as any;
    const exited = watchProcess(proc, Date.now());
    proc.emit('error', new Error('spawn javaw.exe ENOENT'));
    const r = await exited;
    expect(r.earlyCrash).toBe(true); expect(r.tail.join('\n')).toMatch(/ENOENT/);
  });
});
