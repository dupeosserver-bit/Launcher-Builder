import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { javaJobs } from '../../src/install/java';

describe('javaJobs', () => {
  const manifest = { files: {
    bin: { type: 'directory' },
    'bin/javaw.exe': { type: 'file', downloads: { raw: { url: 'https://x/javaw', sha1: 'a'.repeat(40) } } },
    'lib/link': { type: 'link', target: '../x' },
    '../evil': { type: 'file', downloads: { raw: { url: 'https://x/e', sha1: 'b'.repeat(40) } } },
  } };
  it('crea carpetas, descarga archivos y omite links', () => {
    const j = javaJobs(manifest as any, path.resolve('C:/Users/José López/java'));
    expect(j.dirs).toEqual([path.resolve('C:/Users/José López/java/bin')]);
    expect(j.files).toEqual([{ url: 'https://x/javaw', to: path.resolve('C:/Users/José López/java/bin/javaw.exe'), sha1: 'a'.repeat(40) }]);
  });
  it('ignora rutas inseguras en vez de escribir fuera', () => {
    const j = javaJobs(manifest as any, path.resolve('C:/j'));
    expect(j.files.some(f => f.url === 'https://x/e')).toBe(false);
  });
});
