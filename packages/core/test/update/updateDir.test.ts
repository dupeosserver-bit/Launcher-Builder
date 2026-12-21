// M2: publicar no borra una carpeta «update» del creador que no sea de Launcher Builder.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { buildUpdateFolder, isOwnUpdateDir, updateDirFor } from '../../src/update/buildUpdate';

const pack = (dir: string) => { fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify({ schema: 1, id: 'mi-serie', name: 'S', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 1024, maxMb: 2048 } })); };

describe('carpeta update/ al publicar', () => {
  it('no borra una carpeta update del creador con sus archivos', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'updir-')); pack(path.join(root, 'src'));
    const mine = path.join(root, 'pub', 'update'); fs.mkdirSync(mine, { recursive: true }); fs.writeFileSync(path.join(mine, 'fotos.txt'), 'mío');
    expect(isOwnUpdateDir(mine)).toBe(false);
    await expect(buildUpdateFolder(path.join(root, 'src'), mine)).rejects.toThrow();
    expect(fs.readFileSync(path.join(mine, 'fotos.txt'), 'utf8')).toBe('mío');
    // Publicar usa <packId>-update en su lugar.
    const dir = updateDirFor(path.join(root, 'pub'), 'mi-serie');
    expect(path.basename(dir)).toBe('mi-serie-update');
    await buildUpdateFolder(path.join(root, 'src'), dir);
    expect(fs.existsSync(path.join(dir, 'manifest.json'))).toBe(true);
    expect(fs.readFileSync(path.join(mine, 'fotos.txt'), 'utf8')).toBe('mío');
  });
  it('vuelve a armar la suya (con marca o de versiones viejas: solo manifest.json y sha1)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'updir-')); pack(path.join(root, 'src'));
    const out = path.join(root, 'pub', 'update');
    await buildUpdateFolder(path.join(root, 'src'), out); expect(isOwnUpdateDir(out)).toBe(true);
    await buildUpdateFolder(path.join(root, 'src'), out);
    const legacy = path.join(root, 'old'); fs.mkdirSync(legacy); fs.writeFileSync(path.join(legacy, 'manifest.json'), '{}'); fs.writeFileSync(path.join(legacy, 'a'.repeat(40)), 'x');
    expect(isOwnUpdateDir(legacy)).toBe(true);
    expect(updateDirFor(path.join(root, 'pub'), 'mi-serie')).toBe(out);
  });
});
