// «Diseño del menú» en el celular: el mismo lienzo y la misma barra de bloques del Builder, con el dedo
// (pointer events: arrastrar mueve, las asas cambian el tamaño). Pantalla principal y pantalla de entrada.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioPreview, BackgroundMedia, DiscordBlock, GalleryBlock, LayoutCanvas, LayoutToolbar, MascotBlock, NewsBlock, ProgressBlock, RequirementsBlock, ServerBlock, SocialsBlock, TextBlock, WinButtons, makeBackground, seriesAttrs, useMenuItem } from '@lp/ui';
import { BG_FITS, bgSettings, type BgFit, type BgFocus } from '../../../packages/core/src/pack/bgFit';
import { DEFAULT_LAYOUT, DEFAULT_LOGIN_LAYOUT, WIDGETS, normalizeLayout, normalizeLoginLayout, type Layout, type LayoutItem } from '../../../packages/core/src/layout/layout';
import type { Draft } from '../../builder/src/shared/draft';
import { fileUrl, type Project } from './cloud';

type Screen = 'main' | 'login';
const LOGIN_WIDGETS = WIDGETS.filter(w => w !== 'progress');

/** Ancho y alto originales de una imagen o video (null si no se pudo). */
export function measureMedia(url: string, video = /\.(mp4|webm)(\?|$)/i.test(url)): Promise<{ w: number; h: number } | null> {
  return new Promise(res => {
    const done = (w: number, h: number) => res(w > 0 && h > 0 ? { w: Math.round(w), h: Math.round(h) } : null);
    if (video) { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight); v.onerror = () => res(null); v.src = url; }
    else { const i = new Image(); i.onload = () => done(i.naturalWidth, i.naturalHeight); i.onerror = () => res(null); i.src = url; }
  });
}

const SHAPES = [{ id: 'pc', w: 16, h: 9 }, { id: 'tall', w: 9, h: 16 }, { id: 'half', w: 8, h: 9 }] as const;
/** Fondo: Automático / Llenar / Completa y el punto importante con el dedo (igual que en la PC). */
function BgFitPanel({ url, file, d, set }: { url: string; file: string; d: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const ui = d.launcherUi; const s = bgSettings(ui);
  const put = (p: { bgFit?: BgFit; bgFocus?: BgFocus; bgSize?: { w: number; h: number } }) => set({ ...d, launcherUi: { ...ui, ...p } });
  const video = /\.(mp4|webm)$/i.test(file);
  // Proyectos que no guardaron la medida: se mide una vez (Automático la necesita).
  useEffect(() => { if (!s.size) measureMedia(url, video).then(size => { if (size) put({ bgSize: size }); }); }, [url]);
  const focusAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pct = (v: number, max: number) => Math.round(Math.min(100, Math.max(0, (v / max) * 100)));
    put({ bgFocus: { x: pct(e.clientX - r.left, r.width), y: pct(e.clientY - r.top, r.height) } });
  };
  const bg = makeBackground(url, file, ui);
  return <div className="bgf">
    <b>{t('m.bg.mode')}</b>
    <div className="seg" role="radiogroup" aria-label={t('m.bg.mode')}>
      {BG_FITS.map(f => <button key={f} role="radio" aria-checked={s.fit === f} className={s.fit === f ? 'on' : ''} onClick={() => put({ bgFit: f })}>{t(`m.bg.fit.${f}`)}</button>)}
    </div>
    <small className="muted">{t(`m.bg.hint.${s.fit}`)}</small>
    {s.fit !== 'contain' && <>
      <b>{t('m.bg.focus')}</b>
      <div className="bgf-pick" role="slider" tabIndex={0} aria-label={t('m.bg.focus')} aria-valuetext={`${s.focus.x}% · ${s.focus.y}%`}
        aria-valuenow={s.focus.x} aria-valuemin={0} aria-valuemax={100}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); focusAt(e); }} onPointerMove={e => { if (e.buttons) focusAt(e); }}>
        {video ? <video src={url} muted playsInline preload="metadata" draggable={false} /> : <img src={url} alt="" draggable={false} />}
        <i style={{ left: `${s.focus.x}%`, top: `${s.focus.y}%` }} aria-hidden />
      </div>
      <small className="muted">{t('m.bg.focusHint')}</small>
    </>}
    <b>{t('m.bg.shapes')}</b>
    <div className="bgf-shapes">
      {SHAPES.map(sh => <figure key={sh.id}>
        <div className="bgf-shape" style={{ aspectRatio: `${sh.w} / ${sh.h}` }}><BackgroundMedia bg={bg} still /></div>
        <figcaption>{t(`m.bg.shape.${sh.id}`)}</figcaption>
      </figure>)}
    </div>
  </div>;
}

