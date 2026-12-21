import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clampPct, isBuiltin, isElement, type Layout, type LayoutItem } from '@lp/core/src/layout/layout';
import { snapBox, type Box, type Guides } from '@lp/core/src/layout/align';
import { bgPosition, bgSettings, mediaRect, resolveBgFit, type BgSettings, type BgSize } from '@lp/core/src/pack/bgFit';
import { YT_ID_RE, youtubeThumb } from '@lp/core/src/pack/youtube';
import { Icon } from './icons';
import { LoopVideo, type Sound } from './LoopVideo';
import { YouTubeFrame } from './YouTubeFrame';

/** Fondo con video de YouTube: vertical = Shorts (9:16); sound/volume = lo que eligió el creador. */
export type YoutubeBg = { id: string; vertical?: boolean; sound?: boolean; volume?: number };
/** Fondo: imagen o video y, opcional, cómo se acomoda (modo, punto importante y medidas originales).
 *  youtube: video de YouTube encima; la imagen/video (url) queda de respaldo sin internet (url vacío = sin respaldo). */
export type Background = ({ type: 'image' | 'video'; url: string; youtube?: YoutubeBg } & Partial<BgSettings>) | null | undefined;

/** Fondo de YouTube de launcherUi (tolera datos raros: sin id válido no hay). */
export function youtubeBg(ui: { bgYoutube?: unknown } | null | undefined): YoutubeBg | undefined {
  const y = ui?.bgYoutube as YoutubeBg | undefined;
  return y && typeof y.id === 'string' && YT_ID_RE.test(y.id) ? { id: y.id, vertical: !!y.vertical, sound: !!y.sound, volume: y.volume ?? 50 } : undefined;
}

/** Fondo listo para mostrar a partir de su URL, el nombre del archivo (para saber si es video) y launcherUi. */
export function makeBackground(url: string | null | undefined, file: string | null | undefined, ui?: Parameters<typeof bgSettings>[0] & { bgYoutube?: unknown }): Background {
  const youtube = youtubeBg(ui);
  if (!url && !youtube) return null;
  return { type: url && /\.(mp4|webm)(\?|$)/i.test(file || url) ? 'video' : 'image', url: url ?? '', ...bgSettings(ui), ...(youtube ? { youtube } : {}) };
}

/** Cajas (en % del área) de los elementos dibujados en un lienzo: para alinear y para las guías magnéticas. */
export function measureBoxes(area: Element | null | undefined): Box[] {
  if (!area) return [];
  const r = area.getBoundingClientRect(); if (!r.width || !r.height) return [];
  return Array.from(area.querySelectorAll<HTMLElement>(':scope > .lp-item[data-id]')).map(el => {
    const b = el.getBoundingClientRect();
    return { id: el.dataset.id!, x: ((b.left + b.width / 2 - r.left) / r.width) * 100, y: ((b.top + b.height / 2 - r.top) / r.height) * 100,
      w: (b.width / r.width) * 100, h: (b.height / r.height) * 100 };
  });
}
type Props = {
  layout: Layout; editing: boolean; selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  /** Varios seleccionados (Shift/Ctrl + clic) para alinearlos o moverlos juntos. Sin esto, se elige uno solo. */
  selectedIds?: string[];
  onSelectIds?: (ids: string[]) => void;
  /** Mover varios de una vez (una sola escritura). */
  onMoveMany?: (pos: Record<string, { x: number; y: number }>) => void;
  /** Cambios de tamaño hechos con las asas (ancho w en % o escala). */
  onPatch?: (id: string, patch: Partial<LayoutItem>) => void;
  /** Contenido de cada botón integrado; null = no se muestra (función desactivada por el creador). */
  render: (item: LayoutItem) => ReactNode | null;
  onCustom?: (item: LayoutItem) => void;
  background?: Background;
  /** src de un elemento (pack:… / player:…) → URL que puede cargar esta app. */
  mediaUrl?: (src: string) => string;
  /** Nombre del jugador para el render de su skin (elemento "personaje"). */
  playerName?: string;
  /** Sonido del launcher (bocina): sin esto todo va en silencio (editor). bg = el video de fondo suena. */
  sound?: (Sound & { bg: boolean }) | null;
  /** Minimizar/cerrar arriba a la derecha (launcher: los reales; Builder: de muestra). Nada del diseño queda debajo. */
  winControls?: ReactNode;
  children?: ReactNode;
};

