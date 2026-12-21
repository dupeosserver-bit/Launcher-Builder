import { describe, it, expect } from 'vitest';
import { publishStatus } from '../src/main/instances';

describe('publishStatus (estado en Inicio y Mis proyectos)', () => {
  it('sin publicación es borrador', () => expect(publishStatus({ updatedAt: 1000 })).toBe('draft'));
  it('guardado justo al publicar sigue «Publicado»', () => expect(publishStatus({ publishedAt: 10_000, updatedAt: 11_000 })).toBe('published'));
  it('cambios guardados después de publicar = «Sin publicar»', () => expect(publishStatus({ publishedAt: 10_000, updatedAt: 60_000 })).toBe('unpublished'));
});
