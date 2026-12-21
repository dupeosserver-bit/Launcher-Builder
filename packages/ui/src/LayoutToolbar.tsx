import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ICONS, FOLDERS, WIDGETS, hasText, isDeletable, isBuiltin, isAudio, isWidget, hiddenBuiltins, newCustomItem, newElement, newWidget, type ElementKind, type IconId, type Layout, type LayoutItem, type WidgetKind } from '@lp/core/src/layout/layout';
import { alignBoxes, applyPositions, centerBoxes, distributeBoxes, type AlignMode, type Box, type Pos } from '@lp/core/src/layout/align';
import { parseServerInput, splitAddress } from '@lp/core/src/server/address';
import { Icon } from './icons';
import { confirmDialog } from './dialogs';
import { measureBoxes } from './LayoutCanvas';

type Props = {
  layout: Layout; selected: string | null; onSelect: (id: string | null) => void; onChange: (l: Layout) => void;
  onReset?: () => void; onDone?: () => void;
  /** Extra (p. ej. elegir fondo) que cada app añade al final de la barra. */
  extra?: React.ReactNode;
  /** Elegir imagen/GIF o vídeo para un elemento: devuelve su src (pack:… o player:…) o null si se cancela. */
  onPickMedia?: (kind: 'image' | 'video') => Promise<string | null>;
  /** Bloques con datos que se pueden añadir aquí (por defecto, todos). */
  widgets?: readonly WidgetKind[];
  /** Fuera del lienzo (columna al lado, como en el Builder): no tapa lo que se está diseñando. */
  docked?: boolean;
  /** Varios seleccionados (Shift/Ctrl + clic en el lienzo) para alinearlos. */
  selectedIds?: string[];
  /** Servidor general de la serie: se propone al agregar el bloque «Servidor». */
  defaultServer?: string;
  /** Cajas de los elementos (en %); por defecto se miden en el lienzo que se está editando. */
  measure?: () => Box[];
};

/** Casillas de IP o dominio y puerto, con aviso si el formato no sirve. onValid recibe «host» o «host:puerto». */
function ServerFields({ value, onValid, autoFocus }: { value?: string; onValid: (address: string | null) => void; autoFocus?: boolean }) {
  const { t } = useTranslation();
  const [host, setHost] = useState(() => splitAddress(value).host); const [port, setPort] = useState(() => splitAddress(value).port);
  useEffect(() => { const s = splitAddress(value); setHost(s.host); setPort(s.port); }, [value]);
  const r = parseServerInput(host, port);
  const put = (h: string, p: string) => { const x = parseServerInput(h, p); onValid(x.ok ? x.address : null); };
  return <>
    <div className="lp-srv-form">
      <label>{t('layout.srv.host')}<input autoFocus={autoFocus} value={host} maxLength={253} placeholder="play.ejemplo.com" spellCheck={false}
        aria-invalid={!!host && !r.ok && r.error !== 'port'} onChange={e => { setHost(e.target.value); put(e.target.value, port); }} /></label>
      <label>{t('layout.srv.port')}<input value={port} inputMode="numeric" maxLength={5} placeholder="25565"
        aria-invalid={!r.ok && r.error === 'port'} onChange={e => { setPort(e.target.value); put(host, e.target.value); }} /></label>
    </div>
    {host && !r.ok && <small className="lp-bad">{t(`layout.srv.bad.${r.error}`)}</small>}
  </>;
}