/** Tamaño del diseño: la ventana del launcher al abrir. Los elementos se dibujan a esta medida y se escalan juntos. */
export const DESIGN_W = 1100, DESIGN_H = 680;
/** Escala de los elementos en un lienzo de w×h: la misma proporción que en el diseño (en el Builder vale 1). */
export const canvasScale = (w: number, h: number) => w > 0 && h > 0 ? Math.min(w / DESIGN_W, h / DESIGN_H) : 1;
/** Zona de minimizar/cerrar en px del diseño (desde arriba a la derecha) y aire que se deja debajo. */
export const WIN_ZONE = { top: 12, right: 12, w: 76, h: 40, gap: 8 };
/** Cuánto bajar (px del lienzo) un elemento cuya caja pisa la zona de minimizar/cerrar; 0 = no la pisa. */
export function winNudge(box: { left: number; top: number; right: number; bottom: number }, canvasW: number, k: number, zoneW = WIN_ZONE.w): number {
  const z = { left: canvasW - (WIN_ZONE.right + zoneW) * k, top: WIN_ZONE.top * k, right: canvasW - WIN_ZONE.right * k, bottom: (WIN_ZONE.top + WIN_ZONE.h) * k };
  const hit = box.left < z.right && box.right > z.left && box.top < z.bottom && box.bottom > z.top;
  return hit ? Math.ceil(z.bottom + WIN_ZONE.gap * k - box.top) : 0;
}

// Silueta local para el personaje si no hay internet o el nombre no tiene skin.
const PLAYER_FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 32"><g fill="#6b4f3a"><rect x="4" y="0" width="8" height="8"/></g><rect x="4" y="8" width="8" height="12" fill="#2f8fcf"/><rect x="0" y="8" width="4" height="12" fill="#c69c7b"/><rect x="12" y="8" width="4" height="12" fill="#c69c7b"/><rect x="4" y="20" width="4" height="12" fill="#3b3f9e"/><rect x="8" y="20" width="4" height="12" fill="#3b3f9e"/></svg>');
const isVideo = (s: string) => /\.(mp4|webm)$/i.test(s);

/** Elementos libres: imagen/GIF/vídeo, título, personaje y panel/separador. */
export function ElementView({ item, mediaUrl, playerName, sound }: { item: LayoutItem; mediaUrl?: (src: string) => string; playerName?: string; sound?: Sound | null }) {
  switch (item.kind) {
    case 'media': {
      if (!item.src || !mediaUrl) return <div className="lp-panel lp-media-empty" />;
      const url = mediaUrl(item.src);
      return isVideo(item.src) ? <LoopVideo className="lp-media" src={url} sound={item.sound ? sound : null} /> : <img className="lp-media" src={url} draggable={false} />;
    }
    case 'title': return <span className="lp-title" style={{ color: item.color }}>{item.label}</span>;
    case 'player': return <img className="lp-media lp-player" draggable={false} alt={playerName}
      src={playerName ? `https://mc-heads.net/body/${encodeURIComponent(playerName)}/right` : PLAYER_FALLBACK}
      onError={e => { const el = e.currentTarget; if (el.src !== PLAYER_FALLBACK) el.src = PLAYER_FALLBACK; }} />;
    case 'panel': return <div className="lp-panel" style={{ background: item.color }} />;
    default: return null;
  }
}

/** Fondo que nunca se estira: «Llenar» recorta respetando el punto importante; «Completa» muestra la imagen entera
 *  con la misma imagen difuminada detrás; «Automático» elige según la forma de la caja (se recalcula al cambiar de tamaño). */
