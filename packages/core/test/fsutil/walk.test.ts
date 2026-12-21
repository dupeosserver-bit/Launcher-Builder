import { it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { walkFiles } from '../../src/fsutil/walk';

it('walkFiles lista archivos con / y en orden; carpeta inexistente → []', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-'));
  fs.mkdirSync(path.join(d, 'b', 'c'), { recursive: true });
  fs.writeFileSync(path.join(d, 'z.txt'), ''); fs.writeFileSync(path.join(d, 'b', 'c', 'x.json'), ''); fs.writeFileSync(path.join(d, 'a.toml'), '');
  expect(walkFiles(d)).toEqual(['a.toml', 'b/c/x.json', 'z.txt']);
  expect(walkFiles(path.join(d, 'nada'))).toEqual([]);
});
