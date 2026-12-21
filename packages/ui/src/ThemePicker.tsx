import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { startLoopRelay } from './loopRelay';
import { resolveBgFit } from '@lp/core/src/pack/bgFit';

// Temas de la interfaz (Ajustes → Apariencia). Cada app lo guarda en su propio localStorage (este PC).
export const THEMES = ['dark', 'light', 'system', 'gray', 'fusion', 'classic', 'vista', 'win11', 'contrast', 'ocean', 'violet'] as const;
export type ThemeId = (typeof THEMES)[number];
const KEY = 'theme';
// Muestra de cada tema: fondo, superficie y texto.
const SWATCH: Record<ThemeId, [string, string, string]> = {
  dark: ['#0B0B0F', '#1C1C23', '#ECECF1'], light: ['#F4F4F7', '#FFFFFF', '#16161C'], contrast: ['#000', '#000', '#fff'],
  ocean: ['#07121C', '#13263A', '#E6F1FA'], violet: ['#0F0A18', '#201733', '#EEE8FA'],
  system: ['linear-gradient(135deg, #0B0B0F 50%, #F4F4F7 50%)', '#888', '#888'], gray: ['#2b2b2b', '#404040', '#e8e8e8'],
  fusion: ['#e6e6e6', '#f7f7f7', '#1b1b1b'], classic: ['#c0c0c0', '#000080', '#000'], vista: ['linear-gradient(160deg, #e8f1fa, #8fb3d9)', '#ffffff', '#102033'],
  win11: ['#f3f3f3', '#fbfbfb', '#1a1a1a'],
};

let stopWallLoop: (() => void) | null = null;

// Fondo de la interfaz en modo «Automático»: con la ventana de forma muy distinta a la imagen (monitor vertical,
// media pantalla) se ve la imagen completa con la misma imagen difuminada detrás, en vez de un recorte enorme.
let wallSize: { w: number; h: number } | null = null; let wallFor = '';
const fitWall = () => document.documentElement.classList.toggle('wall-contain',
  resolveBgFit('auto', wallSize, { w: window.innerWidth, h: window.innerHeight }) === 'contain');
let wallListening = false;
function measureWall(url: string | null, video: boolean) {
  if (!wallListening && typeof window !== 'undefined') { window.addEventListener('resize', fitWall); wallListening = true; }
  if (!url || video) { wallSize = null; wallFor = ''; fitWall(); return; }
  if (wallFor === url) { fitWall(); return; }
  wallFor = url; wallSize = null; fitWall();
  const i = new Image(); i.onload = () => { if (wallFor === url) { wallSize = { w: i.naturalWidth, h: i.naturalHeight }; fitWall(); } }; i.src = url;
}

/** Fondo de pantalla de la interfaz (url o null) y cuánto se oscurece/aclara para leer bien (0–90 %). */
export function applyWallpaper(url: string | null, dim = 55): void {
  const r = document.documentElement; const video = !!url && isVideoUrl(url);
  // Video: dos <video> fijos detrás de todo (archivo original, «cover», en silencio) que se relevan para que el bucle
  // no pase por negro, y una capa encima con la atenuación.
  let v = document.getElementById('lp-wall-video') as HTMLVideoElement | null;
  let b = document.getElementById('lp-wall-video-b') as HTMLVideoElement | null;
  if (video) {
    if (!v || !b) { const mk = (id: string) => { const e = Object.assign(document.createElement('video'), { id, loop: true, muted: true, playsInline: true, preload: 'auto' });
        e.setAttribute('aria-hidden', 'true'); return e; };
      v = mk('lp-wall-video'); b = mk('lp-wall-video-b'); document.body.prepend(v); v.after(b);
      const shade = document.createElement('div'); shade.id = 'lp-wall-shade'; b.after(shade); }
    if (v.getAttribute('src') !== url) { const back = b; stopWallLoop?.(); back.style.opacity = '0'; v.src = url!; back.src = url!; v.play().catch(() => {});
      stopWallLoop = startLoopRelay([v, back], cur => { back.style.opacity = cur === 1 ? '1' : '0'; }); }
  } else { stopWallLoop?.(); stopWallLoop = null; v?.remove(); b?.remove(); document.getElementById('lp-wall-shade')?.remove(); }
  r.classList.toggle('has-wall-video', video);
  if (url) { r.style.setProperty('--wallpaper', video ? 'none' : `url("${url}")`); r.style.setProperty('--wall-dim', `${dim}%`); r.classList.add('has-wall'); }
  else { r.style.removeProperty('--wallpaper'); r.classList.remove('has-wall'); }
  measureWall(url, video);
}
const isVideoUrl = (u: string) => /\.(mp4|webm)(\?|$)/i.test(u);

/** Elegir/quitar un fondo de pantalla y su atenuación. Cada app decide dónde guarda la imagen. */
export function WallpaperPicker({ url, dim, onPick, onClear, onDim }: { url: string | null; dim: number; onPick: () => void; onClear: () => void; onDim: (v: number) => void }) {
  const { t } = useTranslation();
  return <div className="lp-wall">
    {url && isVideoUrl(url) ? <video className="lp-wall-thumb" src={url} autoPlay loop muted playsInline aria-hidden />
      : <span className="lp-wall-thumb" style={url ? { backgroundImage: `url("${url}")` } : undefined} />}
    <button onClick={onPick}>{url ? t('theme.wallChange') : t('theme.wallPick')}</button>
    {url && <button onClick={onClear}>{t('theme.wallRemove')}</button>}
    {url && <label>{t('theme.wallDim')} {dim}%<input type="range" min={0} max={90} step={5} value={dim} onChange={e => onDim(Number(e.target.value))} /></label>}
  </div>;
}

export function loadTheme(): ThemeId {
  try { const v = localStorage.getItem(KEY); return (THEMES as readonly string[]).includes(v ?? '') ? v as ThemeId : 'dark'; }
  catch { return 'dark'; }
}

export function applyTheme(id: ThemeId, save = true): void {
  document.documentElement.dataset.theme = id;
  if (save) try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento: dura hasta cerrar */ }
}

export function ThemePicker() {
  const { t } = useTranslation();
  const [cur, setCur] = useState<ThemeId>(loadTheme);
  return <div className="lp-themes" role="radiogroup" aria-label={t('theme.title')}>
    {THEMES.map(id => { const [bg, sf, tx] = SWATCH[id]; return (
      <button key={id} role="radio" aria-checked={cur === id} className={cur === id ? 'on' : ''} onClick={() => { applyTheme(id); setCur(id); }}>
        <span className="lp-swatch" style={{ background: bg, borderColor: sf }}><i style={{ background: sf }} /><b style={{ color: tx }}>Aa</b></span>
        <span>{t(`theme.${id}`)}</span>
      </button>); })}
  </div>;
}
