// Celular: guardar mods de otro juego o el proyecto no debe pisar lo que la PC subió mientras tanto.
import { describe, it, expect, vi, beforeEach } from 'vitest';

let fresh: { data: Record<string, unknown> };   // lo que hay ahora en la nube
let written: Record<string, any> | null = null;
const table = {
  select: () => table, eq: () => table,
  single: async () => (written ? { data: { id: 'p1', ...written }, error: null } : { data: fresh, error: null }),
  update: (row: Record<string, unknown>) => { written = row; return table; },
};
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => table }) }));
vi.mock('@capacitor/core', () => ({ CapacitorHttp: {} }));
const { saveGameMods, saveProject, loadDraft } = await import('../../mobile/src/cloud');

const pcDraft = { name: 'De la PC', packVersion: '1.0.5', minecraft: '1.21.1', mods: [{ file: 'mods/nuevo.jar' }] };
const ref = (projectId: string) => ({ source: 'curseforge', projectId, title: projectId });

describe('nube del celular', () => {
  beforeEach(() => {
    written = null;
    fresh = { data: { v: 2, name: 'De la PC', draft: pcDraft, files: { 'branding/logo.png': { sha1: 'x', size: 1 } }, gameMods: [ref('a')], extra: 'pc' } };
  });
  it('saveGameMods mezcla con la fila recién leída, no con la que tenía el celular', async () => {
    const old = { id: 'p1', name: 'Viejo', game: 'skyrim', pack_version: '1.0.0', device: null, updated_at: '', data: { v: 2, draft: { name: 'Viejo' } } };
    await saveGameMods(old, [ref('a'), ref('b')]);
    expect(written!.data.draft).toEqual(pcDraft);
    expect(written!.data.files).toEqual(fresh.data.files);
    expect(written!.data.gameMods).toEqual([ref('a'), ref('b')]);
  });
  it('saveProject conserva los mods de otro juego y los campos que el celular no edita', async () => {
    const old = { id: 'p1', name: 'X', game: 'minecraft', pack_version: '1.0.0', device: null, updated_at: '', data: { v: 2, draft: { name: 'X' } } };
    await saveProject(old, { ...loadDraft(old), name: 'Desde el celular' }, {});
    expect(written!.data.draft.name).toBe('Desde el celular');
    expect(written!.data.gameMods).toMatchObject([ref('a')]);
    expect(written!.data.extra).toBe('pc');
  });
});
