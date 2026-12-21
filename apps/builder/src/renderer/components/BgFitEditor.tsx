// Ajustes del fondo del launcher: modo (Automático / Llenar / Completa), punto importante y cómo se ve en
// tres formas de pantalla (PC, monitor vertical y media pantalla). Nunca se estira.
import { useTranslation } from 'react-i18next';
import { BackgroundMedia, makeBackground } from '@lp/ui';
import { BG_FITS, bgSettings, type BgFit, type BgFocus } from '@lp/core/src/pack/bgFit';
import type { Draft } from '../../shared/draft';

const SHAPES = [{ id: 'pc', w: 16, h: 9 }, { id: 'tall', w: 9, h: 16 }, { id: 'half', w: 8, h: 9 }] as const;

/** Mide una imagen o video (ancho y alto originales). null si no se pudo. */
export function measureMedia(url: string): Promise<{ w: number; h: number } | null> {
  return new Promise(res => {
    const done = (w: number, h: number) => res(w > 0 && h > 0 ? { w: Math.round(w), h: Math.round(h) } : null);
    if (/\.(mp4|webm)(\?|$)/i.test(url)) {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight); v.onerror = () => res(null); v.src = url;
    } else {
      const i = new Image(); i.onload = () => done(i.naturalWidth, i.naturalHeight); i.onerror = () => res(null); i.src = url;
    }
  });
}

export function BgFitEditor({ url, draft, set }: { url: string; draft: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const ui = draft.launcherUi;
  const s = bgSettings(ui);
  const put = (p: { bgFit?: BgFit; bgFocus?: BgFocus }) => set({ ...draft, launcherUi: { ...ui, ...p } });
  const video = /\.(mp4|webm)(\?|$)/i.test(url);
  const focusAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pct = (v: number, max: number) => Math.round(Math.min(100, Math.max(0, (v / max) * 100)));
    put({ bgFocus: { x: pct(e.clientX - r.left, r.width), y: pct(e.clientY - r.top, r.height) } });
  };
  const nudge = (e: React.KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
    const m = d[e.key]; if (!m) return; e.preventDefault();
    put({ bgFocus: { x: Math.min(100, Math.max(0, s.focus.x + m[0])), y: Math.min(100, Math.max(0, s.focus.y + m[1])) } });
  };
  const bg = makeBackground(url, url, ui);
  return <div className="bgf">
    <div className="field"><span>{t('ui.bg.mode')}</span>
      <div className="st-seg" role="radiogroup" aria-label={t('ui.bg.mode')}>
        {BG_FITS.map(f => <button key={f} role="radio" aria-checked={s.fit === f} className={s.fit === f ? 'on' : ''} onClick={() => put({ bgFit: f })}>{t(`ui.bg.fit.${f}`)}</button>)}
      </div></div>
    <small className="muted">{t(`ui.bg.fitHint.${s.fit}`)}</small>
    {s.fit !== 'contain' && <>
      <b className="bgf-label">{t('ui.bg.focus')}</b>
      <div className="bgf-pick" role="slider" tabIndex={0} aria-label={t('ui.bg.focus')} aria-valuetext={`${s.focus.x}% · ${s.focus.y}%`}
        aria-valuenow={s.focus.x} aria-valuemin={0} aria-valuemax={100}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); focusAt(e); }}
        onPointerMove={e => { if (e.buttons) focusAt(e); }} onKeyDown={nudge}>
        {video ? <video src={url} muted playsInline preload="metadata" draggable={false} /> : <img src={url} alt="" draggable={false} />}
        <i style={{ left: `${s.focus.x}%`, top: `${s.focus.y}%` }} aria-hidden />
      </div>
      <small className="muted">{t('ui.bg.focusHint')}</small>
    </>}
    <b className="bgf-label">{t('ui.bg.shapes')}</b>
    <div className="bgf-shapes">
      {SHAPES.map(sh => <figure key={sh.id}>
        <div className="bgf-shape" style={{ aspectRatio: `${sh.w} / ${sh.h}` }}><BackgroundMedia bg={bg} still /></div>
        <figcaption>{t(`ui.bg.shape.${sh.id}`)}</figcaption>
      </figure>)}
    </div>
  </div>;
}
