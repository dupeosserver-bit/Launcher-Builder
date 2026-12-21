// 0.2.27: PCs con gráficos básicos. El creador puede apagar la detección y marcar resource packs como pesados.
import { it, expect } from 'vitest';
import { newDraft, normalizeDraft } from '../src/shared/draft';
import { parsePack } from '@lp/core/src/pack/schema';
import { heavyPackFiles } from '@lp/core/src/options/lowEnd';
import { mergeModpackDraft } from '../src/main/modpackUpdate';

const rp = (file: string, heavy?: boolean) => ({ source: 'embedded' as const, file: `resourcepacks/${file}`, sha1: 'b'.repeat(40), ...(heavy === undefined ? {} : { heavy }) });

it('la detección viene encendida (también en proyectos viejos) y se puede apagar', () => {
  expect(newDraft('X').performance.autoLowEnd).toBe(true);
  const old = { ...newDraft('X'), performance: { defaultTier: null, playerCanChoose: true } } as any;
  expect(normalizeDraft(old).performance).toEqual({ defaultTier: null, playerCanChoose: true, autoLowEnd: true });
  const off = { ...newDraft('X'), performance: { defaultTier: null, playerCanChoose: false, autoLowEnd: false } };
  expect(parsePack({ ...off, id: 'x1', minecraft: '1.20.1' }).performance.autoLowEnd).toBe(false);
});

it('«pesado» llega al pack exportado y lo marcado por el creador manda sobre el nombre', () => {
  const d = { ...newDraft('X'), id: 'x1', minecraft: '1.20.1', resourcePacks: [rp('FreshAnimations_v1.11.2_1.20+.zip', false), rp('Low Shield.zip', true), rp('Better-Leaves-9.6.zip')] };
  const p = parsePack(d);
  expect(p.resourcePacks.map(f => f.heavy)).toEqual([false, true, undefined]);
  expect(heavyPackFiles(p)).toEqual(['Low Shield.zip', 'Better-Leaves-9.6.zip']);
});

it('«Actualizar desde modpack» conserva lo marcado como pesado si el archivo no cambió', () => {
  const cur = { ...newDraft('X'), resourcePacks: [rp('Low Shield.zip', true)] };
  const inc = { ...newDraft('X'), resourcePacks: [rp('Low Shield.zip')] };
  expect(mergeModpackDraft(cur, inc).resourcePacks[0].heavy).toBe(true);
});
