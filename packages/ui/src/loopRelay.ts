/** Cuánto antes del final (s) empieza el relevo: suficiente para que el otro vídeo ya pinte su primer cuadro. */
export const LEAD = 0.35;

type Vid = Pick<HTMLVideoElement, 'duration' | 'currentTime' | 'play' | 'pause'>;

/**
 * Bucle sin negro con dos copias del mismo vídeo. El `loop` nativo de Chromium deja ver negro un instante al volver
 * al inicio; aquí, cuando la visible está por terminar, la otra arranca en el segundo 0 y la tapa en cuanto pinta.
 * `onSwap(front)` avisa qué copia (0 o 1) debe verse. Devuelve la función para parar el relevo.
 */
export function startLoopRelay(vids: [Vid, Vid], onSwap: (front: number) => void,
  frame: (cb: () => void) => number = requestAnimationFrame, cancel: (id: number) => void = cancelAnimationFrame): () => void {
  let cur = 0; let swapping = false; let raf = 0; let stopped = false;
  vids[1].pause();
  const tick = () => {
    const v = vids[cur]; const next = vids[1 - cur];
    if (!swapping && v.duration > LEAD * 2 && v.duration - v.currentTime < LEAD) {
      swapping = true; next.currentTime = 0;
      const swap = () => { if (stopped) return; cur = 1 - cur; onSwap(cur); v.pause(); v.currentTime = 0; swapping = false; };
      next.play().then(() => {
        const rvfc = (next as any).requestVideoFrameCallback;
        if (typeof rvfc === 'function') rvfc.call(next, swap); else swap();
      }, () => { swapping = false; });   // si no puede reproducirse, el loop nativo de `v` sigue funcionando
    }
    raf = frame(tick);
  };
  raf = frame(tick);
  return () => { stopped = true; cancel(raf); };
}
