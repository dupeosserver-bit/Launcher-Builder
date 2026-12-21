// Editor visual del menú (0.2.25, estilo FancyMenu): pantalla completa con barra de menús, elementos a la izquierda,
// lienzo con cuadrícula en medio, capas flotantes, propiedades a la derecha y barra de abajo (zoom, deshacer, vista).
// Trabaja sobre una copia local; «Guardar diseño» la pone en el proyecto (launcherUi.menuLayout) y el autoguardado hace el resto.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { MenuLayoutView, NewsBlock, alertDialog, confirmDialog, makeBackground, seriesAttrs, WinButtons, type MenuWidget } from '@lp/ui';
import { isBuiltin, isWidget, normalizeLayout, type LayoutItem } from '@lp/core/src/layout/layout';
import {
  ANCHORS, BUTTON_ACTIONS, MENU_TYPES, MenuLayoutSchema, VIEWS, anchorFrac, duplicateElement, elementRect, isShown, localText, menuScale, migrateLayout, moveLayer,
  newMenuElement, normalizeMenuLayout, reanchor, rectToElement, snapGrid, snapRect, type Anchor, type MenuElement, type MenuLayout, type MenuRect,
} from '@lp/core/src/layout/menuLayout';
import { b, type StepProps } from '../api';
import { mediaUrlFor, useBlockRender, type Img } from './blocks';

type View = keyof typeof VIEWS;
type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type Drag = { id: string; mode: 'move' | Handle; sx: number; sy: number; r0: MenuRect; others: MenuRect[]; moved: boolean };
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const GRID = 25;
const ICON: Record<string, ReactNode> = {
  image: <path d="M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01" />, text: <path d="M5 6h14M12 6v13" />,
  button: <path d="M3 8h18v8H3zM8 12h8" />, progress: <path d="M3 10h18v4H3zM3 12h10" />, news: <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />,
  skin: <path d="M12 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM6 20c0-4 3-6 6-6s6 2 6 6" />, servers: <path d="M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01" />,
  video: <path d="M3 6h13v12H3zM16 10l5-3v10l-5-3" />, block: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
};
const Svg = ({ d, size = 16 }: { d: ReactNode; size?: number }) =>
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>;
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

