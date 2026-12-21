// Mini barra de música (elemento «Música / Reproductor» del Diseño del menú): miniatura, reproducir/pausar, siguiente y
// bocina con volumen. La misma en el launcher del jugador y en la vista previa del Builder (allí sin acciones).
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const SpeakerIcon = ({ off = false }: { off?: boolean }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
  <path d="M4 9h4l5-4v14l-5-4H4z" />{off ? <path d="M17 9l5 6M22 9l-5 6" /> : <><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></>}</svg>;

const PlayIcon = ({ paused }: { paused: boolean }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
  {paused ? <path d="M7 5v14l12-7z" /> : <path d="M7 5h4v14H7zM13 5h4v14h-4z" />}</svg>;
const NextIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M5 5v14l10-7zM16 5h3v14h-3z" /></svg>;

/** Vista previa (Builder y celular) de los elementos «Música» y «Volumen»: lo mismo que decide el launcher. Sin música
 *  ni nada que suene no se ven; sin música pero con sonido (video de fondo), solo la bocina. */
export function AudioPreview({ kind, ui, layouts = [], thumb }: { kind: 'music' | 'volume'; ui: any; layouts?: ({ items?: { sound?: boolean }[] } | undefined)[];
  thumb?: (id: string) => string }) {
  const yt: string[] = ui?.music?.youtube ?? []; const tracks: string[] = ui?.music?.tracks ?? [];
  const n = tracks.length + yt.length;
  const audible = n > 0 || !!ui?.bgSound || !!ui?.bgYoutube?.sound || [ui?.layout, ui?.loginLayout, ...layouts].some(l => l?.items?.some((i: any) => i.sound));
  const speaker = <span className="lp-snd-still"><SpeakerIcon /></span>;
  if (kind === 'music' && n > 0) return <MusicPill thumb={!tracks.length && yt[0] && thumb ? thumb(yt[0]) : null} paused={false} onNext={n > 1 ? undefined : null} speaker={speaker} />;
  return audible ? speaker : null;
}

/** thumb: miniatura del video de YouTube (o null = nota musical). onNext null = una sola pista. speaker: la bocina. */
export function MusicPill({ thumb, paused, onToggle, onNext, speaker, className = '' }: { thumb: string | null; paused: boolean;
  onToggle?: () => void; onNext?: (() => void) | null; speaker: ReactNode; className?: string }) {
  const { t } = useTranslation();
  const still = !onToggle;   // vista previa: botones de muestra, no se enfocan
  return <div className={`mus-pill ${className}`} role="group" aria-label={t('layout.music.player')}>
    {thumb ? <img src={thumb} alt="" draggable={false} /> : <span className="mus-note" aria-hidden>♪</span>}
    <button tabIndex={still ? -1 : undefined} aria-label={t(paused ? 'layout.music.play' : 'layout.music.pause')} title={t(paused ? 'layout.music.play' : 'layout.music.pause')}
      onClick={onToggle}><PlayIcon paused={paused} /></button>
    {onNext !== null && <button tabIndex={still ? -1 : undefined} aria-label={t('layout.music.next')} title={t('layout.music.next')} onClick={onNext}><NextIcon /></button>}
    {speaker}
  </div>;
}
