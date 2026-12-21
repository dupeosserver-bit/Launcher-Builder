import { describe, it, expect } from 'vitest';
import { startLoopRelay } from '../../../packages/ui/src/loopRelay';

const fakeVideo = (duration: number) => {
  const v = { duration, currentTime: 0, playing: false,
    play() { v.playing = true; return Promise.resolve(); }, pause() { v.playing = false; } };
  return v;
};
const frames = () => { let q: (() => void)[] = [];
  return { frame: (cb: () => void) => { q.push(cb); return q.length; }, cancel: () => { q = []; },
    step: async () => { const now = q; q = []; now.forEach(f => f()); await Promise.resolve(); await Promise.resolve(); } };
};

describe('startLoopRelay (vídeo en bucle sin negro)', () => {
  it('cerca del final arranca la otra copia desde 0 y la pone delante', async () => {
    const a = fakeVideo(10); const b = fakeVideo(10); a.playing = true; const f = frames(); const fronts: number[] = [];
    startLoopRelay([a, b] as any, n => fronts.push(n), f.frame, f.cancel);
    a.currentTime = 5; await f.step();
    expect(fronts).toEqual([]);
    a.currentTime = 9.8; b.currentTime = 4; await f.step();
    expect(fronts).toEqual([1]);
    expect(b.playing).toBe(true); expect(b.currentTime).toBe(0);
    expect(a.playing).toBe(false); expect(a.currentTime).toBe(0);
    b.currentTime = 9.9; await f.step();
    expect(fronts).toEqual([1, 0]);
  });

  it('al pararlo deja de relevar', async () => {
    const a = fakeVideo(10); const b = fakeVideo(10); const f = frames(); const fronts: number[] = [];
    const stop = startLoopRelay([a, b] as any, n => fronts.push(n), f.frame, f.cancel);
    stop(); a.currentTime = 9.9; await f.step();
    expect(fronts).toEqual([]);
  });
});
