import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { LayoutItem } from '@lp/core/src/layout/layout';
import { blockScale, elementRect, isShown, localText, menuScale, MENU_H, MENU_W, type MenuElement, type MenuLayout } from '@lp/core/src/layout/menuLayout';
import { BackgroundMedia, ElementView, WIN_ZONE, isTinted, layoutItemContent, type Background } from './LayoutCanvas';
import { LoopVideo, type Sound } from './LoopVideo';

export type MenuWidget = 'progress' | 'news' | 'servers' | 'skin';
type Props = {
  layout: MenuLayout;
  /** Idioma del jugador: los textos salen en español o en inglés. */
  lang: string;
  background?: Background;
  /** Bloques del diseño anterior (logo, saludo, JUGAR…): los dibuja la app, igual que en el lienzo de antes. */
  renderBlock: (item: LayoutItem) => ReactNode | null;
  /** Barra de progreso, noticias, lista de servidores y skin: los componentes que ya tiene cada app. */
  renderWidget: (kind: MenuWidget) => ReactNode | null;
  onAction?: (el: MenuElement) => void;
  onCustom?: (item: LayoutItem) => void;
  mediaUrl?: (src: string) => string;
  playerName?: string;
  sound?: (Sound & { bg: boolean }) | null;
  /** En el editor: los botones no hacen nada y los videos van en silencio. */
  editing?: boolean;
  /** JUGAR ocupado (preparando el juego): el botón se desactiva. */
  playBusy?: boolean;
  winControls?: ReactNode;
  className?: string;
  children?: ReactNode;
};

/** Pantalla principal dibujada con el editor visual: cada elemento pegado a su ancla, todo escalado con la ventana. */
export function MenuLayoutView({ layout, lang, background, renderBlock, renderWidget, onAction, onCustom, mediaUrl, playerName, sound, editing, playBusy, winControls, className, children }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ w: MENU_W, h: MENU_H });
  useLayoutEffect(() => {
    const el = area.current; if (!el) return;
    const put = () => setDim(d => d.w === el.clientWidth && d.h === el.clientHeight ? d : { w: el.clientWidth || MENU_W, h: el.clientHeight || MENU_H });
    put(); if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(put); ro.observe(el); return () => ro.disconnect();
  }, []);
  const k = menuScale(dim.w, dim.h);
  const live = editing ? null : sound;
  return <div ref={area} className={`lp-canvas mle-view ${editing ? 'mle-editing' : ''} ${className ?? ''}`}>
    <BackgroundMedia bg={background} sound={live?.bg ? live : null} />
    {layout.items.filter(el => isShown(el, dim.w)).map(el => {
      const r = elementRect(el, dim.w, dim.h);
      const body = elementBody(el, { lang, renderBlock, renderWidget, onAction, onCustom, mediaUrl, playerName, sound: live, editing: !!editing, playBusy });
      if (body == null) return null;
      const clip = ['image', 'video', 'news', 'servers', 'progress'].includes(el.type);
      return <div key={el.id} data-id={el.id} className={`mle-el mle-t-${el.type} ${clip ? 'mle-clip' : ''}`}
        style={{ left: r.left, top: r.top, width: el.w, height: el.h, transform: `scale(${k})`, zIndex: 2 + el.z, opacity: el.opacity,
          borderRadius: clip ? el.radius : undefined }}>{body}</div>;
    })}
    {winControls && <div className="lp-winzone" style={{ top: WIN_ZONE.top * k, right: WIN_ZONE.right * k, transform: `scale(${k})`, zIndex: 1200 }}
      onPointerDown={e => e.stopPropagation()}>{winControls}</div>}
    {children}
  </div>;
}

type BodyOpts = Pick<Props, 'lang' | 'renderBlock' | 'renderWidget' | 'onAction' | 'onCustom' | 'mediaUrl' | 'playerName' | 'playBusy'> & { sound?: Sound | null; editing: boolean };
const isVideo = (s: string) => /\.(mp4|webm)$/i.test(s);

function elementBody(el: MenuElement, o: BodyOpts): ReactNode | null {
  switch (el.type) {
    case 'block': {
      const it = el.block; if (!it) return null;
      const content = layoutItemContent(it, { editing: o.editing, render: o.renderBlock, onCustom: o.onCustom, mediaUrl: o.mediaUrl, playerName: o.playerName, sound: o.sound });
      if (content == null) return null;
      const tinted = isTinted(it);
      return <div className={`lp-item mle-block ${it.w ? 'sized' : ''} ${tinted ? 'tinted' : ''}`}
        style={{ width: it.w ? (it.w * MENU_W) / 100 : undefined, height: it.h ? (it.h * MENU_H) / 100 : undefined, opacity: it.opacity,
          ['--btn-bg' as any]: tinted ? it.color : undefined, transform: `rotate(${it.rotate ?? 0}deg) scale(${blockScale(el)})` }}>{content}</div>;
    }
    case 'image':
      return el.src && o.mediaUrl ? <img className="mle-fill" src={o.mediaUrl(el.src)} draggable={false} alt="" style={{ borderRadius: el.radius }} />
        : <div className="mle-empty" style={{ borderRadius: el.radius }} />;
    case 'video':
      return el.src && o.mediaUrl && isVideo(el.src) ? <LoopVideo className="mle-fill" src={o.mediaUrl(el.src)} cover sound={null} />
        : <div className="mle-empty mle-empty-video" style={{ borderRadius: el.radius }} />;
    case 'text':
      return <div className="mle-text" style={{ color: el.color ?? '#ffffff', fontSize: el.fontSize ?? 32 }}>{localText(el.text, o.lang)}</div>;
    case 'button': {
      const busy = el.action?.type === 'play' && o.playBusy;
      return <button type="button" className={`mle-btn ${el.hover ? 'mle-glow' : ''}`} disabled={busy}
        title={el.action?.type === 'url' ? el.action.url : undefined}
        style={{ background: el.color ?? 'var(--accent, #7c3aed)', color: el.textColor ?? '#ffffff', borderRadius: el.radius, fontSize: el.fontSize ?? 24 }}
        onClick={o.editing ? undefined : () => o.onAction?.(el)}>
        {el.action?.type === 'play' && <svg width="0.8em" height="0.8em" viewBox="0 0 24 24" aria-hidden><path d="M7 4v16l13-8z" fill="currentColor" /></svg>}
        <span>{busy ? '…' : localText(el.text, o.lang)}</span></button>;
    }
    case 'skin': {
      const fake: LayoutItem = { id: el.id, kind: 'player', x: 0, y: 0, scale: 1, opacity: 1 };
      return <div className="mle-fill mle-skin"><ElementView item={fake} playerName={o.playerName} /></div>;
    }
    case 'progress': case 'news': case 'servers': {
      const w = o.renderWidget(el.type); return w == null ? null : <div className="mle-fill mle-widget">{w}</div>;
    }
    default: return null;
  }
}
