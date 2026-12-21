// 0.2.21: con el launcher abierto se vuelve a buscar actualización sola (cada pocos minutos o al volver a la ventana),
// pero nunca mientras se prepara o corre el juego ni más de una vez por minuto.
import { describe, it, expect } from 'vitest';
import { autoCheckDue } from '../../src/update/applyUpdate';

describe('autoCheckDue', () => {
  it('busca si pasó el tiempo mínimo y no se está jugando', () => {
    expect(autoCheckDue(0, 60_000, false)).toBe(true);
    expect(autoCheckDue(0, 59_999, false)).toBe(false);
  });
  it('nunca mientras se juega', () => {
    expect(autoCheckDue(0, 10 * 60_000, true)).toBe(false);
  });
  it('respeta otro intervalo', () => {
    expect(autoCheckDue(1000, 1000 + 5 * 60_000, false, 5 * 60_000)).toBe(true);
    expect(autoCheckDue(1000, 1000 + 4 * 60_000, false, 5 * 60_000)).toBe(false);
  });
});