/** still: sin reproductor de YouTube (miniaturas de vista previa); se ve la imagen de respaldo o la miniatura del video. */
export function BackgroundMedia({ bg, sound, still }: { bg: Background; sound?: Sound | null; still?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState<BgSize | null>(null);
  const yt = bg?.youtube;
  const [ytState, setYtState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => setYtState('loading'), [yt?.id]);
  const measure = bg?.fit === 'auto' || (!!yt && !still);
  useLayoutEffect(() => {
    const el = box.current; if (!el || !measure) return;
    const put = () => setBoxSize({ w: el.clientWidth, h: el.clientHeight });
    put();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(put); ro.observe(el); return () => ro.disconnect();
  }, [measure, bg?.url, yt?.id]);
  if (!bg) return null;
  const ytRatio: BgSize = yt?.vertical ? { w: 9, h: 16 } : { w: 16, h: 9 };
  const focus = bg.focus ?? { x: 50, y: 50 };
  // Respaldo: la imagen/video normal; sin él, la miniatura del video de YouTube.
  const fb = bg.url ? { type: bg.type, url: bg.url, size: bg.size } : yt ? { type: 'image' as const, url: youtubeThumb(yt.id), size: ytRatio } : null;
  const showYt = !!yt && !still && ytState !== 'failed';
  const ytMode = resolveBgFit(bg.fit ?? 'fill', ytRatio, boxSize);
  const mode = showYt && ytState === 'ready' ? ytMode : resolveBgFit(bg.fit ?? 'fill', fb?.size, boxSize);
  const contain = mode === 'contain';
  const pos = contain ? '50% 50%' : bgPosition(focus);
  const img = fb ? `url("${fb.url}")` : '';
  const rect = boxSize && boxSize.w > 0 ? mediaRect(boxSize, ytRatio, ytMode, focus) : null;
  const ytMuted = !sound || sound.muted || !yt?.sound;
  return <div ref={box} className={`lp-bg lp-bg-${mode}`} data-bg-fit={mode}>
    {fb && !(showYt && ytState === 'ready') && <>
      {contain && (fb.type === 'video'
        ? <video className="lp-bg-blur" src={fb.url} autoPlay loop muted playsInline aria-hidden />
        : <div className="lp-bg-blur" style={{ backgroundImage: img }} />)}
      {fb.type === 'video'
        ? <LoopVideo className="lp-bg-main" src={fb.url} cover fit={contain ? 'contain' : 'cover'} position={pos} sound={sound} />
        : <div className="lp-bg-main" style={{ backgroundImage: img, backgroundSize: contain ? 'contain' : 'cover', backgroundPosition: pos }} />}
    </>}
    {showYt && <div className="lp-bg-yt" style={{ opacity: ytState === 'ready' ? 1 : 0 }}>
      {ytMode === 'contain' && <div className="lp-bg-blur" style={{ backgroundImage: `url("${youtubeThumb(yt!.id)}")` }} />}
      <YouTubeFrame id={yt!.id} loop muted={ytMuted} volume={((yt!.volume ?? 50) * (sound?.volume ?? 100)) / 100}
        style={rect ? { position: 'absolute', left: rect.left, top: rect.top, width: rect.width, height: rect.height, border: 0 }
          : { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
        onReady={() => setYtState('ready')} onFail={() => setYtState('failed')} />
    </div>}
  </div>;
}

/** Botón personalizado (enlace o carpeta) o, sin acción, un texto libre. */
export function CustomButton({ item, onClick }: { item: LayoutItem; onClick?: () => void }) {
  if (!item.action) return <span className="lp-text">{item.label}</span>;
  return <button className="lp-custom" onClick={onClick} title={item.action.type === 'url' ? item.action.url : undefined}>
    {item.icon && <Icon id={item.icon} />}{item.label && <span>{item.label}</span>}</button>;
}

/** Contenido de un bloque del diseño (lo mismo en este lienzo y en el editor visual de 0.2.25). null = no se muestra. */
export function layoutItemContent(it: LayoutItem, o: { editing: boolean; render: (item: LayoutItem) => ReactNode | null; onCustom?: (item: LayoutItem) => void;
  mediaUrl?: (src: string) => string; playerName?: string; sound?: Sound | null }): ReactNode | null {
  const raw = it.kind === 'custom' ? <CustomButton item={it} onClick={o.editing ? undefined : () => o.onCustom?.(it)} />
    : isElement(it.kind) ? <ElementView item={it} mediaUrl={o.mediaUrl} playerName={o.playerName} sound={o.sound} /> : o.render(it);   // integrados y bloques: los dibuja la app
  if (raw == null) return null;
  // Botón por defecto o propio con imagen: se ve la imagen y el botón real queda encima, invisible (sigue funcionando).
  const skinned = !!it.src && (isBuiltin(it.kind) || it.kind === 'custom') && o.mediaUrl;
  return skinned ? <div className="lp-skinned"><img className="lp-skin" src={o.mediaUrl!(it.src!)} draggable={false} />{raw}</div> : raw;
}
/** Botón por defecto o propio con color propio. */
export const isTinted = (it: LayoutItem) => !!it.color && (isBuiltin(it.kind) || it.kind === 'custom');

type Drag = { id: string; mode: 'move' | 'l' | 'r' | 'corner'; sx: number; sy: number; x: number; y: number; w?: number; h?: number; scale: number;
  ox: number; oy: number; ow: number; oh: number; oscale: number; panel: boolean; moved: boolean;
  /** Al mover: la caja del que se arrastra, las de los demás (guías) y los que se mueven con él (varios seleccionados). */
  box?: Box; others?: Box[]; group?: { id: string; ox: number; oy: number }[]; guides?: Guides };

// Arrastre con pointer events (ratón, táctil y lápiz) sobre posiciones en %: funciona igual en cualquier tamaño de
// ventana. Las asas laterales cambian el ancho (simétrico, el centro no se mueve) y la de la esquina el tamaño.
// Durante el arrastre todo es local; al soltar se confirma con onMove/onPatch (una sola escritura).
export function LayoutCanvas({ layout, editing, selected, onSelect, onMove, selectedIds, onSelectIds, onMoveMany, onPatch, render, onCustom, background, mediaUrl, playerName, sound, winControls, children }: Props) {
  const live = editing ? null : sound;   // el editor siempre en silencio
  const area = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const size = () => area.current!.getBoundingClientRect();
  // Escala del diseño (1100×680) a este lienzo: en ventanas más grandes todo crece junto, sin cambiar de lugar.
  const [dim, setDim] = useState({ w: DESIGN_W, h: DESIGN_H });
  useLayoutEffect(() => {
    const el = area.current; if (!el) return;
    const put = () => setDim(d => d.w === el.clientWidth && d.h === el.clientHeight ? d : { w: el.clientWidth || DESIGN_W, h: el.clientHeight || DESIGN_H });
    put(); if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(put); ro.observe(el); return () => ro.disconnect();
  }, []);
  const k = canvasScale(dim.w, dim.h);
  // Elementos que pisarían minimizar/cerrar: se bajan lo justo (igual en el Builder y en el launcher).
  const [nudge, setNudge] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const el = area.current; if (!el || !winControls) { if (Object.keys(nudge).length) setNudge({}); return; }
    const r = el.getBoundingClientRect(); const sx = r.width / (el.clientWidth || r.width || 1);   // escala de la vista previa del Builder
    // Maximizada sale también «Restaurar»: la zona es tan ancha como los botones que hay (px del diseño).
    const zoneW = Math.max(WIN_ZONE.w, el.querySelector<HTMLElement>(':scope > .lp-winzone')?.offsetWidth ?? 0);
    const next: Record<string, number> = {};
    for (const node of Array.from(el.querySelectorAll<HTMLElement>(':scope > .lp-item[data-id]'))) {
      const id = node.dataset.id!; if (drag?.id === id) { if (nudge[id]) next[id] = nudge[id]; continue; }
      const b = node.getBoundingClientRect(); const cur = nudge[id] ?? 0;
      const box = { left: (b.left - r.left) / sx, right: (b.right - r.left) / sx, top: (b.top - r.top) / sx - cur, bottom: (b.bottom - r.top) / sx - cur };
      const n = winNudge(box, el.clientWidth, k, zoneW); if (n) next[id] = n;
    }
    if (JSON.stringify(next) !== JSON.stringify(nudge)) setNudge(next);
  });

  const ids = selectedIds ?? (selected ? [selected] : []);
  const start = (e: React.PointerEvent, it: LayoutItem, mode: Drag['mode']) => {
    if (!editing || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    // Shift/Ctrl + clic: suma o quita de la selección (para alinear varios).
    if (mode === 'move' && onSelectIds && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      onSelectIds(ids.includes(it.id) ? ids.filter(i => i !== it.id) : [...ids, it.id]); return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = size(); const box = (e.currentTarget as HTMLElement).closest('.lp-item')!.getBoundingClientRect();
    // Ancho actual en % sin la escala (es lo que se guarda en w).
    const ow = it.w ?? (box.width / it.scale / r.width) * 100;
    // Si es parte de varios seleccionados, se mueven todos juntos.
    const inGroup = mode === 'move' && !!onMoveMany && ids.length > 1 && ids.includes(it.id);
    const group = inGroup ? layout.items.filter(i => i.id !== it.id && ids.includes(i.id)).map(i => ({ id: i.id, ox: i.x, oy: i.y })) : undefined;
    const boxes = mode === 'move' ? measureBoxes(area.current) : [];
    const mine = boxes.find(b => b.id === it.id);
    setDrag({ id: it.id, mode, sx: e.clientX, sy: e.clientY, x: it.x, y: it.y, w: it.w, h: it.h, scale: it.scale, ox: it.x, oy: it.y, ow,
      oh: it.h ?? (box.height / r.height) * 100, oscale: it.scale, panel: it.kind === 'panel', moved: false,
      box: mine && { ...mine, x: it.x, y: it.y }, others: boxes.filter(b => b.id !== it.id && !group?.some(g => g.id === b.id)), group });
    if (!inGroup) onSelect(it.id);
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return; const r = size();
    const dx = ((e.clientX - drag.sx) / r.width) * 100; const dy = ((e.clientY - drag.sy) / r.height) * 100;
    if (drag.mode === 'move') {
      let x = clampPct(drag.ox + dx), y = clampPct(drag.oy + dy), guides: Guides | undefined;
      // Guías magnéticas (Alt = mover libre): se pega al centro y a bordes/centros de los demás (6 px de margen).
      if (drag.box && !e.altKey) ({ x, y, guides } = snapBox({ ...drag.box, x, y }, drag.others ?? [], { x: (6 / r.width) * 100, y: (6 / r.height) * 100 }));
      setDrag({ ...drag, x, y, guides, moved: true });
    }
    // Esquina: en paneles cambia el alto; en el resto, el tamaño.
    else if (drag.mode === 'corner' && drag.panel) setDrag({ ...drag, h: Math.min(100, Math.max(0.2, Math.round((drag.oh + dy) * 10) / 10)), moved: true });
    else if (drag.mode === 'corner') setDrag({ ...drag, scale: Math.min(5, Math.max(0.3, Math.round((drag.oscale + (e.clientX - drag.sx) / 200) * 20) / 20)), moved: true });
    else setDrag({ ...drag, w: Math.min(100, Math.max(3, Math.round((drag.ow + (drag.mode === 'r' ? 2 : -2) * dx / drag.oscale) * 10) / 10)), moved: true });
  };
  const up = () => {
    if (drag && !drag.moved && drag.group) onSelect(drag.id);   // clic sin mover sobre uno de varios: queda solo ese
    if (drag?.moved) {
      if (drag.mode === 'move' && drag.group?.length && onMoveMany) onMoveMany(Object.fromEntries([[drag.id, { x: drag.x, y: drag.y }],
        ...drag.group.map(g => [g.id, { x: clampPct(g.ox + drag.x - drag.ox), y: clampPct(g.oy + drag.y - drag.oy) }])]));
      else if (drag.mode === 'move') onMove(drag.id, drag.x, drag.y);
      else onPatch?.(drag.id, drag.mode === 'corner' ? (drag.panel ? { h: drag.h } : { scale: drag.scale }) : { w: drag.w });
    }
    setDrag(null);
  };
  // Teclado: flechas mueven el seleccionado (Shift = pasos grandes).
  const key = (e: React.KeyboardEvent) => {
    if (!editing || !selected) return;
    const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const v = d[e.key]; if (!v) return; e.preventDefault();
    const s = e.shiftKey ? 5 : 0.5;
    if (ids.length > 1 && onMoveMany) return onMoveMany(Object.fromEntries(layout.items.filter(i => ids.includes(i.id))
      .map(i => [i.id, { x: clampPct(i.x + v[0] * s), y: clampPct(i.y + v[1] * s) }])));
    const it = layout.items.find(i => i.id === selected); if (!it) return;
    onMove(it.id, clampPct(it.x + v[0] * s), clampPct(it.y + v[1] * s));
  };
  const handle = (it: LayoutItem, mode: Drag['mode']) =>
    <span className={`lp-h lp-h-${mode}`} onPointerDown={e => start(e, it, mode)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;

  return <div ref={area} className={`lp-canvas ${editing ? 'editing' : ''}`} tabIndex={editing ? 0 : -1} onKeyDown={key}
    onPointerDown={() => editing && onSelect(null)}>
    <BackgroundMedia bg={background} sound={live?.bg ? live : null} />
    {layout.items.map(it => {
      if (it.hidden) return null;
      const content = layoutItemContent(it, { editing, render, onCustom, mediaUrl, playerName, sound: live });
      if (content == null) return null;
      const tinted = isTinted(it);
      const d = drag?.id === it.id ? drag : null;
      const g = drag?.moved ? drag.group?.find(m => m.id === it.id) : undefined;   // se mueve junto con el arrastrado
      const x = d?.x ?? (g ? clampPct(g.ox + drag!.x - drag!.ox) : it.x), y = d?.y ?? (g ? clampPct(g.oy + drag!.y - drag!.oy) : it.y);
      const w = d ? d.w : it.w, h = d ? d.h : it.h, scale = d?.scale ?? it.scale;
      const sel = editing && (selected === it.id || ids.includes(it.id));
      // Ancho/alto en % del diseño (no de la ventana): con la escala k quedan igual que en el diseño.
      const dy = nudge[it.id] ?? 0;
      return <div key={it.id} data-id={it.id} className={`lp-item ${sel ? 'sel' : ''} ${w ? 'sized' : ''} ${tinted ? 'tinted' : ''}`}
        style={{ left: `${x}%`, top: `${y}%`, width: w ? `${(w * DESIGN_W) / 100}px` : undefined, height: h ? `${(h * DESIGN_H) / 100}px` : undefined, opacity: it.opacity,
          zIndex: 2 + (it.z ?? 0), ['--btn-bg' as any]: tinted ? it.color : undefined,
          transform: `translate(-50%, calc(-50% + ${dy}px)) rotate(${it.rotate ?? 0}deg) scale(${scale * k})` }}
        onPointerDown={e => start(e, it, 'move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {content}
        {sel && onPatch && ids.length <= 1 && <>{handle(it, 'l')}{handle(it, 'r')}{handle(it, 'corner')}</>}
      </div>;
    })}
    {drag?.moved && drag.guides && <>{drag.guides.x.map(v => <i key={`x${v}`} className="lp-guide lp-guide-v" style={{ left: `${v}%` }} aria-hidden />)}
      {drag.guides.y.map(v => <i key={`y${v}`} className="lp-guide lp-guide-h" style={{ top: `${v}%` }} aria-hidden />)}</>}
    {winControls && <div className="lp-winzone" style={{ top: WIN_ZONE.top * k, right: WIN_ZONE.right * k, transform: `scale(${k})` }}
      onPointerDown={e => e.stopPropagation()}>{winControls}</div>}
    {children}
  </div>;
}
