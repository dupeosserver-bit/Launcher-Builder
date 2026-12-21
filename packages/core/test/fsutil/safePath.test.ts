import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { safeJoin } from '../../src/fsutil/safePath';

const root = path.resolve('C:/Users/José López/AppData/Roaming/mi-serie');
describe('safeJoin', () => {
  it('une rutas relativas normales', () => {
    expect(safeJoin(root, 'mods/a.jar')).toBe(path.join(root, 'mods', 'a.jar'));
  });
  it.each(['../x', 'mods/../../x', 'C:/Windows/x', '/etc/passwd', '..\\x'])('rechaza %s', rel => {
    expect(() => safeJoin(root, rel)).toThrow(/insegura/);
  });
});
