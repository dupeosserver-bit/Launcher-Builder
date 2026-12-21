// Scroll infinito: cuando el final de la lista se acerca a la vista, se pide la página siguiente (una sola vez cada una).
import { useCallback, useEffect, useRef } from 'react';

/** Página a pedir ahora, o null. `asked` = última página ya pedida en esta búsqueda (no se pide dos veces). */
export function nextPage(s: { page: number; asked: number; more: boolean; loading: boolean; visible: boolean }): number | null {
  if (!s.visible || !s.more || s.loading) return null;
  return s.page + 1 > s.asked ? s.page + 1 : null;
}

/**
 * Devuelve el ref para el elemento «centinela» al final de la lista.
 * `resetKey`: cambia con cada búsqueda nueva (texto, filtros, fuente) para olvidar las páginas pedidas.
 * `root`: el contenedor con scroll (si la lista no usa el scroll de la página).
 */
export function useLoadMore(o: { page: number; more: boolean; loading: boolean; onLoad: (page: number) => void; resetKey: unknown;
  root?: React.RefObject<Element | null>; rootMargin?: string }) {
  const asked = useRef(0); const visible = useRef(false); const key = useRef(o.resetKey);
  if (key.current !== o.resetKey) { key.current = o.resetKey; asked.current = 0; }
  const latest = useRef(o); latest.current = o;
  const check = useCallback(() => {
    const s = latest.current;
    const p = nextPage({ page: s.page, asked: asked.current, more: s.more, loading: s.loading, visible: visible.current });
    if (p !== null) { asked.current = p; s.onLoad(p); }
  }, []);
  const obs = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((el: Element | null) => {
    obs.current?.disconnect(); obs.current = null; visible.current = false;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    obs.current = new IntersectionObserver(es => { visible.current = es.some(e => e.isIntersecting); check(); },
      { root: latest.current.root?.current ?? null, rootMargin: latest.current.rootMargin ?? '300px' });
    obs.current.observe(el);
  }, [check]);
  // Si tras cargar el final sigue a la vista (lista corta), se pide la siguiente sin esperar a que se mueva el scroll.
  useEffect(check, [o.page, o.loading, o.more, o.resetKey, check]);
  useEffect(() => () => obs.current?.disconnect(), []);
  return ref;
}