export function MenuEditor({ p, d, set, upload }: { p: Project; d: Draft; set: (d: Draft) => void; upload: (f: File, folder: string) => Promise<string | null> }) {
  const { t, i18n } = useTranslation();
  const ui = d.launcherUi;
  const [showBg, setShowBg] = useState(false);
  const [screen, setScreen] = useState<Screen>('main');
  const layout = screen === 'main' ? normalizeLayout(ui.layout) : normalizeLoginLayout(ui.loginLayout);
  const [selected, setSelected] = useState<string | null>(null);
  const change = (l: Layout) => set({ ...d, launcherUi: { ...ui, ...(screen === 'main' ? { layout: l } : { loginLayout: l, login: { ...ui.login, style: 'blocks' as const } }) } });
  const patchItem = (id: string, patch: Partial<LayoutItem>) => change({ ...layout, items: layout.items.map(i => i.id === id ? { ...i, ...patch } : i) });

  // Imágenes del proyecto (enlaces firmados de la nube) para ver el lienzo como en la PC.
  const [urls, setUrls] = useState<Record<string, string>>({});
  const wanted = [ui.logo, ui.background, ui.mascot, ...layout.items.flatMap(i => [i.src, ...(i.srcs ?? [])].map(s => s?.replace(/^pack:/, '')))].filter((s): s is string => !!s);
  useEffect(() => { let alive = true;
    Promise.all(wanted.filter(r => !urls[r]).map(async r => [r, await fileUrl(p, r)] as const)).then(list => {
      if (alive) setUrls(u => ({ ...u, ...Object.fromEntries(list.filter(([, v]) => v) as [string, string][]) })); });
    return () => { alive = false; }; }, [wanted.join('|')]);
  const media = (src?: string) => src ? urls[src.replace(/^pack:/, '')] ?? '' : '';
  const bgUrl = ui.background ? urls[ui.background] : undefined;
  const bg = makeBackground(bgUrl, ui.background, ui);

  // Integrados: el mismo dibujo que el launcher (MenuItem de @lp/ui).
  const builtin = useMenuItem({ logoUrl: ui.logo ? urls[ui.logo] : undefined, title: ui.title || d.name, playerName: 'Steve', features: ui.features,
    tier: { canChoose: d.performance.playerCanChoose, value: d.performance.defaultTier ?? 'medium' },
    play: { hint: !normalizeLayout(ui.layout).items.some(i => i.kind === 'progress' && !i.hidden) },
    login: { premiumOn: true, languages: ui.login?.languages !== false, lang: i18n.resolvedLanguage ?? i18n.language, keep: true } });
  const render = (it: LayoutItem) => {
    const own = builtin(it); if (own !== undefined) return own;
    switch (it.kind) {
      case 'news': return <NewsBlock items={(d.news ?? []).filter(n => !n.hidden)} />;
      case 'server': { const a = it.server ?? ui.server; return <ServerBlock address={a} status={a ? { online: true, players: 23, max: 100 } : null} />; }
      case 'requirements': return <RequirementsBlock req={ui.requirements ?? {}} />;
      case 'socials': return <SocialsBlock links={ui.socials ?? []} vertical={it.vertical} />;
      case 'discord': return <DiscordBlock members={ui.login?.discordInvite ? 30057 : null} />;
      case 'progress': return <ProgressBlock done={42} total={100} />;
      case 'mascot': return <MascotBlock url={ui.mascot ? urls[ui.mascot] : undefined} />;
      case 'text': return <TextBlock body={it.body} />;
      case 'gallery': return <GalleryBlock urls={(it.srcs ?? []).map(media).filter(Boolean)} />;
      case 'music': case 'volume': return <AudioPreview kind={it.kind} ui={ui} />;
      default: return null;
    }
  };

  // Elegir imagen/vídeo para un bloque: se sube a branding/layout/ y el bloque la usa (src «pack:…» como en la PC).
  const picker = useRef<HTMLInputElement>(null); const waiting = useRef<(f: File | null) => void>();
  const pickMedia = (kind: 'image' | 'video') => new Promise<string | null>(resolve => {
    const el = picker.current!; el.accept = kind === 'video' ? 'video/mp4,video/webm' : 'image/*';
    waiting.current = async file => resolve(file ? (await upload(file, 'layout').then(r => r ? `pack:${r}` : null)) : null);
    el.click();
  });

  // Lienzo con la proporción real de la ventana del launcher (1100×680), escalado al ancho del celular.
  const stage = useRef<HTMLDivElement>(null); const [scale, setScale] = useState(0.3);
  useLayoutEffect(() => { const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1100)); ro.observe(el); return () => ro.disconnect(); }, []);
  const sa = seriesAttrs(ui.style, ui.accentColor);

  return <div className="menu-ed">
    <div className="seg" role="tablist">
      {(['main', 'login'] as const).map(s => <button key={s} role="tab" aria-selected={screen === s} className={screen === s ? 'on' : ''}
        onClick={() => { setScreen(s); setSelected(null); }}>{s === 'main' ? t('m.menu.main') : t('m.menu.login')}</button>)}
    </div>
    {bgUrl && ui.background && <button aria-expanded={showBg} onClick={() => setShowBg(v => !v)}>{t('m.bg.button', { mode: t(`m.bg.fit.${bgSettings(ui).fit}`) })}</button>}
    {showBg && bgUrl && ui.background && <BgFitPanel url={bgUrl} file={ui.background} d={d} set={set} />}
    <div ref={stage} className={`m-stage ${sa.className}`} style={{ ...sa.style, height: 680 * scale }}>
      <div className="m-real" style={{ transform: `scale(${scale})` }}>
        <LayoutCanvas layout={layout} editing selected={selected} onSelect={setSelected} onMove={(id, x, y) => patchItem(id, { x, y })} onPatch={patchItem}
          render={render} background={bg} mediaUrl={media} playerName="Steve" winControls={<WinButtons />}>
          {!bg && <span className="lay-nobg">{t('m.menu.noBg')}</span>}
        </LayoutCanvas>
      </div>
    </div>
    <small className="muted">{t('m.menu.hint')}</small>
    <div className="m-toolbar">
      <LayoutToolbar docked layout={layout} selected={selected} defaultServer={ui.server} onSelect={setSelected} onChange={change} widgets={screen === 'login' ? LOGIN_WIDGETS : WIDGETS}
        onPickMedia={pickMedia} onReset={() => { change(screen === 'main' ? DEFAULT_LAYOUT : DEFAULT_LOGIN_LAYOUT); setSelected(null); }} />
    </div>
    <input ref={picker} type="file" hidden onChange={e => { const f = e.target.files?.[0] ?? null; e.target.value = ''; waiting.current?.(f); waiting.current = undefined; }} />
  </div>;
}
