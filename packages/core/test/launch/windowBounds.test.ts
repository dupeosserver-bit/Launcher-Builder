import { describe, it, expect } from 'vitest';
import { restoreBounds } from '../../src/launch/windowBounds';

const MIN = { width: 820, height: 520 };
const MAIN = { x: 0, y: 0, width: 1920, height: 1032 };
const SIDE = { x: -1080, y: -836, width: 1080, height: 1872 };

describe('ventana del launcher: tamaño y posición recordados', () => {
  it('devuelve lo guardado si cabe', () => {
    expect(restoreBounds({ x: 100, y: 80, width: 1200, height: 700, maximized: true }, [MAIN], MIN))
      .toEqual({ x: 100, y: 80, width: 1200, height: 700, maximized: true });
  });
  it('nada guardado o datos rotos: tamaño de siempre', () => {
    expect(restoreBounds(undefined, [MAIN], MIN)).toBeNull();
    expect(restoreBounds({ x: 'a', y: 0, width: 1, height: 1 }, [MAIN], MIN)).toBeNull();
  });
  it('en un monitor que ya no está: tamaño de siempre', () => {
    expect(restoreBounds({ x: -900, y: -500, width: 1100, height: 680 }, [MAIN], MIN)).toBeNull();
    expect(restoreBounds({ x: -1000, y: -500, width: 1000, height: 680 }, [MAIN, SIDE], MIN)).toMatchObject({ x: -1000, y: -500 });
  });
  it('más grande que la pantalla o más chico que el mínimo: se ajusta', () => {
    expect(restoreBounds({ x: 0, y: 0, width: 4000, height: 3000 }, [MAIN], MIN)).toEqual({ x: 0, y: 0, width: 1920, height: 1032, maximized: false });
    expect(restoreBounds({ x: 10, y: 10, width: 100, height: 100 }, [MAIN], MIN)).toMatchObject({ width: 820, height: 520 });
  });
  it('medio fuera de la pantalla: se mete dentro', () => {
    expect(restoreBounds({ x: 1500, y: 600, width: 1100, height: 680 }, [MAIN], MIN)).toMatchObject({ x: 820, y: 352 });
  });
});
