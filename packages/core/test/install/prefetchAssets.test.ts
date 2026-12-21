import { describe, it, expect } from 'vitest';
import { runPool, assetJobs } from '../../src/install/prefetchAssets';

describe('runPool', () => {
  it('procesa todo sin pasar el límite de concurrencia', async () => {
    let active = 0, peak = 0; const seen: number[] = [];
    await runPool([1, 2, 3, 4, 5, 6, 7], 3, async n => {
      active++; peak = Math.max(peak, active);
      await new Promise(r => setTimeout(r, 5)); seen.push(n); active--;
    });
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]); expect(peak).toBe(3);
  });
  it('sigue con el resto y lanza el primer error al final', async () => {
    const seen: number[] = [];
    await expect(runPool([1, 2, 3], 2, async n => { seen.push(n); if (n === 1) throw new Error('uno'); }))
      .rejects.toThrow('uno');
    expect(seen.sort()).toEqual([1, 2, 3]);
  });
});

describe('assetJobs', () => {
  it('deduplica por hash y arma url y destino', () => {
    const jobs = assetJobs({ objects: { a: { hash: 'ab12', size: 1 }, b: { hash: 'ab12', size: 1 }, c: { hash: 'cd34', size: 2 } } }, 'G');
    expect(jobs).toHaveLength(2);
    expect(jobs[0].url).toBe('https://resources.download.minecraft.net/ab/ab12');
    expect(jobs[0].to.replace(/\\/g, '/')).toBe('G/assets/objects/ab/ab12');
  });
});
