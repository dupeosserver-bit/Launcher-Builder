import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { InstanceStore } from '../src/main/instances';
import { PackSchema } from '@lp/core/src/pack/schema';

let root: string; let s: InstanceStore; let src: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-music-')); s = new InstanceStore(root);
  src = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-music-src-'));
  fs.writeFileSync(path.join(src, 'Tema Principal.mp3'), 'ID3'); fs.writeFileSync(path.join(src, 'lluvia.ogg'), 'OggS');
  fs.writeFileSync(path.join(src, 'virus.exe'), 'MZ');
});

describe('Música de fondo', () => {
  it('copia MP3/OGG al pack, rechaza lo demás y el pack sigue siendo válido', () => {
    const id = s.create('Serie');
    const r = s.addMusic(id, ['Tema Principal.mp3', 'lluvia.ogg', 'virus.exe'].map(f => path.join(src, f)));
    expect(r.rejected).toEqual(['virus.exe']);
    expect(r.draft.launcherUi.music.tracks).toHaveLength(2);
    for (const t of r.draft.launcherUi.music.tracks) expect(fs.existsSync(path.join(s.packDir(id), t))).toBe(true);
    expect(PackSchema.safeParse({ ...r.draft, minecraft: '1.20.1' }).success).toBe(true);
  });
  it('quitar una pista borra su archivo', () => {
    const id = s.create('Serie'); const [t] = s.addMusic(id, [path.join(src, 'lluvia.ogg')]).draft.launcherUi.music.tracks;
    const d = s.removeMusic(id, t);
    expect(d.launcherUi.music.tracks).toEqual([]); expect(fs.existsSync(path.join(s.packDir(id), t))).toBe(false);
    expect(() => s.removeMusic(id, t)).toThrow();
  });
  it('máximo 10 pistas', () => {
    const id = s.create('Serie');
    const files = Array.from({ length: 12 }, (_, i) => { const f = path.join(src, `p${i}.mp3`); fs.writeFileSync(f, 'ID3'); return f; });
    const r = s.addMusic(id, files); expect(r.draft.launcherUi.music.tracks).toHaveLength(10); expect(r.rejected).toHaveLength(2);
  });
  it('el pack no acepta música fuera de branding/music ni de internet', () => {
    const base = { schema: 1, id: 'serie', name: 'Serie', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 2048, maxMb: 4096 } };
    expect(PackSchema.safeParse({ ...base, launcherUi: { music: { tracks: ['https://ejemplo.com/a.mp3'] } } }).success).toBe(false);
    expect(PackSchema.safeParse({ ...base, launcherUi: { music: { tracks: ['branding/music/../../x.mp3'] } } }).success).toBe(false);
    expect(PackSchema.parse({ ...base }).launcherUi.music).toMatchObject({ tracks: [], volume: 40, autoplay: true });
  });
});
