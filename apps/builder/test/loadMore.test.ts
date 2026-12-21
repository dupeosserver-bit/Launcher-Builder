import { it, expect } from 'vitest';
import { nextPage } from '@lp/ui/src/useLoadMore';

const base = { page: 0, asked: 0, more: true, loading: false, visible: true };

it('pide la página siguiente cuando el final está a la vista', () => {
  expect(nextPage(base)).toBe(1);
  expect(nextPage({ ...base, page: 3, asked: 3 })).toBe(4);
});
it('no pide dos veces la misma página', () => {
  expect(nextPage({ ...base, asked: 1 })).toBeNull();
});
it('no pide si está cargando, si no hay más o si el final no se ve', () => {
  expect(nextPage({ ...base, loading: true })).toBeNull();
  expect(nextPage({ ...base, more: false })).toBeNull();
  expect(nextPage({ ...base, visible: false })).toBeNull();
});