/** Barra del Modo Edición: añadir botones (redes/atajos), tamaño, opacidad, borrar los personalizados y restablecer. */
export function LayoutToolbar({ layout, selected, onSelect, onChange, onReset, onDone, extra, onPickMedia, widgets = WIDGETS, docked = false,
  selectedIds, defaultServer, measure }: Props) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState<null | 'menu' | 'button' | 'title' | 'server'>(null);
  const [srvAddr, setSrvAddr] = useState<string | null>(null);
  // Alinear y centrar: se miden las cajas reales (el ancho depende del texto y la escala).
  const boxes = () => (measure ?? (() => measureBoxes(document.querySelector('.lp-canvas.editing'))))();
  const ids = selectedIds?.length ? selectedIds : selected ? [selected] : [];
  // «Centrar todo» deja fuera la música y la bocina: van en su esquina, no con el menú.
  const visible = layout.items.filter(i => !i.hidden && !isAudio(i.kind));
  const placeAt = (fn: (bs: Box[]) => Pos, only?: string[]) => {
    const bs = boxes().filter(b => (only ?? ids).includes(b.id)).map(b => { const it = layout.items.find(i => i.id === b.id)!; return { ...b, x: it.x, y: it.y }; });
    if (bs.length) onChange(applyPositions(layout, fn(bs)));
  };
  const [label, setLabel] = useState(''); const [icon, setIcon] = useState<IconId>('discord');
  const [type, setType] = useState<'url' | 'folder' | 'text'>('url'); const [url, setUrl] = useState('https://');
  const [folder, setFolder] = useState<(typeof FOLDERS)[number]>('screenshots'); const [err, setErr] = useState<string | null>(null);
  const item = layout.items.find(i => i.id === selected);
  const patch = (p: Partial<LayoutItem>) => item && onChange({ ...layout, items: layout.items.map(i => i.id === item.id ? { ...i, ...p } : i) });
  const name = (it: LayoutItem) => it.kind === 'custom' ? (it.label || t('layout.custom')) : isBuiltin(it.kind) ? t(`layout.kind.${it.kind}`)
    : isWidget(it.kind) ? t(`layout.w.${it.kind}`)
    : it.kind === 'title' && it.label ? it.label : t(`layout.el.${it.kind}`);
  const push = (it: LayoutItem) => { onChange({ ...layout, items: [...layout.items, it] }); onSelect(it.id); setAdding(null); setLabel(''); setErr(null); };
  const addEl = (kind: ElementKind, p: { src?: string; label?: string; separator?: boolean } = {}) => push(newElement(layout.items, kind, p));
  const addMedia = async (kind: 'image' | 'video') => { const src = await onPickMedia?.(kind); if (src) addEl('media', { src }); };
  const addWidget = async (kind: WidgetKind) => {
    if (kind === 'gallery') { const src = await onPickMedia?.('image'); if (!src) return; return push(newWidget(layout.items, kind, { src })); }
    if (kind === 'server') { const r = parseServerInput(defaultServer ?? ''); setSrvAddr(r.ok ? r.address : null); setErr(null); return setAdding('server'); }
    push(newWidget(layout.items, kind));
  };
  const z = item?.z ?? 0;
  const add = () => {
    try {
      if (type === 'text' && !label.trim()) return setErr(t('layout.needText'));
      const it = newCustomItem(layout.items, { label: label.trim(), icon,
        action: type === 'url' ? { type, url: url.trim() } : type === 'folder' ? { type, folder } : undefined });
      push(it); setUrl('https://');
    } catch { setErr(t('layout.badUrl')); }
  };

  return <div className={`lp-toolbar${docked ? ' docked' : ''}`} onPointerDown={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
    <div className="lp-tb-head"><b>{t('layout.editMode')}</b>{onDone && <button className="primary" onClick={onDone}>{t('layout.done')}</button>}</div>
    <p className="lp-hint">{t('layout.hint')}</p>

    {!adding && <button onClick={() => setAdding('menu')}>+ {t('layout.addElement')}</button>}
    {adding === 'menu' && <div className="lp-tb-form">
      <div className="lp-add-grid">
        <button onClick={() => setAdding('button')}>{t('layout.el.button')}</button>
        <button onClick={() => setAdding('title')}>{t('layout.el.title')}</button>
        {onPickMedia && <button onClick={() => addMedia('image')}>{t('layout.el.image')}</button>}
        {onPickMedia && <button onClick={() => addMedia('video')}>{t('layout.el.video')}</button>}
        <button onClick={() => addEl('player')}>{t('layout.el.player')}</button>
        <button onClick={() => addEl('panel')}>{t('layout.el.panel')}</button>
        <button onClick={() => addEl('panel', { separator: true })}>{t('layout.el.separator')}</button>
      </div>
      {widgets.length > 0 && <><h4>{t('layout.blocks')}</h4><div className="lp-add-grid">
        {widgets.filter(k => k !== 'gallery' || onPickMedia).map(k => <button key={k} onClick={() => addWidget(k)}>{t(`layout.w.${k}`)}</button>)}</div></>}
      {hiddenBuiltins(layout).length > 0 && <><h4>{t('layout.restore')}</h4><div className="lp-add-grid">
        {hiddenBuiltins(layout).map(h => <button key={h.id} onClick={() => {
          onChange({ ...layout, items: layout.items.map(i => i.id === h.id ? { ...i, hidden: undefined } : i) }); onSelect(h.id); setAdding(null);
        }}>↺ {t(`layout.kind.${h.kind}`)}</button>)}</div></>}
      <button onClick={() => setAdding(null)}>{t('layout.cancel')}</button>
    </div>}
    {adding === 'server' && <div className="lp-tb-form">
      <b>{t('layout.w.server')}</b>
      <ServerFields autoFocus value={srvAddr ?? defaultServer} onValid={setSrvAddr} />
      <small className="muted">{t('layout.srv.infoHint')}</small>
      <div className="lp-row"><button className="primary" disabled={!srvAddr} onClick={() => srvAddr && push(newWidget(layout.items, 'server', { server: srvAddr }))}>{t('layout.add')}</button>
        <button onClick={() => setAdding(null)}>{t('layout.cancel')}</button></div>
    </div>}
    {adding === 'title' && <div className="lp-tb-form">
      <label>{t('layout.label')}<input autoFocus value={label} maxLength={60} onChange={e => setLabel(e.target.value)} placeholder={t('layout.titlePh')} /></label>
      {err && <small className="lp-bad">{err}</small>}
      <div className="lp-row"><button className="primary" onClick={() => label.trim() ? addEl('title', { label: label.trim() }) : setErr(t('layout.needText'))}>{t('layout.add')}</button>
        <button onClick={() => setAdding(null)}>{t('layout.cancel')}</button></div>
    </div>}
    {adding === 'button' && <div className="lp-tb-form">
      <label>{t('layout.label')}<input value={label} maxLength={40} onChange={e => setLabel(e.target.value)} placeholder="Discord" /></label>
      <div className="lp-seg">{(['url', 'folder', 'text'] as const).map(k => <button key={k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{t(`layout.type.${k}`)}</button>)}</div>
      {type !== 'text' && <div className="lp-icons">{ICONS.map(i => <button key={i} title={i} className={icon === i ? 'on' : ''} onClick={() => setIcon(i)}><Icon id={i} /></button>)}</div>}
      {type === 'url' && <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://discord.gg/…" />}
      {type === 'folder' && <select value={folder} onChange={e => setFolder(e.target.value as typeof folder)}>{FOLDERS.map(f => <option key={f} value={f}>{f}</option>)}</select>}
      {err && <small className="lp-bad">{err}</small>}
      <div className="lp-row"><button className="primary" onClick={add}>{t('layout.add')}</button><button onClick={() => setAdding(null)}>{t('layout.cancel')}</button></div>
    </div>}

    <div className="lp-align" role="group" aria-label={t('layout.align.title')}>
      <h4>{t('layout.align.title')}</h4>
      {ids.length >= 1 && <>
        <small className="muted">{ids.length > 1 ? t('layout.align.many', { n: ids.length }) : t('layout.align.one')}</small>
        <div className="lp-align-grid">
          {(['left', 'hcenter', 'right', 'top', 'vmiddle', 'bottom'] as AlignMode[]).map(m =>
            <button key={m} title={t(`layout.align.${m}`)} onClick={() => placeAt(bs => alignBoxes(bs, m))}>{t(`layout.align.${m}`)}</button>)}
        </div>
        <div className="lp-align-grid">
          {(['h', 'v', 'both'] as const).map(a => <button key={a} onClick={() => placeAt(bs => centerBoxes(bs, a))}>{t(`layout.align.center_${a}`)}</button>)}
        </div>
        {ids.length >= 3 && <div className="lp-row">
          <button onClick={() => placeAt(bs => distributeBoxes(bs, 'h'))}>{t('layout.align.distH')}</button>
          <button onClick={() => placeAt(bs => distributeBoxes(bs, 'v'))}>{t('layout.align.distV')}</button></div>}
      </>}
      <button onClick={() => placeAt(bs => centerBoxes(bs, 'both'), visible.map(i => i.id))}>{t('layout.align.centerAll')}</button>
      <small className="muted">{t('layout.align.hint')}</small>
    </div>

    {item ? <div className="lp-tb-sel">
      <h4>{name(item)}</h4>
      <label>{t('layout.size')} <output>{Math.round(item.scale * 100)}%</output>
        <input type="range" min={50} max={250} step={5} value={Math.round(item.scale * 100)} onChange={e => patch({ scale: Number(e.target.value) / 100 })} /></label>
      <label>{t('layout.opacity')} <output>{Math.round(item.opacity * 100)}%</output>
        <input type="range" min={20} max={100} step={5} value={Math.round(item.opacity * 100)} onChange={e => patch({ opacity: Number(e.target.value) / 100 })} /></label>
      {item.kind === 'text' && <label>{t('layout.body')}<textarea rows={4} maxLength={800} value={item.body ?? ''} onChange={e => patch({ body: e.target.value })} /></label>}
      {item.kind === 'media' && /\.(mp4|webm)$/i.test(item.src ?? '') && <label className="lp-inline"><input type="checkbox" checked={!!item.sound}
        onChange={() => patch({ sound: !item.sound || undefined })} /> {t('layout.withSound')}</label>}
      {item.kind === 'socials' && <label className="lp-inline"><input type="checkbox" checked={!!item.vertical} onChange={() => patch({ vertical: !item.vertical || undefined })} /> {t('layout.vertical')}</label>}
      {item.kind === 'gallery' && onPickMedia && <div className="lp-row"><span className="muted">{t('layout.images', { n: item.srcs?.length ?? 0 })}</span>
        <button disabled={(item.srcs?.length ?? 0) >= 12} onClick={async () => { const src = await onPickMedia('image'); if (src) patch({ srcs: [...(item.srcs ?? []), src] }); }}>+</button>
        <button disabled={!item.srcs?.length} onClick={() => patch({ srcs: (item.srcs ?? []).slice(0, -1) })}>−</button></div>}
      {item.kind === 'server' && <><ServerFields value={item.server ?? defaultServer} onValid={a => { if (a) patch({ server: a }); }} />
        <small className="muted">{t('layout.srv.infoHint')}</small></>}
      {isWidget(item.kind) && item.kind !== 'server' && <small className="muted">{t(`layout.wHint.${item.kind}`)}</small>}
      {hasText(item) && <label>{t('layout.label')}<input value={item.label ?? ''} maxLength={60}
        placeholder={item.kind === 'custom' ? '' : t(`layout.kind.${item.kind}`)} onChange={e => patch({ label: e.target.value || undefined })} /></label>}
      <label>{t('layout.width')} <output>{item.w ? `${Math.round(item.w)}%` : t('layout.auto')}</output>
        <input type="range" min={1} max={100} step={1} value={Math.round(item.w ?? 0) || 3} onChange={e => patch({ w: Number(e.target.value) })} /></label>
      {item.w && isBuiltin(item.kind) && <button onClick={() => patch({ w: undefined })}>{t('layout.fitContent')}</button>}
      {item.kind === 'panel' && <label>{t('layout.height')} <output>{Math.round((item.h ?? 0) * 10) / 10}%</output>
        <input type="range" min={0.2} max={100} step={0.2} value={item.h ?? 10} onChange={e => patch({ h: Number(e.target.value) })} /></label>}
      {(item.kind === 'title' || item.kind === 'panel') && <label className="lp-inline">{t('layout.color')}
        <input type="color" value={item.color ?? '#ffffff'} onChange={e => patch({ color: e.target.value })} /></label>}
      {isAudio(item.kind) && <small className="muted">{t(`layout.audioHint.${item.kind}`)}</small>}
      {(isBuiltin(item.kind) || item.kind === 'custom') && item.kind !== 'logo' && !isAudio(item.kind) && <div className="lp-row">
        <label className="lp-inline">{t('layout.btnColor')}<input type="color" value={item.color ?? '#1c1c23'} onChange={e => patch({ color: e.target.value })} /></label>
        {item.color && <button onClick={() => patch({ color: undefined })}>{t('layout.defaultLook')}</button>}</div>}
      {(isBuiltin(item.kind) || item.kind === 'custom') && !isAudio(item.kind) && onPickMedia && <div className="lp-row">
        <button onClick={async () => { const src = await onPickMedia('image'); if (src) patch({ src, w: item.w ?? 18 }); }}>{item.src ? t('layout.changeImage') : t('layout.useImage')}</button>
        {item.src && <button onClick={() => patch({ src: undefined })}>{t('layout.removeImage')}</button>}</div>}
      <label>{t('layout.rotate')} <output>{item.rotate ?? 0}°</output>
        <input type="range" min={-180} max={180} step={1} value={item.rotate ?? 0} onChange={e => patch({ rotate: Number(e.target.value) || undefined })} /></label>
      <div className="lp-row"><span className="muted">{t('layout.layer')} {z}</span>
        <button title={t('layout.back')} disabled={z <= 0} onClick={() => patch({ z: Math.max(0, z - 1) })}>↓</button>
        <button title={t('layout.forward')} disabled={z >= 99} onClick={() => patch({ z: Math.min(99, z + 1) })}>↑</button>
        <button onClick={() => patch({ z: Math.min(99, Math.max(0, ...layout.items.map(i => i.z ?? 0)) + 1) })}>{t('layout.toFront')}</button></div>
      {item.kind === 'media' && onPickMedia && <button onClick={async () => { const src = await onPickMedia(/\.(mp4|webm)$/i.test(item.src ?? '') ? 'video' : 'image'); if (src) patch({ src }); }}>{t('layout.changeFile')}</button>}
      <small className="muted">{t('layout.handlesHint')}</small>
      {isDeletable(item)
        ? <button className="danger" onClick={() => {
          // Los por defecto se ocultan (se pueden restaurar desde "Añadir"); el resto se borra.
          onChange({ ...layout, items: isBuiltin(item.kind) ? layout.items.map(i => i.id === item.id ? { ...i, hidden: true } : i) : layout.items.filter(i => i.id !== item.id) });
          onSelect(null);
        }}>{isBuiltin(item.kind) ? t('layout.hideBuiltin') : t('layout.deleteEl')}</button>
        : <small className="muted">{t('layout.builtinNote')}</small>}
    </div> : <p className="lp-hint">{t('layout.selectHint')}</p>}

    {extra}
    {onReset && <button onClick={async () => { if (await confirmDialog(t('layout.resetConfirm'))) onReset(); }}>↺ {t('layout.reset')}</button>}
  </div>;
}
