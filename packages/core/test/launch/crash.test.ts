import { describe, it, expect } from 'vitest';
import { LogTail, isEarlyCrash } from '../../src/launch/crash';

describe('crash', () => {
  it('LogTail guarda las últimas 50 líneas y une trozos partidos', () => {
    const t = new LogTail();
    for (let i = 0; i < 60; i++) t.push(`linea ${i}\n`);
    t.push('parcial '); t.push('fin\n');
    const l = t.lines();
    expect(l).toHaveLength(50); expect(l.at(-1)).toBe('parcial fin'); expect(l[0]).toBe('linea 11');
  });
  it('isEarlyCrash', () => {
    expect(isEarlyCrash(1, 10_000)).toBe(true);
    expect(isEarlyCrash(0, 10_000)).toBe(false);
    expect(isEarlyCrash(1, 61_000)).toBe(false);
    expect(isEarlyCrash(null, 5_000)).toBe(true);
  });
});
