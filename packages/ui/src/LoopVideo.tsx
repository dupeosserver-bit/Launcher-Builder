import { useEffect, useRef, useState } from 'react';
import { startLoopRelay } from './loopRelay';

/**
 * Vídeo en bucle sin cortes. El `loop` nativo de Chromium deja ver negro un instante al volver al inicio (tiene que
 * buscar y decodificar el primer cuadro). Aquí hay dos copias: cuando la visible está por terminar, la otra ya
 * está en el segundo 0, arranca y la tapa en cuanto pinta; la primera se rebobina en segundo plano.
 * `cover`: llena el contenedor (fondo); si no, ocupa el ancho y respeta la proporción (elemento del diseño).
 */
export type Sound = { muted: boolean; volume: number };
export function LoopVideo({ src, className, cover, fit = 'cover', position, sound }: { src: string; className?: string; cover?: boolean;
  /** Con `cover`: cómo se acomoda (cubrir o completo) y qué parte queda a la vista (object-position). */
  fit?: 'cover' | 'contain'; position?: string;
  /** Sin esto el video va en silencio (p. ej. en el editor del Builder). volume: 0-100. */ sound?: Sound | null }) {
  const refs = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)];
  const [front, setFront] = useState(0);
  const audible = useRef(sound); audible.current = sound;
  // Solo la copia visible suena; la otra (relevo) siempre en silencio.
  const applySound = (cur: number) => { const vids = refs.map(r => r.current); const s = audible.current;
    vids.forEach((v, i) => { if (!v) return; v.muted = i !== cur || !s || s.muted; if (s) v.volume = Math.min(1, Math.max(0, s.volume / 100)); }); };
  useEffect(() => { applySound(front); }, [sound?.muted, sound?.volume, front]);

  useEffect(() => {
    const [a, b] = refs.map(r => r.current); if (!a || !b) return;
    setFront(0);
    return startLoopRelay([a, b], cur => { setFront(cur); applySound(cur); });
  }, [src]);

  const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: cover ? fit : 'fill', objectPosition: position } as const;
  const base = cover ? fill : { display: 'block', width: '100%', height: 'auto' } as const;
  // `loop` se queda como respaldo: con la ventana minimizada requestAnimationFrame se pausa y no hay relevo.
  return <div className={className} style={cover ? undefined : { position: 'relative' }}>
    <video ref={refs[0]} src={src} style={base} autoPlay loop muted playsInline preload="auto" />
    <video ref={refs[1]} src={src} style={{ ...fill, opacity: front === 1 ? 1 : 0 }} loop muted playsInline preload="auto" />
  </div>;
}
