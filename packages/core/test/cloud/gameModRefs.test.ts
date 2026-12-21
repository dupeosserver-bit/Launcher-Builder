import { describe, it, expect } from 'vitest';
import { pendingGameMods, readGameMods } from '../../src/cloud/gameModRefs';

describe('Mods de otros juegos guardados desde el celular', () => {
  const list = readGameMods({ gameMods: [
    { source: 'nexus', projectId: '100', title: 'A', addedAt: 'x' },
    { source: 'curseforge', projectId: '200', title: 'B', addedAt: 'x' },
    { source: 'thunderstore', projectId: 'autor/paquete', title: 'C', addedAt: 'x' },
  ] });
  it('la PC muestra solo los que todavía no bajó', () => {
    expect(pendingGameMods(list, ['nexus:100', 'modrinth:200']).map(r => r.title)).toEqual(['B', 'C']);
  });
  it('si ya bajó todos, no queda ninguno pendiente', () => {
    expect(pendingGameMods(list, ['nexus:100', 'curseforge:200', 'thunderstore:autor/paquete'])).toEqual([]);
  });
});
