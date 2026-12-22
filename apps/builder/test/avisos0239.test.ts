// 0.2.39: el aviso «Sin URL de actualización…» de Exportar se encimaba con el botón de arriba y el texto de abajo.
// Causa: .errors/.notice llevan relleno y borde, pero se usaban en un <small> (en línea); un recuadro en línea de varias
// líneas se dibuja por línea y no empuja a lo demás. Los avisos con recuadro tienen que ser bloques.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../src/renderer/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Declaraciones de la regla cuyo selector es exactamente `sel`. */
const rule = (sel: string) => {
  const m = css.match(new RegExp(`(^|\\})\\s*${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`, 'm'));
  return m ? m[2] : '';
};

describe('avisos con recuadro (0.2.39)', () => {
  for (const sel of ['.errors', '.notice']) {
    it(`${sel} es un bloque (no se encima aunque esté en un <small>)`, () => {
      expect(rule(sel)).toMatch(/display:\s*block/);
    });
  }
});