export function MenuEditor({ id, draft, set, onClose }: StepProps & { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const ui = draft.launcherUi;
  // Diseño de partida: el guardado o, si no hay, el de antes convertido (se ve igual).
  const initial = useMemo(() => normalizeMenuLayout(ui.menuLayout) ?? migrateLayout(normalizeLayout(ui.layout)), []);
  const [doc, setDoc] = useState<MenuLayout>(initial);
  const [saved, setSaved] = useState(() => (ui.menuLayout ? JSON.stringify(initial) : ''));
  const dirty = JSON.stringify(doc) !== saved;
  const hist = useRef<{ past: MenuLayout[]; future: MenuLayout[]; key?: string; at: number }>({ past: [], future: [], at: 0 });
  const [, bump] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View>('pc');
  const [zoom, setZoom] = useState(0.8); const [autoZoom, setAutoZoom] = useState(true);
  const [grid, setGrid] = useState(true); const [snap, setSnap] = useState(true); const [anchors, setAnchors] = useState(false);
  const [showLayers, setShowLayers] = useState(true); const [showProps, setShowProps] = useState(true);
  const [preview, setPreview] = useState(false); const [toast, setToast] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null); const [search, setSearch] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null); const [live, setLive] = useState<MenuElement | null>(null);
  const [guides, setGuides] = useState<{ gx: number[]; gy: number[] }>({ gx: [], gy: [] });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const clip = useRef<MenuElement | null>(null);
  const [img, setImg] = useState<Img>({});
  useEffect(() => { b.branding(id).then(setImg); }, [id]);
  const { w: W, h: H } = VIEWS[view]; const k = menuScale(W, H);
  const items = live ? doc.items.map(e => (e.id === live.id ? live : e)) : doc.items;
  const current = items.find(e => e.id === sel) ?? null;

  // --- cambios con deshacer/rehacer (key: varios cambios seguidos del mismo campo cuentan como uno) ---
  const commit = (next: MenuLayout, key?: string) => {
    const h = hist.current; const now = Date.now();
    if (!(key && h.key === key && now - h.at < 1200)) { h.past.push(doc); if (h.past.length > 200) h.past.shift(); }
    h.future = []; h.key = key; h.at = now; setDoc(next); bump(n => n + 1);
  };
  const patch = (elId: string, p: Partial<MenuElement>, key?: string) => commit({ ...doc, items: doc.items.map(e => (e.id === elId ? { ...e, ...p } : e)) }, key);
  const undo = () => { const h = hist.current; const prev = h.past.pop(); if (!prev) return; h.future.push(doc); h.key = undefined; setDoc(prev); bump(n => n + 1); };
  const redo = () => { const h = hist.current; const nx = h.future.pop(); if (!nx) return; h.past.push(doc); h.key = undefined; setDoc(nx); bump(n => n + 1); };
  const add = (el: MenuElement) => { commit({ ...doc, items: [...doc.items, el] }); setSel(el.id); return el; };
  const remove = (elId: string | null) => { if (!elId) return; commit({ ...doc, items: doc.items.filter(e => e.id !== elId) }); setSel(null); };
  const duplicate = (elId: string | null) => { const el = doc.items.find(e => e.id === elId); if (el) add(duplicateElement(doc.items, el)); };
  const paste = () => { const c = clip.current; if (c) { const el = duplicateElement(doc.items, c); clip.current = el; add(el); } };

  const pickMedia = async (el: MenuElement) => {
    const r = await b.pickLayoutMedia(id, el.type === 'video' ? 'video' : 'image');
    if (r?.error) return alertDialog(r.error);
    return r?.src as string | undefined;
  };
  const addType = async (type: (typeof MENU_TYPES)[number], at?: { x: number; y: number }) => {
    const el = add(newMenuElement(doc.items, type, at));
    setMenu(null);
    if (type === 'image' || type === 'video') {
      const src = await pickMedia(el);
      if (src) setDoc(d => ({ ...d, items: d.items.map(e => (e.id === el.id ? { ...e, src } : e)) }));
    }
  };

  // --- guardar y salir ---
  const draftRef = useRef(draft); draftRef.current = draft;
  const save = () => {
    const ok = MenuLayoutSchema.safeParse(doc);
    if (!ok.success) { void alertDialog(t('mle.invalid', { msg: ok.error.issues[0]?.message ?? '' })); return; }
    const d = draftRef.current; set({ ...d, launcherUi: { ...d.launcherUi, menuLayout: doc } }); setSaved(JSON.stringify(doc)); };
  const close = async () => {
    if (dirty) {
      const keep = await confirmDialog(t('mle.closeAsk'), { ok: t('mle.save'), cancel: t('mle.discard') });
      if (keep) save();
    }
    onClose();
  };
  const stopUsing = async () => {
    if (!(await confirmDialog(t('mle.stopAsk'), { ok: t('mle.stopOk'), cancel: t('dialog.cancel') }))) return;
    const d = draftRef.current; const { menuLayout: _drop, ...rest } = d.launcherUi;
    set({ ...d, launcherUi: rest as typeof d.launcherUi }); onClose();
  };
  const rebuild = async () => {
    if (!(await confirmDialog(t('mle.rebuildAsk')))) return;
    commit(migrateLayout(normalizeLayout(draftRef.current.launcherUi.layout))); setSel(null);
  };

  // --- teclado ---
  const keyRef = useRef<(e: KeyboardEvent) => void>();
  keyRef.current = e => {
    if (typing(e.target) || preview) return;
    const ctrl = e.ctrlKey || e.metaKey; const kk = e.key.toLowerCase();
    if (ctrl && kk === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (ctrl && (kk === 'y' || (kk === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (ctrl && kk === 'c' && current) { clip.current = current; }
    else if (ctrl && kk === 'v') { e.preventDefault(); paste(); }
    else if (ctrl && kk === 'd') { e.preventDefault(); duplicate(sel); }
    else if (ctrl && kk === 's') { save(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && current) { e.preventDefault(); remove(current.id); }
    else if (e.key === 'Escape') { setMenu(null); setSel(null); }
    else if (e.key.startsWith('Arrow') && current && !current.locked) {
      e.preventDefault(); const s = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key as 'ArrowLeft']!;
      patch(current.id, { x: current.x + d[0], y: current.y + d[1] }, `arrow-${current.id}`);
    }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current?.(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);

  // --- zoom automático: la pantalla entera cabe en el centro ---
  const center = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = center.current; if (!el || !autoZoom) return;
    const fit = () => setZoom(Math.max(0.2, Math.min(2, Math.min((el.clientWidth - 80 - (showLayers && !preview ? 290 : 0)) / W, (el.clientHeight - 110) / H))));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [W, H, autoZoom, showProps, showLayers, preview]);
  const setZoomManual = (z: number) => { setAutoZoom(false); setZoom(Math.max(0.2, Math.min(3, Math.round(z * 100) / 100))); };

  // --- arrastrar y redimensionar ---
  const stage = useRef<HTMLDivElement>(null);
  const stagePoint = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };
  const startDrag = (e: React.PointerEvent, el: MenuElement, mode: Drag['mode']) => {
    if (e.button !== 0) return; e.stopPropagation(); e.preventDefault(); setSel(el.id); setMenu(null);
    if (el.locked) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const others = doc.items.filter(o => o.id !== el.id && isShown(o, W)).map(o => elementRect(o, W, H));
    setDrag({ id: el.id, mode, sx: e.clientX, sy: e.clientY, r0: elementRect(el, W, H), others, moved: false });
  };
  const onMove = (e: React.PointerEvent) => {
    setCursor((p => ({ x: Math.round(p.x / k), y: Math.round(p.y / k) }))(stagePoint(e)));
    if (!drag) return;
    const el = doc.items.find(x => x.id === drag.id); if (!el) return;
    let dx = (e.clientX - drag.sx) / zoom, dy = (e.clientY - drag.sy) / zoom;
    const g = GRID * k; const useGrid = snap && !e.altKey;
    let r: MenuRect = { ...drag.r0 }; let gd = { gx: [] as number[], gy: [] as number[] };
    if (drag.mode === 'move') {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }   // Mayús: en línea recta
      r.left += dx; r.top += dy;
      // Primero las guías (centro, bordes y otros elementos); en el eje que no se pegó a nada, la cuadrícula.
      if (!e.altKey) { const s = snapRect(r, drag.others, W, H, 6 / zoom); r = s.rect; gd = { gx: s.gx, gy: s.gy }; }
      if (useGrid && !gd.gx.length) r.left = snapGrid(r.left, g);
      if (useGrid && !gd.gy.length) r.top = snapGrid(r.top, g);
    } else {
      const m = drag.mode; let { left, top, w, h } = drag.r0; const right = left + w, bottom = top + h;
      let L = left, T = top, R = right, B = bottom;
      if (m.includes('w')) L = left + dx; if (m.includes('e')) R = right + dx;
      if (m.includes('n')) T = top + dy; if (m.includes('s')) B = bottom + dy;
      if (useGrid) { if (m.includes('w')) L = snapGrid(L, g); if (m.includes('e')) R = snapGrid(R, g); if (m.includes('n')) T = snapGrid(T, g); if (m.includes('s')) B = snapGrid(B, g); }
      const min = 8 * k;
      if (R - L < min) { if (m.includes('w')) L = R - min; else R = L + min; }
      if (B - T < min) { if (m.includes('n')) T = B - min; else B = T + min; }
      if (e.shiftKey && m.length === 2) {   // Mayús en una esquina: misma proporción
        const ratio = w / h; const nh = (R - L) / ratio;
        if (m.includes('n')) T = B - nh; else B = T + nh;
      }
      r = { left: L, top: T, w: R - L, h: B - T };
    }
    setGuides(gd);
    setLive({ ...el, ...rectToElement(el.anchor, r, W, H) });
    if (!drag.moved) setDrag({ ...drag, moved: true });
  };
  const onUp = () => {
    if (drag?.moved && live) patch(live.id, { x: live.x, y: live.y, w: live.w, h: live.h });
    setDrag(null); setLive(null); setGuides({ gx: [], gy: [] });
  };
  // Soltar un elemento del panel en el lienzo: queda donde se soltó.
  const onDrop = (e: React.DragEvent) => {
    const type = e.dataTransfer.getData('text/mle-type') as (typeof MENU_TYPES)[number];
    if (!MENU_TYPES.includes(type)) return; e.preventDefault();
    const p = stagePoint(e); void addType(type, { x: (p.x - W / 2) / k, y: (p.y - H / 2) / k });
  };

  // --- dibujo: bloques de antes y componentes de muestra (los mismos que en el paso) ---
  const render = useBlockRender(id, draft, img, [normalizeLayout(ui.layout)]);
  const fake = (kind: LayoutItem['kind']): LayoutItem => ({ id: `mle-${kind}`, kind, x: 0, y: 0, scale: 1, opacity: 1 });
  // Novedades completas (todas, con su texto entero y scroll), igual que en el launcher exportado.
  const widget = (w: MenuWidget) => w === 'skin' ? null : w === 'news' ? <NewsBlock items={(draft.news ?? []).filter(n => !n.hidden)} full />
    : render(fake(w === 'servers' ? 'server' : w));
  const bg = makeBackground(img.background, img.background, ui);
  const sa = seriesAttrs(ui.style, ui.accentColor);
  const lang = i18n.resolvedLanguage ?? i18n.language;
  const typeName = (el: MenuElement) => el.type === 'block' && el.block ? blockName(el.block) : t(`mle.type.${el.type}`);
  const blockName = (it: LayoutItem) => it.kind === 'custom' ? (it.label || t('layout.custom')) : isBuiltin(it.kind) ? t(`layout.kind.${it.kind}`)
    : isWidget(it.kind) ? t(`layout.w.${it.kind}`) : it.kind === 'title' && it.label ? it.label : t(`layout.el.${it.kind}`);
  const layerName = (el: MenuElement) => (el.type === 'text' || el.type === 'button') && localText(el.text, lang) ? `${typeName(el)} · ${localText(el.text, lang)}` : typeName(el);
  // Rueda del ratón sobre Novedades: mueve el texto dentro del bloque (como en el launcher), sin arrastrar nada.
  const scrollNews = (e: import('react').WheelEvent, elId: string) => {
    if (e.ctrlKey) return;
    const box = stage.current?.querySelector<HTMLElement>(`.mle-view [data-id="${CSS.escape(elId)}"] .lpw-scroll`);
    if (box && box.scrollHeight > box.clientHeight) { box.scrollTop += e.deltaY / Math.max(k * zoom, 0.05); e.stopPropagation(); }
  };
  const doAction = (el: MenuElement) => { setToast(t('mle.previewAction', { action: t(`mle.action.${el.action?.type ?? 'play'}`) })); setTimeout(() => setToast(null), 2200); };

  const menus: { id: string; items: ({ label: string; key?: string; run: () => void; off?: boolean } | null)[] }[] = [
    { id: 'design', items: [{ label: t('mle.save'), key: 'Ctrl+S', run: save }, { label: t('mle.test'), run: () => setPreview(true) }, null,
      { label: t('mle.rebuild'), run: rebuild }, { label: t('mle.stop'), run: stopUsing, off: !ui.menuLayout }, null, { label: t('mle.back'), run: close }] },
    { id: 'edit', items: [{ label: t('mle.undo'), key: 'Ctrl+Z', run: undo, off: !hist.current.past.length }, { label: t('mle.redo'), key: 'Ctrl+Y', run: redo, off: !hist.current.future.length }, null,
      { label: t('mle.copy'), key: 'Ctrl+C', run: () => { clip.current = current; }, off: !current }, { label: t('mle.paste'), key: 'Ctrl+V', run: paste },
      { label: t('mle.duplicate'), key: 'Ctrl+D', run: () => duplicate(sel), off: !current }, { label: t('mle.delete'), key: 'Supr', run: () => remove(sel), off: !current }] },
    { id: 'element', items: MENU_TYPES.map(ty => ({ label: t(`mle.type.${ty}`), run: () => void addType(ty) })) },
    { id: 'window', items: [{ label: `${showLayers ? '✓ ' : ''}${t('mle.layers')}`, run: () => setShowLayers(v => !v) }, { label: `${showProps ? '✓ ' : ''}${t('mle.props')}`, run: () => setShowProps(v => !v) }, null,
      { label: `${view === 'pc' ? '✓ ' : ''}${t('mle.viewPc')}`, run: () => setView('pc') }, { label: `${view === 'mobile' ? '✓ ' : ''}${t('mle.viewMobile')}`, run: () => setView('mobile') },
      { label: t('mle.fit'), run: () => setAutoZoom(true) }] },
    { id: 'help', items: [{ label: t('mle.shortcuts'), run: () => void alertDialog(t('mle.shortcutsText')) }] },
  ];
  const q = search.trim().toLowerCase();
  const palette = MENU_TYPES.filter(ty => !q || `${t(`mle.type.${ty}`)} ${t(`mle.hint.${ty}`)}`.toLowerCase().includes(q));
  const layers = [...items].sort((a, b) => b.z - a.z);
  const sr = current && isShown(current, W) ? elementRect(current, W, H) : null;
  const hasHist = { undo: hist.current.past.length > 0, redo: hist.current.future.length > 0 };

  // En un portal sobre <body>: así ocupa toda la ventana del Builder aunque la página del paso tenga animaciones o recortes.
  return createPortal(<div className="mle" onPointerDown={() => setMenu(null)}>
    {/* Barra de arriba */}
    <header className="mle-top">
      <b className="mle-brand"><span className="mle-logo" />Launcher Builder</b>
      <nav className="mle-menus" onPointerDown={e => e.stopPropagation()}>
        {menus.map(m => <div key={m.id} className="mle-menu">
          <button className={menu === m.id ? 'on' : ''} onClick={() => setMenu(menu === m.id ? null : m.id)} onMouseEnter={() => menu && setMenu(m.id)}>{t(`mle.menu.${m.id}`)}</button>
          {menu === m.id && <div className="mle-drop" role="menu">{m.items.map((it, n) => it ? <button key={n} role="menuitem" disabled={it.off}
            onClick={() => { setMenu(null); it.run(); }}><span>{it.label}</span>{it.key && <kbd>{it.key}</kbd>}</button> : <hr key={n} />)}</div>}
        </div>)}
      </nav>
      <span className="mle-crumb">/ {draft.name} / <b>{t('steps.layout')}</b> <i>{t('mle.step')}</i></span>
      <span className="mle-grow" />
      {dirty && <span className="mle-unsaved">● {t('mle.unsaved')}</span>}
      <button className="mle-ghost" onClick={() => setPreview(p => !p)}>{preview ? t('mle.backEdit') : `▷ ${t('mle.test')}`}</button>
      <button className="mle-primary" onClick={save} disabled={!dirty}>{t('mle.save')}</button>
    </header>

    <div className="mle-body">
      {/* Elementos */}
      <aside className="mle-left">
        <button className="mle-back" onClick={close}>‹ {t('mle.back')}</button>
        <h4>{t('mle.elements')}</h4>
        <input className="mle-search" placeholder={t('mle.search')} value={search} onChange={e => setSearch(e.target.value)} />
        <div className="mle-palette">{palette.map(ty => <button key={ty} draggable onDragStart={e => e.dataTransfer.setData('text/mle-type', ty)}
          onClick={() => void addType(ty)} title={t('mle.addHint')}>
          <span className="mle-ico"><Svg d={ICON[ty]} size={18} /></span><span><b>{t(`mle.type.${ty}`)}</b><small>{t(`mle.hint.${ty}`)}</small></span>
        </button>)}</div>
        <div className="mle-tip"><b>{t('mle.dragTitle')}</b><p>{t('mle.dragText')}</p></div>
      </aside>

      {/* Lienzo */}
      <main ref={center} className={`mle-center ${grid ? 'grid' : ''} ${showLayers && !preview ? 'with-layers' : ''}`} onPointerDown={() => setSel(null)}>
        <div className="mle-stagehead"><Svg d={view === 'pc' ? <path d="M3 5h18v11H3zM8 20h8M12 16v4" /> : <path d="M8 3h8v18H8zM11 18h2" />} size={14} />
          <b>{t('mle.screen')}</b> · {W} × {H} · {t('mle.screenHint')}</div>
        <div className="mle-stagewrap" style={{ width: W * zoom, height: H * zoom }}>
          <div ref={stage} className={`mle-stage ${sa.className}`} style={{ ...sa.style, width: W, height: H, transform: `scale(${zoom})` }}
            onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDragOver={e => e.preventDefault()} onDrop={onDrop}>
            <MenuLayoutView layout={{ ...doc, items }} lang={lang} background={bg} renderBlock={render} renderWidget={widget}
              mediaUrl={mediaUrlFor(id)} playerName="Steve" editing={!preview} onAction={doAction} winControls={<WinButtons />} />
            {!preview && <div className={`mle-overlay ${grid ? 'grid' : ''}`} style={{ ['--g' as any]: `${GRID * k}px` }} onPointerDown={e => { e.stopPropagation(); setSel(null); setMenu(null); }}>
              {[...items].filter(el => isShown(el, W)).sort((a, b) => a.z - b.z).map(el => { const r = elementRect(el, W, H);
                return <div key={el.id} className={`mle-hit ${el.id === sel ? 'sel' : ''} ${el.locked ? 'locked' : ''}`} style={{ left: r.left, top: r.top, width: r.w, height: r.h }}
                  onPointerDown={e => startDrag(e, el, 'move')} onWheel={el.type === 'news' ? e => scrollNews(e, el.id) : undefined} title={layerName(el)} />; })}
              {anchors && items.filter(el => isShown(el, W)).map(el => <AnchorLine key={el.id} el={el} W={W} H={H} />)}
              {sr && current && <>
                {!anchors && <AnchorLine el={current} W={W} H={H} />}
                <div className="mle-selbox" style={{ left: sr.left, top: sr.top, width: sr.w, height: sr.h }}>
                  {!current.locked && HANDLES.map(hd => <span key={hd} className={`mle-h mle-h-${hd}`} onPointerDown={e => startDrag(e, current, hd)} />)}
                  <div className="mle-tags top"><b>{typeName(current)}</b><span>{t('mle.anchorIs', { a: t(`mle.anchor.${current.anchor}`) })}</span><span>X {Math.round(current.x)}</span><span>{t('mle.w')} {Math.round(current.w)}</span></div>
                  <div className="mle-tags bottom"><span>Y {Math.round(current.y)}</span><span>{t('mle.h')} {Math.round(current.h)}</span>{current.locked && <span>🔒 {t('mle.locked')}</span>}</div>
                </div></>}
              {guides.gx.map(v => <i key={`x${v}`} className="mle-guide v" style={{ left: v }} />)}
              {guides.gy.map(v => <i key={`y${v}`} className="mle-guide h" style={{ top: v }} />)}
            </div>}
            {toast && <div className="mle-toast">{toast}</div>}
          </div>
        </div>
        {!items.length && <p className="mle-empty-hint">{t('mle.emptyHint')}</p>}

        {/* Capas */}
        {showLayers && !preview && <section className="mle-layers" onPointerDown={e => e.stopPropagation()}>
          <header><Svg d={<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />} /> <b>{t('mle.layers')}</b><span className="mle-grow" />
            <button title={t('mle.hide')} onClick={() => setShowLayers(false)}>−</button></header>
          <h5>{t('mle.top')}</h5>
          <ul>{layers.map((el, n) => <li key={el.id} className={`${el.id === sel ? 'sel' : ''} ${el.visible ? '' : 'off'}`} onClick={() => setSel(el.id)}>
            <Svg d={ICON[el.type]} size={14} /><span className="mle-lname">{layerName(el)}</span>
            <button title={t(el.visible ? 'mle.hideEl' : 'mle.showEl')} onClick={e => { e.stopPropagation(); patch(el.id, { visible: !el.visible }); }}>{el.visible ? '👁' : '◌'}</button>
            <button title={t(el.locked ? 'mle.unlock' : 'mle.lock')} onClick={e => { e.stopPropagation(); patch(el.id, { locked: !el.locked }); }}>{el.locked ? '🔒' : '🔓'}</button>
            <button title={t('mle.up')} disabled={n === 0} onClick={e => { e.stopPropagation(); commit({ ...doc, items: moveLayer(doc.items, el.id, 1) }); }}>↑</button>
            <button title={t('mle.down')} disabled={n === layers.length - 1} onClick={e => { e.stopPropagation(); commit({ ...doc, items: moveLayer(doc.items, el.id, -1) }); }}>↓</button>
          </li>)}</ul>
          <footer><button disabled={!current} onClick={() => duplicate(sel)}>⧉ {t('mle.duplicate')}</button><button disabled={!current} onClick={() => remove(sel)}>🗑 {t('mle.delete')}</button></footer>
        </section>}
      </main>

      {/* Propiedades */}
      {showProps && <aside className="mle-right">
        {current ? <Props el={current} k={k} W={W} H={H} onPatch={(p, key) => patch(current.id, p, key)} name={typeName(current)} pick={pickMedia} />
          : <div className="mle-noselect"><b>{t('mle.noSel')}</b><p>{t('mle.noSelHint')}</p></div>}
        <p className="mle-tipbox">💡 {t('mle.tip')}</p>
      </aside>}
    </div>

    {/* Barra de abajo */}
    <footer className="mle-bottom">
      <button title={t('mle.zoomOut')} onClick={() => setZoomManual(zoom - 0.1)}>−</button><b className="mle-zoom">{Math.round(zoom * 100)} %</b>
      <button title={t('mle.zoomIn')} onClick={() => setZoomManual(zoom + 0.1)}>+</button><button title={t('mle.fit')} onClick={() => setAutoZoom(true)}>⤢</button>
      <button title={`${t('mle.undo')} (Ctrl+Z)`} disabled={!hasHist.undo} onClick={undo}>↶</button><button title={`${t('mle.redo')} (Ctrl+Y)`} disabled={!hasHist.redo} onClick={redo}>↷</button>
      <span className="mle-seg"><button className={view === 'pc' ? 'on' : ''} onClick={() => setView('pc')}>🖥 {t('mle.pc')}</button>
        <button className={view === 'mobile' ? 'on' : ''} onClick={() => setView('mobile')}>📱 {t('mle.mobile')}</button></span>
      <Toggle on={grid} set={setGrid} label={t('mle.grid', { n: GRID })} /><Toggle on={snap} set={setSnap} label={t('mle.snap')} /><Toggle on={anchors} set={setAnchors} label={t('mle.showAnchors')} />
      <span className="mle-grow" />
      <small>{cursor ? `${t('mle.cursor')} ${cursor.x}, ${cursor.y} · ` : ''}{t('mle.count', { count: items.length })} · {dirty ? t('mle.unsaved') : t('mle.saved')}</small>
    </footer>
  </div>, document.body);
}

function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <label className="mle-toggle"><input type="checkbox" checked={on} onChange={() => set(!on)} /><i />{label}</label>;
}

