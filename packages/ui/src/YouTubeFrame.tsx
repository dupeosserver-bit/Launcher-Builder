// Reproductor de YouTube (youtube-nocookie.com) sin controles, manejado por postMessage (sin cargar scripts de YouTube
// en la app). Avisa cuándo está listo, cuándo terminó y si falló (sin internet, video bloqueado o sin respuesta).
import { useEffect, useRef } from 'react';
import { YT_EMBED_ORIGIN, youtubeEmbedUrl } from '@lp/core/src/pack/youtube';

type Props = { id: string; loop?: boolean; muted: boolean; volume: number; playing?: boolean; className?: string; style?: React.CSSProperties;
  title?: string; onReady?: () => void; onEnded?: () => void; onFail?: () => void; timeoutMs?: number };

export function YouTubeFrame({ id, loop, muted, volume, playing = true, className, style, title, onReady, onEnded, onFail, timeoutMs = 12000 }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  // api = ya acepta órdenes (onReady); ready = ya reprodujo de verdad (recién ahí se muestra: un video que no deja
  // incrustarse manda onReady y luego onError 150/153, y no debe verse ese cuadro de error).
  const api = useRef(false); const ready = useRef(false);
  const cbs = useRef({ onReady, onEnded, onFail }); cbs.current = { onReady, onEnded, onFail };
  const want = useRef({ muted, volume, playing }); want.current = { muted, volume, playing };
  const cmd = (func: string, args: unknown[] = []) =>
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), YT_EMBED_ORIGIN);
  const apply = () => {
    if (!api.current) return; const w = want.current;
    cmd('setVolume', [Math.round(Math.min(100, Math.max(0, w.volume)))]); cmd(w.muted ? 'mute' : 'unMute'); cmd(w.playing ? 'playVideo' : 'pauseVideo');
  };
  useEffect(apply, [muted, volume, playing]);

  useEffect(() => {
    api.current = false; ready.current = false; let failed = false;
    const fail = () => { if (failed) return; failed = true; ready.current = false; cbs.current.onFail?.(); };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { fail(); return; }
    // Sin reproducir a tiempo (sin red, bloqueado o en pausa desde el inicio sin respuesta): respaldo.
    const timer = window.setTimeout(() => { if (!ready.current && (want.current.playing || !api.current)) fail(); }, timeoutMs);
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== YT_EMBED_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let d: any; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (d?.event === 'onError') { clearTimeout(timer); fail(); return; }
      if (d?.event === 'onReady' && !api.current) { api.current = true; apply(); }
      const state = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
      if (!ready.current && !failed && state === 1) { ready.current = true; clearTimeout(timer); cbs.current.onReady?.(); }
      if (state === 0) cbs.current.onEnded?.();
    };
    const offline = () => { clearTimeout(timer); fail(); };
    window.addEventListener('message', onMsg); window.addEventListener('offline', offline);
    // «listening»: pide al reproductor que mande sus eventos (lo mismo que hace la API oficial).
    const hello = window.setInterval(() => { if (api.current) return clearInterval(hello);
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT_EMBED_ORIGIN); }, 500);
    return () => { clearTimeout(timer); clearInterval(hello); window.removeEventListener('message', onMsg); window.removeEventListener('offline', offline); };
  }, [id, loop]);

  return <iframe ref={frame} className={className} style={style} title={title ?? 'YouTube'} src={youtubeEmbedUrl(id, { loop })}
    allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" tabIndex={-1} aria-hidden />;
}
