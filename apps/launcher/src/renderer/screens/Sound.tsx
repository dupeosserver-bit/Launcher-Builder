// Música de fondo del launcher y bocina del jugador (silencio + volumen). Suenan los archivos del pack (lp-asset://) y,
// si el creador los puso, videos de YouTube (reproductor oculto). La música se detiene al pulsar JUGAR.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MusicPill, YouTubeFrame } from '@lp/ui';
import { youtubeThumb } from '@lp/core/src/pack/youtube';

export type SoundState = { muted: boolean; volume: number };
const trackUrl = (rel: string) => `lp-asset://pack/${rel}`;

const SpeakerIcon = ({ off }: { off: boolean }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
  <path d="M4 9h4l5-4v14l-5-4H4z" />{off ? <path d="M17 9l5 6M22 9l-5 6" /> : <><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></>}</svg>;

/** Bocina: clic = silenciar/activar; al pasar el ratón (o con el teclado) aparece la barra de volumen. */
export function SoundButton({ sound, onChange }: { sound: SoundState; onChange: (s: SoundState) => void }) {
  const { t } = useTranslation();
  const off = sound.muted || sound.volume === 0;
  return <div className="snd">
    <button className="snd-btn" aria-pressed={!sound.muted} aria-label={t(sound.muted ? 'sound.unmute' : 'sound.mute')} title={t(sound.muted ? 'sound.unmute' : 'sound.mute')}
      onClick={() => onChange({ ...sound, muted: !sound.muted, volume: sound.muted && sound.volume === 0 ? 40 : sound.volume })}><SpeakerIcon off={off} /></button>
    <input className="snd-vol" type="range" min={0} max={100} value={sound.volume} aria-label={t('sound.volume')}
      onChange={e => onChange({ muted: false, volume: Number(e.target.value) })} />
  </div>;
}

/** Sección «Sonido» de los Ajustes del jugador. */
export function SoundSettings({ sound, onChange }: { sound: SoundState; onChange: (s: SoundState) => void }) {
  const { t } = useTranslation();
  return <section className="card">
    <h4>{t('sound.title')}</h4>
    <label className="check"><input type="checkbox" checked={sound.muted} onChange={() => onChange({ ...sound, muted: !sound.muted })} /> {t('sound.muteAll')}</label>
    <label className="snd-row">{t('sound.volume')}<input type="range" min={0} max={100} value={sound.volume} disabled={sound.muted}
      onChange={e => onChange({ ...sound, volume: Number(e.target.value) })} /><output>{sound.volume} %</output></label>
  </section>;
}

type Track = { kind: 'file'; rel: string } | { kind: 'yt'; id: string };
/** Controles de la mini barra (elemento «Música» del diseño). */
export type MusicCtl = { thumb: string | null; paused: boolean; toggle: () => void; next: (() => void) | null };
/** Música con archivos y enlaces de YouTube en una sola lista. Vive en App (no se corta al pasar de la entrada al menú):
 *  frame = reproductor de YouTube oculto (1 px) que se pone siempre en el mismo sitio; ctl = lo que muestra la mini barra
 *  (el elemento «Música / Reproductor» del Diseño del menú). Si un video de YouTube falla, pasa al siguiente. */
export function useMusicPlayer({ files, youtube, active, sound, shuffle, onResume }: { files: string[]; youtube: string[]; active: boolean;
  sound: SoundState | null; shuffle: boolean; onResume?: () => void }): { frame: ReactNode; ctl: MusicCtl | null } {
  const { t } = useTranslation();
  const list: Track[] = [...files.map(rel => ({ kind: 'file' as const, rel })), ...youtube.map(id => ({ kind: 'yt' as const, id }))];
  const sig = list.map(x => x.kind === 'file' ? x.rel : x.id).join('|');
  const [idx, setIdx] = useState(() => shuffle && list.length ? Math.floor(Math.random() * list.length) : 0);
  const [paused, setPaused] = useState(false);
  const [bad, setBad] = useState<Set<string>>(new Set());
  const audio = useRef<HTMLAudioElement | null>(null);
  const cur = list[idx % Math.max(1, list.length)];
  const playing = active && !paused && !!sound && !sound.muted;
  const next = () => setIdx(i => {
    const ok = list.map((x, n) => ({ x, n })).filter(({ x }) => x.kind === 'file' || !bad.has(x.id));
    if (ok.length <= 1) return ok[0]?.n ?? i;
    if (shuffle) { const o = ok.filter(o => o.n !== i); return o[Math.floor(Math.random() * o.length)].n; }
    return (ok.find(o => o.n > i) ?? ok[0]).n;
  });
  useEffect(() => { setIdx(shuffle && list.length ? Math.floor(Math.random() * list.length) : 0); setBad(new Set()); }, [sig]);
  // Archivos: un <audio> que se cambia de pista.
  useEffect(() => {
    if (cur?.kind !== 'file') { audio.current?.pause(); return; }
    const a = audio.current ?? (audio.current = new Audio()); a.preload = 'auto';
    if (!a.src.endsWith(cur.rel)) a.src = trackUrl(cur.rel);
    a.onended = () => { if (list.length > 1) next(); else { a.currentTime = 0; a.play().catch(() => {}); } };
    if (sound) a.volume = Math.min(1, Math.max(0, sound.volume / 100));
    if (playing) a.play().catch(() => {}); else a.pause();
  }, [cur?.kind === 'file' ? cur.rel : null, playing, sound?.volume]);
  useEffect(() => () => { audio.current?.pause(); if (audio.current) audio.current.src = ''; }, []);
  if (!list.length || !cur) return { frame: null, ctl: null };
  const allBad = !files.length && youtube.every(id => bad.has(id));
  const frame = cur.kind === 'yt' && !bad.has(cur.id) ? <YouTubeFrame key={cur.id} id={cur.id} loop={list.length === 1} muted={!sound || sound.muted}
    volume={sound?.volume ?? 40} playing={playing} title={t('layout.music.player')}
    style={{ position: 'fixed', left: 0, bottom: 0, width: 1, height: 1, opacity: 0, border: 0, pointerEvents: 'none' }}
    onEnded={next} onFail={() => { setBad(b => new Set(b).add(cur.id)); if (list.length > 1) next(); }} /> : null;
  // La mini barra sale siempre que el creador puso música (como en el diseño): detenida (al jugar) o si YouTube falló, en pausa;
  // al pulsar reproducir vuelve a intentarlo.
  const stoppedNow = !active || allBad;
  const ctl: MusicCtl = { thumb: cur.kind === 'yt' ? youtubeThumb(cur.id) : null, paused: paused || stoppedNow,
    toggle: () => { if (stoppedNow) { if (allBad) setBad(new Set()); onResume?.(); setPaused(false); } else setPaused(p => !p); },
    next: list.length > 1 ? next : null };
  return { frame, ctl };
}

/** El elemento «Música / Reproductor»: la mini barra con la bocina; sin música (pero con algo que suene), solo la bocina. */
export function MusicElement({ ctl, sound, audible, onSound, className }: { ctl: MusicCtl | null; sound: SoundState | null; audible: boolean;
  onSound: (s: SoundState) => void; className?: string }) {
  if (!sound) return null;
  if (ctl) return <MusicPill className={className} thumb={ctl.thumb} paused={ctl.paused} onToggle={ctl.toggle} onNext={ctl.next}
    speaker={<SoundButton sound={sound} onChange={onSound} />} />;
  return audible ? <div className={className}><SoundButton sound={sound} onChange={onSound} /></div> : null;
}