/** Línea del punto de ancla de la pantalla al mismo punto del elemento. */
function AnchorLine({ el, W, H }: { el: MenuElement; W: number; H: number }) {
  const { fx, fy } = anchorFrac(el.anchor); const r = elementRect(el, W, H);
  const ax = fx * W, ay = fy * H, ex = r.left + fx * r.w, ey = r.top + fy * r.h;
  return <svg className="mle-anchorline" width={W} height={H} aria-hidden>
    <line x1={ax} y1={ay} x2={ex} y2={ey} /><circle cx={ax} cy={ay} r={5} /><circle cx={ex} cy={ey} r={3} className="end" /></svg>;
}

function Num({ label, value, onChange, unit = 'px', min, max }: { label: string; value: number; onChange: (v: number) => void; unit?: string; min?: number; max?: number }) {
  const [txt, setTxt] = useState(String(Math.round(value * 10) / 10));
  useEffect(() => setTxt(String(Math.round(value * 10) / 10)), [value]);
  return <label className="mle-num"><span>{label}</span><input inputMode="decimal" value={txt}
    onChange={e => { setTxt(e.target.value); const v = Number(e.target.value.replace(',', '.')); if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(Math.min(max ?? 1e9, Math.max(min ?? -1e9, v))); }} /><i>{unit}</i></label>;
}

