// 0.2.35 · Detalle de un modpack de otro juego (Thunderstore o Colección de Nexus) con «Instalar modpack»:
// crea un proyecto nuevo del juego con todos sus mods (luego se ponen en el juego o se comparten con el .exe).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmDialog } from '@lp/ui';
import { b } from '../api';
import { SOURCE_NAME, type ModSource } from '../../shared/games';
import type { PackDetail } from '../../shared/modpacks';
import { reviewsUrl, targetLang, webTranslateUrl } from '../../shared/translate';
import { NexusNote, NxmFix, useErr, type GameHit } from './GameMods';

export function PackPanel({ game, gameName, hit, onClose }: { game: string; gameName: string; hit: GameHit; onClose?: () => void }) {
  const { t, i18n } = useTranslation(); const err = useErr();
  const [d, setD] = useState<PackDetail | null>(null); const [e, setE] = useState('');
  const [zoom, setZoom] = useState<string | null>(null); const [big, setBig] = useState(false);
  const [tr, setTr] = useState<{ busy?: boolean; err?: boolean; texts?: string[] } | null>(null);
  const [busy, setBusy] = useState(false); const [res, setRes] = useState<any>(null); const [left, setLeft] = useState<{ n: number; title: string } | null>(null);
  const box = useRef<HTMLElement>(null); const [premium, setPremium] = useState(false);
  useEffect(() => { if (hit.source === 'nexus') b.nexusStatus().then((r: any) => setPremium(!!r?.user?.premium)); }, [hit.source]);
  useEffect(() => {
    setD(null); setE(''); setTr(null); setRes(null); setLeft(null); box.current?.scrollTo?.({ top: 0 }); let live = true;
    b.gamePackDetail(game, hit.source, hit.projectId).then((r: any) => { if (!live) return; if (r?.error) setE(err(r.error)); else setD(r); });
    return () => { live = false; };
  }, [game, hit.source, hit.projectId]);
  // Cuenta gratis de Nexus: cada archivo llega con su clic; aquí se ve cuántos faltan.
  useEffect(() => { b.onGameEvent((ev: any) => { if (ev?.type === 'pack' && res?.project === ev.project) setLeft({ n: ev.left, title: ev.title }); }); }, [res?.project]);
  useEffect(() => { if (!big && !zoom) return; const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { if (zoom) setZoom(null); else setBig(false); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [big, zoom]);
  const n = (v: number | null) => v == null ? null : new Intl.NumberFormat(i18n.language).format(v);
  const translate = async () => {
    if (!d) return; setTr({ busy: true });
    const r = await b.translateTexts(d.blocks.length ? d.blocks.map(bl => bl.parts.map(p => p.text).join('')) : [d.summary], i18n.language);
    setTr(r?.error || !r?.texts?.length ? { err: true } : { texts: r.texts });
  };
  const install = async () => {
    if (!d) return;
    const req = d.items.filter(i => !i.optional).length;
    if (!(await confirmDialog(t(`juegos.packs.confirm.${hit.source === 'nexus' ? 'nexus' : 'ts'}`, { name: d.name, count: req, game: gameName })))) return;
    setBusy(true); setRes(null); const r = await b.gamePackInstall(game, hit.source, hit.projectId); setBusy(false);
    setRes(r?.error ? { error: err(r.error) } : r);
  };
  const web = webTranslateUrl(hit.pageUrl, targetLang(i18n.language) ?? 'es');
  const reviews = reviewsUrl(hit.source, hit.pageUrl);
  const req = d?.items.filter(i => !i.optional) ?? []; const opt = d?.items.filter(i => i.optional) ?? [];
  return <>{big && <div className="exp-big-bg" onClick={() => setBig(false)} aria-hidden />}
    <aside ref={box} data-tour="detail" className={`card exp-det pk${big ? ' big' : ''}`} aria-label={hit.title} role={big ? 'dialog' : undefined}>
      <div className="exp-det-head"><span className="exp-ic big">{hit.iconUrl ? <img src={hit.iconUrl} alt="" /> : hit.title.slice(0, 2).toUpperCase()}</span>
        <div><h3>{hit.title}</h3><small>{t('explore.byDl', { author: hit.author || '—', dl: n(hit.downloads) })}</small></div>
        <button className="exp-det-big" aria-pressed={big} onClick={() => setBig(!big)}>{big ? t('juegos.detail.small') : t('juegos.detail.big')}</button>
        {onClose && !big && <button className="exp-det-close" aria-label={t('juegos.detail.close')} onClick={onClose}>×</button>}</div>
      <span className="chip published pk-chip"><i />{t('juegos.packs.chip', { site: SOURCE_NAME[hit.source as ModSource] })}</span>
      {!d ? (e ? <p className="errors">{t('juegos.detail.failed')} ({e})</p> : <p className="muted">{t('juegos.detail.loading')}</p>) : <>
        {/* Instalar arriba, para no tener que bajar */}
        <div className="pk-install">
          <button className="primary" disabled={busy || !req.length} onClick={install}>{busy ? t('juegos.packs.installing') : t('juegos.packs.install', { count: req.length })}</button>
          <small className="muted">{t('juegos.packs.installHint')}</small>
          {hit.source === 'nexus' && <><NexusNote />{!premium && <small className="muted">{t('juegos.packs.nexusFree')}</small>}</>}
          {res && <PackResult r={res} left={left} />}
        </div>
        <div className="mi-rate"><b className="exp-det-t">{t('juegos.detail.ratings')}</b>
          <span className="mi-rate-n">{d.likes != null ? <>♥ {n(d.likes)} <small>{t(`juegos.detail.${d.likeKind}`)}</small></> : <small className="muted">{t('juegos.detail.noRating')}</small>}</span>
          {d.rating != null && d.ratingCount > 0 && <small>{t('juegos.packs.rating', { pct: Math.round(d.rating), count: d.ratingCount })}</small>}
          {reviews && <a className="btn-link" href={reviews.replace('?tab=posts', '/comments')} target="_blank" rel="noreferrer">{t('juegos.detail.readReviews', { site: SOURCE_NAME[hit.source as ModSource] })}</a>}
        </div>
        <dl className="mi-stats">
          <div><dt>{t('juegos.detail.version')}</dt><dd>{d.version}</dd></div>
          {d.updated && <div><dt>{t('juegos.detail.updated')}</dt><dd>{new Date(d.updated).toLocaleDateString(i18n.language)}</dd></div>}
          <div><dt>{t('juegos.packs.mods')}</dt><dd>{req.length}{opt.length ? ` + ${opt.length} ${t('juegos.packs.optional')}` : ''}</dd></div>
          {d.sizeKb != null && d.sizeKb > 0 && <div><dt>{t('juegos.detail.size')}</dt><dd>{d.sizeKb >= 1024 ? `${(d.sizeKb / 1024).toFixed(1)} MB` : `${d.sizeKb} KB`}</dd></div>}
        </dl>
        {d.images.length > 0 && <><b className="exp-det-t">{t('juegos.detail.gallery')}</b>
          <div className="mi-gallery">{d.images.map(u => <button key={u} onClick={() => setZoom(u)} aria-label={t('juegos.detail.zoom')}><img src={u} alt="" loading="lazy" /></button>)}</div></>}
        {zoom && <div className="mi-zoom" role="dialog" onClick={() => setZoom(null)}><img src={zoom} alt="" /></div>}
        <details className="pk-list" open={req.length <= 12}><summary><b>{t('juegos.packs.list', { count: d.items.length })}</b></summary>
          <ul>{d.items.map((i, k) => <li key={k}>{i.url ? <a href={i.url} target="_blank" rel="noreferrer">{i.name}</a> : i.name}
            {i.version && <small className="muted"> v{i.version.replace(/^v/i, '')}</small>}{i.optional && <small className="badge">{t('juegos.packs.optional')}</small>}</li>)}</ul></details>
        <div className="mi-about"><b className="exp-det-t">{t('juegos.detail.about')}</b>
          {tr?.texts ? <button onClick={() => setTr(null)}>{t('juegos.detail.original')}</button>
            : <button disabled={tr?.busy} onClick={translate}>{tr?.busy ? t('juegos.detail.translating') : t('juegos.detail.translate')}</button>}</div>
        {tr?.err && <p className="warn-box">{t('juegos.detail.translateFailed')} {web && <a className="btn-link" href={web} target="_blank" rel="noreferrer">{t('juegos.detail.translateWeb')}</a>}</p>}
        <div className="mi-desc">{tr?.texts ? tr.texts.map((s, i) => <p key={i}>{s}</p>)
          : d.blocks.length ? d.blocks.map((bl, i) => { const txt = bl.parts.map((p, k) => p.href ? <a key={k} href={p.href} target="_blank" rel="noreferrer">{p.text}</a> : <span key={k}>{p.text}</span>);
            return bl.t === 'h' ? <h4 key={i}>{txt}</h4> : bl.t === 'li' ? <p key={i} className="mi-li">{txt}</p> : bl.t === 'quote' ? <blockquote key={i}>{txt}</blockquote> : <p key={i}>{txt}</p>; })
          : <p>{d.summary}</p>}</div>
      </>}
      <a className="exp-link" href={hit.pageUrl} target="_blank" rel="noreferrer">{t('explore.viewOn', { site: SOURCE_NAME[hit.source as ModSource] })}</a>
    </aside></>;
}

function PackResult({ r, left }: { r: any; left: { n: number; title: string } | null }) {
  const { t } = useTranslation();
  if (r.error) return <p className="errors">{r.error}</p>;
  const open = () => window.dispatchEvent(new CustomEvent('lp:open-project', { detail: r.project }));
  return <div className="notice pk-res" role="status">
    <p><b>{t('juegos.packs.created', { name: r.name })}</b></p>
    {r.added.length > 0 && <p>{t('juegos.packs.added', { count: r.added.length, total: r.total })}</p>}
    {r.needNxm && <><p>{t('juegos.packs.needNxm')}</p><NxmFix onDone={() => {}} /></>}
    {r.waiting.length > 0 && <p>{t('juegos.packs.waiting', { count: left?.n ?? r.waiting.length })}{left?.title ? ` ${t('juegos.packs.now', { name: left.title })}` : ''}</p>}
    {r.failed.length > 0 && <p className="warn-box">{t('juegos.packs.failed', { list: r.failed.slice(0, 15).join(', ') })}</p>}
    <p className="muted">{t('juegos.packs.next')}</p>
    <div className="row wrap"><button className="primary" onClick={open}>{t('juegos.packs.open')}</button></div>
  </div>;
}
