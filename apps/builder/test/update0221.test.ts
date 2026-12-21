// 0.2.21: un .exe exportado sin URL de actualización nunca se actualiza (el launcher no sabe dónde buscar).
// Con «Mi servidor (VPS)» en Ajustes, Exportar pone sola la URL del VPS si el proyecto no tiene ninguna.
import { describe, it, expect } from 'vitest';
import { defaultUpdateUrl, newDraft } from '../src/shared/draft';

const VPS = 'https://updates.ejemplo.org/mi-serie/manifest.json';

describe('defaultUpdateUrl', () => {
  it('sin URL y con VPS: pone la del VPS', () => {
    expect(defaultUpdateUrl(newDraft('Mi serie'), VPS)?.updateUrl).toBe(VPS);
  });
  it('con una URL propia no la cambia', () => {
    const d = { ...newDraft('Mi serie'), updateUrl: 'https://github.com/a/b/releases/latest/download/manifest.json' };
    expect(defaultUpdateUrl(d, VPS)).toBeNull();
  });
  it('sin VPS no hay nada que poner', () => {
    expect(defaultUpdateUrl(newDraft('Mi serie'), null)).toBeNull();
  });
});