function Props({ el, W, H, name, onPatch, pick }: { el: MenuElement; k: number; W: number; H: number; name: string;
  onPatch: (p: Partial<MenuElement>, key?: string) => void; pick: (el: MenuElement) => Promise<string | undefined | void> }) {
  const { t } = useTranslation();
  const hasText = el.type === 'text' || el.type === 'button';
  const hasColor = el.type === 'text' || el.type === 'button';
  const hasRadius = el.type !== 'text' && el.type !== 'block' && el.type !== 'skin';
  return <div className="mle-props">
    <header><span className="mle-ico"><Svg d={ICON[el.type]} size={18} /></span><span><b>{name}</b><small>{t(`mle.type.${el.type}`)} · {t('mle.selected')}</small></span></header>
    <h4>{t('mle.posSize')}</h4>
    <div className="mle-grid2">
      <Num label="X" value={el.x} onChange={v => onPatch({ x: v }, 'x')} min={-5000} max={5000} />
      <Num label="Y" value={el.y} onChange={v => onPatch({ y: v }, 'y')} min={-5000} max={5000} />
      <Num label={t('mle.w')} value={el.w} onChange={v => onPatch({ w: v }, 'w')} min={4} max={4000} />
      <Num label={t('mle.h')} value={el.h} onChange={v => onPatch({ h: v }, 'h')} min={4} max={4000} />
    </div>
    <h4>{t('mle.anchorTitle')}</h4>
    <div className="mle-anchor">
      <div className="mle-anchor-grid" role="radiogroup" aria-label={t('mle.anchorTitle')}>{ANCHORS.map(a => <button key={a} role="radio" aria-checked={el.anchor === a}
        className={el.anchor === a ? 'on' : ''} title={t(`mle.anchor.${a}`)} onClick={() => onPatch(reanchor(el, a as Anchor, W, H))}><i /></button>)}</div>
      <div><b>{t(`mle.anchor.${el.anchor}`)}</b><small>{t('mle.anchorHelp')}</small></div>
    </div>
    <h4>{t('mle.look')}</h4>
    {hasColor && <label className="mle-color"><span>{t(el.type === 'button' ? 'mle.bgColor' : 'mle.color')}</span>
      <input type="color" value={el.color ?? (el.type === 'button' ? '#7c3aed' : '#ffffff')} onChange={e => onPatch({ color: e.target.value }, 'color')} />
      <code>{el.color ?? t('mle.packColor')}</code>{el.color && <button onClick={() => onPatch({ color: undefined })}>{t('mle.reset')}</button>}</label>}
    {el.type === 'button' && <label className="mle-color"><span>{t('mle.textColor')}</span>
      <input type="color" value={el.textColor ?? '#ffffff'} onChange={e => onPatch({ textColor: e.target.value }, 'tcolor')} /><code>{el.textColor ?? '#FFFFFF'}</code></label>}
    <label className="mle-range"><span>{t('mle.opacity')}</span><input type="range" min={0} max={100} value={Math.round(el.opacity * 100)}
      onChange={e => onPatch({ opacity: Number(e.target.value) / 100 }, 'opacity')} /><b>{Math.round(el.opacity * 100)} %</b></label>
    {hasRadius && <label className="mle-range"><span>{t('mle.radius')}</span><input type="range" min={0} max={80} value={el.radius}
      onChange={e => onPatch({ radius: Number(e.target.value) }, 'radius')} /><b>{el.radius} px</b></label>}
    <h4>{t('mle.content')}</h4>
    {hasText && <>
      <label className="mle-field"><span>{t('mle.textEs')}</span><input maxLength={200} value={el.text?.es ?? ''} onChange={e => onPatch({ text: { es: e.target.value, en: el.text?.en ?? '' } }, 'tes')} /></label>
      <label className="mle-field"><span>{t('mle.textEn')}</span><input maxLength={200} value={el.text?.en ?? ''} onChange={e => onPatch({ text: { es: el.text?.es ?? '', en: e.target.value } }, 'ten')} /></label>
      <Num label={t('mle.fontSize')} value={el.fontSize ?? (el.type === 'button' ? 24 : 32)} onChange={v => onPatch({ fontSize: v }, 'fs')} min={6} max={200} />
    </>}
    {el.type === 'button' && <>
      <label className="mle-field"><span>{t('mle.onClick')}</span><select value={el.action?.type ?? 'play'}
        onChange={e => { const ty = e.target.value as (typeof BUTTON_ACTIONS)[number]; onPatch({ action: ty === 'url' ? { type: ty, url: el.action?.url ?? 'https://example.com' } : { type: ty } }); }}>
        {BUTTON_ACTIONS.map(a => <option key={a} value={a}>{t(`mle.action.${a}`)}</option>)}</select></label>
      {el.action?.type === 'url' && <UrlField value={el.action.url ?? ''} onValid={url => onPatch({ action: { type: 'url', url } }, 'url')} />}
    </>}
    {(el.type === 'image' || el.type === 'video') && <div className="mle-field"><span>{t(el.type === 'image' ? 'mle.imageFile' : 'mle.videoFile')}</span>
      <div className="mle-row"><code className="mle-file">{el.src ? el.src.replace(/^pack:branding\/layout\//, '') : t('mle.noFile')}</code>
        <button onClick={async () => { const src = await pick(el); if (src) onPatch({ src }); }}>{t('mle.pick')}</button></div></div>}
    {el.type === 'block' && <p className="mle-note">{t('mle.blockNote')}</p>}
    {['progress', 'news', 'servers', 'skin'].includes(el.type) && <p className="mle-note">{t(`mle.note.${el.type}`)}</p>}
    <h4>{t('mle.behaviour')}</h4>
    {el.type === 'button' && <Switch on={!!el.hover} label={t('mle.hover')} set={v => onPatch({ hover: v || undefined })} />}
    <Switch on={!!el.hideMobile} label={t('mle.hideMobile')} set={v => onPatch({ hideMobile: v || undefined })} />
    <Switch on={el.visible} label={t('mle.visible')} set={v => onPatch({ visible: v })} />
    <Switch on={el.locked} label={t('mle.locked')} set={v => onPatch({ locked: v })} />
  </div>;
}

function Switch({ on, label, set }: { on: boolean; label: string; set: (v: boolean) => void }) {
  return <label className="mle-switch"><span>{label}</span><input type="checkbox" role="switch" checked={on} onChange={() => set(!on)} /><i /></label>;
}

function UrlField({ value, onValid }: { value: string; onValid: (url: string) => void }) {
  const { t } = useTranslation();
  const [v, setV] = useState(value); const ok = /^https:\/\/[^\s]+$/.test(v) && v.length <= 500;
  return <label className="mle-field"><span>{t('mle.url')}</span><input value={v} placeholder="https://…" aria-invalid={!ok}
    onChange={e => { setV(e.target.value); if (/^https:\/\/[^\s]+$/.test(e.target.value)) onValid(e.target.value); }} />
    {!ok && <small className="mle-bad">{t('mle.urlBad')}</small>}</label>;
}


