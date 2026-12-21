// Otros juegos (ARK, 7 Days, Terraria, TCG, Bedrock…): la tarjeta de mod común (Explorar y paso Mods), los archivos de
// un mod con «Bajar» (los avisos salen junto al botón) y el paso Mods del proyecto (lista, poner en el juego, quitar, jugar).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmDialog } from '@lp/ui';
import { b, type StepProps } from '../api';
import { SOURCE_NAME, bedrockPart, missingBedrockPart, type FilePlatform, type ModSource } from '../../shared/games';
import type { Block, FileKind, ModDetail } from '../../shared/modDetail';
import { reviewsUrl, targetLang, webTranslateUrl } from '../../shared/translate';
import { Explore } from '../screens/Explore';
import { Tour, TourButton, useTour, type TourStep } from './Tour';

export type GameRow = { id: string; name: string; appid?: number; tool: string; sources: ModSource[]; installed: boolean; links: { label: string; url: string }[];
  note: boolean; anticheat: boolean; custom: boolean; auto: boolean; kinds: string[]; install: 'game' | 'documents' | 'open' | null; loader: string | null };
export type GameHit = { source: ModSource; projectId: string; title: string; author: string; description: string; iconUrl: string | null; downloads: number; pageUrl: string;
  /** CurseForge: el autor no deja bajarlo fuera de su página. */
  blocked?: boolean };
type FileRow = { fileId: string; name: string; version: string; fileName: string; sizeKb: number; date: string; direct: boolean;
  platform: FilePlatform | null; blocked: boolean; part: 'rp' | 'bp' | null; kind?: FileKind; loader?: string | null; recommended?: boolean };
/** Resultado de una descarga, para mostrarlo junto al botón que la pidió. */
/** warn: no es un error (p. ej. cuenta gratis de Nexus): se ve como aviso, no en rojo. */
export type DlMsg = { ok: boolean; text: string; nxm?: boolean; page?: string; done?: boolean; warn?: boolean };

/** Los errores del main llegan como clave (nexus.*, juegos.*) o como texto. */
export function useErr() {
  const { t, i18n } = useTranslation();
  return (e: string) => i18n.exists(e) ? t(e) : e;
}

/** Traduce lo que responde gameDownload / gameQuickAdd. */
export function useDlResult() {
  const { t } = useTranslation(); const err = useErr();
  return (r: any, pageUrl?: string): DlMsg => {
    if (r?.error) return { ok: false, text: err(r.error) };
    if (r?.needNxm) return { ok: false, text: t('nexus.needNxmInline'), nxm: true, warn: true };
    if (r?.waiting) return { ok: true, text: t('nexus.waiting') };
    if (r?.manual) return { ok: false, text: t('juegos.cfManual'), page: pageUrl ?? r.manual, warn: true };
    return { ok: true, text: [t('juegos.downloaded', { file: r?.done?.file ?? '' }), depsText(t, r?.deps)].filter(Boolean).join('\n'), done: true };
  };
}

/** Aviso de dependencias: lo que se bajó solo, lo que espera el clic en Nexus, lo que hay que bajar a mano y lo opcional. */
export function depsText(t: (k: string, o?: any) => string, d: any): string {
  if (!d) return '';
  const j = (x: any[]) => x.map(v => typeof v === 'string' ? v : v.name).join(', ');
  return [d.added?.length ? t('deps.added', { list: j(d.added) }) : '', d.waiting?.length ? t('deps.waiting', { list: j(d.waiting) }) : '',
    d.manual?.length ? t('deps.manual', { list: j(d.manual) }) : '', d.optional?.length ? t('deps.optional', { list: j(d.optional) }) : '',
    d.error ? t('deps.error', { text: d.error }) : ''].filter(Boolean).join('\n');
}

/** Cuenta gratis de Nexus sin «Usar el Builder»: se activa aquí mismo (y se explica qué pasa con Vortex/MO2). */
export function NxmFix({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation(); const err = useErr();
  const [busy, setBusy] = useState(false); const [e, setE] = useState('');
  const use = async () => {
    setBusy(true); setE(''); const r = await b.nxmRegister(true); setBusy(false);
    if (r?.error) return setE(err(r.error));
    if (!r?.nxm) return setE(t('nexus.nxmFailed'));
    onDone();
  };
  return <div className="nx-fix">
    <p>{t('nexus.nxmExplain')}</p>
    <button className="primary" disabled={busy} onClick={use}>{t('nexus.nxmUse')}</button>
    {e && <p className="errors">{e}</p>}
  </div>;
}

/** Aviso pegado al botón: texto, «Abrir en CurseForge» si el autor lo bloquea, o activar nxm:// y reintentar. */
export function InlineMsg({ m, onRetry }: { m: DlMsg; onRetry?: () => void }) {
  const { t } = useTranslation();
  return <div className={`inline-msg ${m.ok ? 'notice' : m.warn ? 'warn-box' : 'errors'}`} role="status">
    <span>{m.text}</span>
    {m.page && <a className="btn-link" href={m.page} target="_blank" rel="noreferrer">{t('juegos.cfOpen')}</a>}
    {m.nxm && onRetry && <NxmFix onDone={onRetry} />}
  </div>;
}

/** Estado de la cuenta de Nexus (Premium baja directo; gratis pide un clic en la web). */
export function NexusNote() {
  const { t } = useTranslation(); const [st, setSt] = useState<any>(null);
  useEffect(() => { b.nexusStatus().then((r: any) => !r?.error && setSt(r)); }, []);
  if (!st) return null;
  if (!st.set) return <p className="muted nx-note">{t('nexus.noKeyNote')} <button className="link" onClick={() => window.dispatchEvent(new Event('lp:open-settings'))}>{t('explore.goSettings')}</button></p>;
  const acct = st.user ? t(st.user.premium ? 'nexus.accountPremium' : 'nexus.accountFree', { name: st.user.name || '—' }) : '';
  return <p className="muted nx-note">{acct && <b>{acct}. </b>}{st.user?.premium ? t('nexus.premiumNote') : st.nxm ? t('nexus.freeNote') : t('nexus.freeNoteOff')}</p>;
}

const short = (n: number, lang: string) => new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Tarjeta de un mod: la misma en Explorar (Minecraft y otros juegos) y en el paso Mods de otros juegos. */
export function ModCard({ h, sel, installed, fav, busy, msg, onOpen, onAdd, onRetry }: {
  h: GameHit; sel: boolean; installed: string | null; fav?: { on: boolean; toggle: () => void }; busy: boolean; msg?: DlMsg | null;
  onOpen: () => void; onAdd: () => void; onRetry?: () => void;
}) {
  const { t, i18n } = useTranslation();
  return <article className={`exp-card${sel ? ' sel' : ''}${installed ? ' inst' : ''}`}>
    <button className="exp-card-main" onClick={onOpen}>
      <span className="exp-ic">{h.iconUrl ? <img src={h.iconUrl} alt="" loading="lazy" /> : h.title.slice(0, 2).toUpperCase()}</span>
      <span className="exp-card-t"><b>{h.title}</b><small>{h.author} · {short(h.downloads, i18n.language)}</small></span>
    </button>
    {fav && <button className={`exp-fav${fav.on ? ' on' : ''}`} aria-pressed={fav.on} aria-label={t('explore.fav')} onClick={fav.toggle}><Star on={fav.on} /></button>}
    <p>{h.description}</p>
    {(installed || h.blocked) && <div className="exp-tags">
      {installed && <span className="chip published"><i />{installed}</span>}
      {h.blocked && <span className="chip unpublished"><i />{t('juegos.cfOnlyChip')}</span>}</div>}
    {h.source === 'workshop' ? <a className="btn-link exp-add" href={h.pageUrl} target="_blank" rel="noreferrer">{t('juegos.steamSubscribe')}</a>
      : h.blocked ? <a className="btn-link exp-add" href={h.pageUrl} target="_blank" rel="noreferrer">{t('juegos.cfOpen')}</a>
      : <button className="exp-add" disabled={busy || !!installed} onClick={onAdd}>
        {busy ? t('juegos.adding') : installed ? `✓ ${t('juegos.alreadyIn')}` : `+ ${t('explore.add')}`}</button>}
    {msg && <InlineMsg m={msg} onRetry={onRetry} />}
  </article>;
}

export function Star({ on }: { on: boolean }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>;
}

const PLATFORMS: FilePlatform[] = ['pc', 'server', 'ps5', 'xbox'];

/** Texto con enlaces (solo https, se abren en el navegador). */
const Rich = ({ b }: { b: Block }) => <>{b.parts.map((p, i) => p.href ? <a key={i} href={p.href} target="_blank" rel="noreferrer">{p.text}</a> : <span key={i}>{p.text}</span>)}</>;

/** Todo lo que se sabe de un mod de otro juego (se pide solo al abrirlo): números, fechas, requisitos, galería y descripción. */
export function ModInfo({ game, hit }: { game: string; hit: GameHit }) {
  const { t, i18n } = useTranslation(); const err = useErr();
  const [d, setD] = useState<ModDetail | null>(null); const [e, setE] = useState(''); const [zoom, setZoom] = useState<string | null>(null);
  const [tr, setTr] = useState<{ busy?: boolean; err?: boolean; texts?: string[] } | null>(null);
  const web = webTranslateUrl(hit.pageUrl, targetLang(i18n.language) ?? 'es');
  /** Solo el texto público de la descripción va al traductor (nada del usuario ni del proyecto). */
  const translate = async () => {
    if (!d) return; setTr({ busy: true });
    const src = d.blocks.length ? d.blocks.map(bl => bl.parts.map(p => p.text).join('')) : [hit.description];
    const r = await b.translateTexts(src, i18n.language);
    setTr(r?.error || !r?.texts?.length ? { err: true } : { texts: r.texts });
  };
  useEffect(() => { if (!zoom || !d) return; const g = d.gallery; const k = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') setZoom(null);
    if (ev.key === 'ArrowRight') setZoom(g[(g.indexOf(zoom) + 1) % g.length]);
    if (ev.key === 'ArrowLeft') setZoom(g[(g.indexOf(zoom) - 1 + g.length) % g.length]);
  }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [zoom, d]);
  useEffect(() => {
    setD(null); setE(''); setZoom(null); setTr(null); let live = true;
    if (hit.source === 'workshop') return;
    b.gameModDetail(game, hit.source, hit.projectId).then((r: any) => { if (!live) return; if (r?.error) setE(err(r.error)); else setD(r); });
    return () => { live = false; };
  }, [game, hit.source, hit.projectId]);
  const n = (v: number | null) => v == null ? null : new Intl.NumberFormat(i18n.language).format(v);
  const day = (v: string | null) => v ? new Date(v).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  const kb = (v: number | null) => v == null ? null : v >= 1024 ? `${(v / 1024).toLocaleString(i18n.language, { maximumFractionDigits: 1 })} MB` : `${v} KB`;
  if (!d) return <div className="mi">
    <p>{hit.description}</p>
    {hit.source !== 'workshop' && (e ? <small className="muted">{t('juegos.detail.failed')} ({e})</small> : <small className="muted">{t('juegos.detail.loading')}</small>)}
  </div>;
  const rows: [string, React.ReactNode][] = ([
    ['author', d.author ? (d.author.url ? <a href={d.author.url} target="_blank" rel="noreferrer">{d.author.name}</a> : d.author.name) : null],
    ['downloads', n(d.downloads)], ['version', d.version], ['created', day(d.created)], ['updated', day(d.updated)], ['size', kb(d.sizeKb)],
  ] as [string, React.ReactNode][]).filter(([, v]) => v != null && v !== '');
  const reviews = reviewsUrl(hit.source, d.pageUrl || hit.pageUrl);
  // Párrafos tal cual (o traducidos): la traducción pierde los enlaces, por eso «Ver original» los devuelve.
  const blocks = d.blocks.length ? d.blocks : [{ t: 'p', parts: [{ text: hit.description }] } as Block];
  const tx = tr?.texts;
  return <div className="mi">
    <div className="mi-rate" aria-label={t('juegos.detail.ratings')}>
      <b className="exp-det-t">{t('juegos.detail.ratings')}</b>
      <span className="mi-rate-n">{d.likes != null ? <><Heart /> {n(d.likes)} <small>{t(`juegos.detail.${d.likeKind}`)}</small></> : <small className="muted">{t('juegos.detail.noRating')}</small>}</span>
      <small className="muted">{t(`juegos.detail.rateHint.${hit.source === 'nexus' ? 'nexus' : hit.source === 'curseforge' ? 'curseforge' : 'thunderstore'}`)}</small>
      {reviews && <a className="btn-link" href={reviews} target="_blank" rel="noreferrer">{t('juegos.detail.readReviews', { site: SOURCE_NAME[hit.source] })}</a>}
    </div>
    <dl className="mi-stats">{rows.map(([k, v]) => <div key={k}><dt>{t(`juegos.detail.${k}`)}</dt><dd>{v}</dd></div>)}</dl>
    {d.categories.length > 0 && <div className="exp-tags">{d.categories.map(c => <span key={c} className="chip">{c}</span>)}</div>}
    {d.requires.length > 0 && <div className="mi-req"><b>{t('juegos.detail.requires')}</b>
      <ul>{d.requires.map(r => <li key={r.name}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.name}</a> : r.name}</li>)}</ul></div>}
    {d.gallery.length > 0 && <>
      <b className="exp-det-t">{t('juegos.detail.gallery')} <small className="muted">({d.gallery.length})</small></b>
      <div className="mi-gallery" aria-label={t('juegos.detail.gallery')}>
        {d.gallery.map(u => <button key={u} onClick={() => setZoom(u)} aria-label={t('juegos.detail.zoom')}><img src={u} alt="" loading="lazy" /></button>)}</div></>}
    {zoom && <div className="mi-zoom" role="dialog" aria-label={t('juegos.detail.gallery')} onClick={() => setZoom(null)}>
      <img src={zoom} alt="" />
      {d.gallery.length > 1 && <div className="mi-zoom-nav" onClick={e => e.stopPropagation()}>
        <button onClick={() => setZoom(d.gallery[(d.gallery.indexOf(zoom) - 1 + d.gallery.length) % d.gallery.length])}>‹ {t('juegos.detail.prev')}</button>
        <span>{d.gallery.indexOf(zoom) + 1} / {d.gallery.length}</span>
        <button onClick={() => setZoom(d.gallery[(d.gallery.indexOf(zoom) + 1) % d.gallery.length])}>{t('juegos.detail.next')} ›</button></div>}
    </div>}
    <div className="mi-about"><b className="exp-det-t">{t('juegos.detail.about')}</b>
      {tx ? <button onClick={() => setTr(null)}>{t('juegos.detail.original')}</button>
        : <button disabled={tr?.busy} onClick={translate}>{tr?.busy ? t('juegos.detail.translating') : t('juegos.detail.translate')}</button>}</div>
    {tr?.err && <p className="warn-box">{t('juegos.detail.translateFailed')} {web && <a className="btn-link" href={web} target="_blank" rel="noreferrer">{t('juegos.detail.translateWeb')}</a>}</p>}
    {tx && <small className="muted">{t('juegos.detail.translatedNote')}</small>}
    <div className="mi-desc" lang={tx ? i18n.language : undefined}>{tx ? tx.map((s, i) => { const k = tx.length === blocks.length ? blocks[i].t : 'p';
        return k === 'h' ? <h4 key={i}>{s}</h4> : k === 'li' ? <p key={i} className="mi-li">{s}</p> : k === 'quote' ? <blockquote key={i}>{s}</blockquote> : <p key={i}>{s}</p>; })
      : blocks.map((bl, i) => bl.t === 'h' ? <h4 key={i}><Rich b={bl} /></h4>
      : bl.t === 'li' ? <p key={i} className="mi-li"><Rich b={bl} /></p> : bl.t === 'quote' ? <blockquote key={i}><Rich b={bl} /></blockquote>
      : <p key={i}><Rich b={bl} /></p>)}</div>
  </div>;
}

const Heart = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.7 4.5c2 0 3.7 1.1 4.6 2.7h1.4c.9-1.6 2.6-2.7 4.6-2.7 3.7 0 5.8 3.8 4.3 7.3C19.5 16.4 12 21 12 21z" /></svg>;

/** Archivos de un mod con «Bajar». proj = proyecto destino (null = carpeta de Explorar de ese juego). */
export function GameFiles({ game, hit, proj, onDone }: { game: string; hit: GameHit; proj: string | null; onDone?: () => void }) {
  const { t, i18n } = useTranslation(); const err = useErr(); const res = useDlResult();
  const [files, setFiles] = useState<FileRow[] | null>(null); const [loadErr, setLoadErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null); const [msgs, setMsgs] = useState<Record<string, DlMsg>>({});
  const [plat, setPlat] = useState<FilePlatform | 'all'>('all');
  const waiting = useRef<string | null>(null); const lastDone = useRef<string | null>(null);
  useEffect(() => {
    setFiles(null); setMsgs({}); setLoadErr(''); let live = true;
    if (hit.source === 'workshop') return;   // el Workshop lo baja Steam al suscribirse
    b.gameFiles(game, hit.source, hit.projectId).then((r: any) => {
      if (!live) return; if (r?.error) { setLoadErr(err(r.error)); setFiles([]); return; }
      setFiles(r); setPlat(r.some((f: FileRow) => f.platform === 'pc') && r.some((f: FileRow) => f.platform && f.platform !== 'pc') ? 'pc' : 'all');
    });
    return () => { live = false; };
  }, [game, hit.source, hit.projectId]);
  // La descarga por nxm:// termina después (cuando el creador pulsa en la web): se avisa con el evento.
  useEffect(() => {
    b.onGameEvent((e: any) => {
      if (e?.type === 'deps' && lastDone.current) { const id = lastDone.current; const extra = depsText(t, e.deps);
        setMsgs(m => ({ ...m, [id]: { ...(m[id] ?? { ok: true, done: true, text: '' }), text: [m[id]?.text, extra].filter(Boolean).join('\n') } })); onDone?.(); return; }
      const id = waiting.current; if (!id) return;
      if (e?.type === 'downloaded') { waiting.current = null; lastDone.current = id; setMsgs(m => ({ ...m, [id]: { ok: true, text: t('juegos.downloaded', { file: e.file }), done: true } })); onDone?.(); }
      if (e?.type === 'error') { waiting.current = null; setMsgs(m => ({ ...m, [id]: { ok: false, text: err(e.text) } })); }
    });
  }, [onDone]);
  const parts = useMemo(() => new Set((files ?? []).map(f => f.part).filter(Boolean)), [files]);
  const get = async (f: FileRow) => {
    setBusy(f.fileId); setMsgs(m => { const { [f.fileId]: _x, ...rest } = m; return rest; });
    const r = await b.gameDownload(proj, game, hit.source, hit.projectId, f.fileId, hit.title, f.fileName, f.version);
    setBusy(null);   // nunca se queda en «Bajando…»: pase lo que pase, el botón vuelve
    const m = res(r, hit.pageUrl);
    if (r?.waiting) waiting.current = f.fileId;
    // Bedrock: si es solo la parte RP (o BP), se recuerda bajar la otra, salvo que el proyecto ya la tenga.
    if (m.done && f.part) {
      const miss = missingBedrockPart(f.part, r.done.parts ?? []);
      m.text += ' ' + (miss ? t(parts.size > 1 ? 'juegos.bedrockOtherPart' : 'juegos.bedrockMaybePart', { part: miss.toUpperCase() }) : t('juegos.bedrockBothParts'));
    }
    setMsgs(x => ({ ...x, [f.fileId]: m }));
    if (m.done) onDone?.();
  };
  const date = (d: string) => { const x = new Date(d); return isNaN(+x) ? '' : x.toLocaleDateString(i18n.language); };
  const size = (kb: number) => kb >= 1024 ? `${(kb / 1024).toLocaleString(i18n.language, { maximumFractionDigits: 1 })} MB` : kb > 0 ? `${kb} KB` : '';
  const present = PLATFORMS.filter(p => files?.some(f => f.platform === p));
  const shown = (files ?? []).filter(f => plat === 'all' || f.platform === plat || !f.platform);
  if (hit.source === 'workshop') return <div className="gm-files">
    <p className="muted">{t('juegos.workshopNote')}</p>
    <a className="btn-link" href={hit.pageUrl} target="_blank" rel="noreferrer">{t('juegos.steamSubscribe')}</a>
  </div>;
  return <div className="gm-files">
    {hit.source === 'nexus' && <NexusNote />}
    {hit.blocked && <p className="warn-box">{t('juegos.cfBlockedNote')} <a className="btn-link" href={hit.pageUrl} target="_blank" rel="noreferrer">{t('juegos.cfOpen')}</a></p>}
    {parts.size > 1 && <p className="notice">{t('juegos.bedrockTwoParts')}</p>}
    {present.length > 1 && <div className="lp-seg gm-plat" role="radiogroup" aria-label={t('juegos.platform')}>
      {(['all', ...present] as const).map(p => <button key={p} role="radio" aria-checked={plat === p} className={plat === p ? 'on' : ''} onClick={() => setPlat(p)}>
        {t(`juegos.plat.${p}`)}</button>)}</div>}
    {files === null ? <p className="muted">{t('explore.checking')}</p>
      : loadErr ? <p className="errors">{loadErr}</p>
      : !shown.length ? <p className="muted">{t('juegos.noFiles')}</p>
      : <><p className="muted">{t('juegos.versionsHint', { count: shown.length })}</p><ul className="list">{shown.map(f => <li key={f.fileId} className={`gm-file${f.recommended ? ' gm-rec' : ''}`}>
          <div className="gm-file-row">
            <span className="gm-file-t"><b>{f.name}</b>
              <small className="muted">{[f.version, size(f.sizeKb), date(f.date)].filter(Boolean).join(' · ')}</small>
              {f.recommended && <small className="badge gm-rec-badge">★ {t('juegos.recommended')}</small>}
              {f.kind && <small className={`badge gm-kind-${f.kind}`}>{t(`juegos.fileKind.${f.kind}`)}</small>}
              {f.loader && <small className="badge">{f.loader}</small>}
              {f.platform && <small className="badge">{t(`juegos.plat.${f.platform}`)}</small>}
              {f.part && <small className="badge">{f.part.toUpperCase()}</small>}</span>
            {f.blocked ? <a className="btn-link" href={hit.pageUrl} target="_blank" rel="noreferrer">{t('juegos.cfOpen')}</a>
              : <button disabled={!!busy} onClick={() => get(f)}>{busy === f.fileId ? t('juegos.downloading') : t('juegos.download')}</button>}
          </div>
          {msgs[f.fileId] && <InlineMsg m={msgs[f.fileId]} onRetry={() => get(f)} />}
        </li>)}</ul></>}
  </div>;
}

/** Paso Mods de un proyecto de otro juego. */
export function GameModsStep({ id, draft }: StepProps) {
  const { t } = useTranslation(); const err = useErr();
  const [g, setG] = useState<GameRow | null>(null); const [st, setSt] = useState<any>(null); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => b.gameMods(id).then((r: any) => r?.error ? setMsg({ ok: false, text: err(r.error) }) : setSt(r));
  useEffect(() => {
    load();
    b.exploreGames(true).then((r: any) => setG(r?.games?.find((x: GameRow) => x.id === draft.game) ?? null));   // true: también juegos no instalados
  }, [id, draft.game]);
  const act = async (fn: () => Promise<any>, ok?: (r: any) => string) => {
    setBusy(true); setMsg(null); const r = await fn(); setBusy(false);
    if (r?.error) return setMsg({ ok: false, text: err(r.error) });
    if (r?.items) setSt(r); if (ok) setMsg({ ok: true, text: ok(r) });
  };
  // Guardados desde el celular: «Bajar» usa el mejor archivo para PC (como «+ Añadir» en Explorar); el aviso sale en su fila.
  const res = useDlResult(); const [phoneMsg, setPhoneMsg] = useState<Record<string, DlMsg>>({}); const [getting, setGetting] = useState<string | null>(null);
  const getFromPhone = async (r: { source: ModSource; projectId: string; title: string; pageUrl?: string }) => {
    const k = `${r.source}:${r.projectId}`; setGetting(k);
    const m = res(await b.gameQuickAdd(id, draft.game, r.source, r.projectId, r.title), r.pageUrl); setGetting(null);
    setPhoneMsg(x => ({ ...x, [k]: m })); if (m.done) load();
  };
  const remove = async (it: { key: string; title: string }) => { if (await confirmDialog(t('juegos.removeConfirm', { name: it.title }))) act(() => b.gameModRemove(id, it.key)); };
  const [tourOpen, showTour, closeTour] = useTour('mods', !!st && !!g);
  if (!st) return msg ? <p className="errors">{msg.text}</p> : null;
  const inGame = new Set<string>(st.installed);
  const bedrock = st.installMode === 'open';
  return <div className="gm-step mods-big">
    <div className="gm-help"><TourButton onClick={showTour} label={t('tour.modsBtn')} /></div>
    {tourOpen && g && <Tour steps={modsTour(t, g, st)} onClose={closeTour} />}
    {g?.note && <p className="notice">{t(`juegos.note.${g.id}`)}</p>}
    {st.anticheat && <p className="warn-box">{t('juegos.anticheat')}</p>}
    {!!g?.links.length && <p className="muted">{t('juegos.otherSites')} {g.links.map((l, i) => <span key={l.url}>{i > 0 && ' · '}<a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></span>)}</p>}
    {/* Lo bajado en Explorar con «Solo bajar»: nunca entra solo; el creador decide si va a este proyecto. */}
    {st.fromExplore > 0 && <p className="notice row wrap">{t('juegos.fromExplore', { count: st.fromExplore })}
      <button disabled={busy} onClick={() => act(() => b.gameAdoptExplore(id), r => t('juegos.fromExploreDone', { count: r.adopted }))}>{t('juegos.fromExploreMove')}</button></p>}
    {!!st.fromPhone?.length && <section className="card">
      <h3>{t('juegos.fromPhone', { count: st.fromPhone.length })}</h3>
      <p className="muted">{t('juegos.fromPhoneHint')}</p>
      <ul className="list">{st.fromPhone.map((r: any) => { const k = `${r.source}:${r.projectId}`; return <li key={k} className="gm-phone">
        <span>{r.title || r.projectId} <small className="badge">{SOURCE_NAME[r.source as ModSource]}</small></span>
        <span className="row">
          {r.pageUrl && <a className="btn-link" href={r.pageUrl} target="_blank" rel="noreferrer">{t('juegos.fromPhonePage')}</a>}
          <button className="primary" disabled={!!getting} aria-busy={getting === k} onClick={() => getFromPhone(r)}>{getting === k ? t('juegos.fromPhoneGetting') : t('juegos.fromPhoneGet')}</button></span>
        {phoneMsg[k] && <InlineMsg m={phoneMsg[k]} onRetry={() => getFromPhone(r)} />}
      </li>; })}</ul>
    </section>}
    <section className="card" data-tour="mymods">
      <h3>{t('juegos.myMods', { count: st.items.length })}</h3>
      {!st.items.length ? <p className="muted">{t(bedrock ? 'juegos.emptyAddons' : 'juegos.emptyMods')}</p>
        : <ul className="list">{st.items.map((it: any) => <li key={it.key}>
            <span>{it.title} {bedrock && bedrockPart(it.file) && <small className="badge">{bedrockPart(it.file)!.toUpperCase()}</small>}
              <small className="badge">{it.source === 'file' ? t('files.embedded') : SOURCE_NAME[it.source as ModSource]}</small>
              {it.version && <small className="muted"> v{String(it.version).replace(/^v/i, '')}</small>}
              {it.neededBy && <small className="badge">{t('deps.neededBy', { name: it.neededBy })}</small>}
              {bedrock && <small className="muted gm-fname">{it.file}</small>}
              {inGame.has(it.key) && <small className="badge">{t('juegos.inGame')}</small>}</span>
            <span className="row">
              {bedrock && <button title={t('juegos.openFileHint')} onClick={() => act(() => b.gameOpenFile(id, it.key), () => t('juegos.opened'))}>{t('juegos.openFile')}</button>}
              <button onClick={() => remove(it)}>{t('common.remove')}</button></span></li>)}</ul>}
      <div className="row wrap">
        <button onClick={() => act(() => b.gameAddFiles(id, t('files.pickTitle')))}>{t('juegos.addFile')}</button>
        <button onClick={() => b.gameOpenFolder(id)}>{t('juegos.openFolder')}</button>
      </div>
      {msg && <p className={msg.ok ? 'notice' : 'errors'} style={{ whiteSpace: 'pre-line' }}>{msg.text}</p>}
    </section>
    {!bedrock && <section className="card" data-tour="ingame">
      <h3>{t('juegos.inYourGame')}</h3>
      {st.target ? <p className="muted">{t('juegos.target', { dir: st.target })}</p>
        : <p className="muted">{t(st.dirProblem ? `juegos.dir.${st.dirProblem}` : st.anticheat ? 'juegos.noInstallAnticheat' : st.installMode ? 'juegos.gameNotFound' : 'juegos.noInstall')}</p>}
      {st.customDir && <p className="muted">{t(st.dirKind === 'server' ? 'juegos.dir.isServer' : 'juegos.dir.isCustom', { dir: st.customDir })}</p>}
      {st.loader && st.loader.ok === false && <p className="warn-box">{t('juegos.needLoader', { loader: st.loader.name })} <a href={st.loader.url} target="_blank" rel="noreferrer">{st.loader.name}</a></p>}
      {st.loader && st.loader.ok == null && st.target && <p className="muted">{t('juegos.loaderHint', { loader: st.loader.name })} <a href={st.loader.url} target="_blank" rel="noreferrer">{st.loader.name}</a></p>}
      <div className="row wrap">
        {st.target && <button className="primary" disabled={busy || !st.items.length} onClick={() => act(() => b.gameInstall(id), r => t('juegos.installed', { count: r.result.installed })
          + (r.result.skipped.length ? ' ' + t('juegos.skipped', { list: r.result.skipped.join(', ') }) : '')
          + (r.result.added?.length ? '\n' + t('juegos.loaderAdded', { list: r.result.added.join(', ') }) : '')
          + (r.result.noLoader ? '\n' + t(st.loader?.name === 'MelonLoader' ? 'juegos.noMelon' : 'juegos.noLoader') : '')
          + (r.result.legacy?.length ? '\n' + t('juegos.legacyMod', { list: r.result.legacy.join(', ') }) : '')
          + (r.result.wrongBranch?.length ? '\n' + t('juegos.wrongBranch', { list: r.result.wrongBranch.join(', ') }) : ''))}>{t('juegos.install')}</button>}
        {!!st.installed.length && <button disabled={busy} onClick={() => act(() => b.gameUninstall(id), () => t('juegos.uninstalled'))}>{t('juegos.uninstall')}</button>}
        {st.canPlay && <button disabled={busy} onClick={() => act(() => b.gamePlay(id), () => t('juegos.opening'))}>{t('juegos.play')}</button>}
        {st.canPickDir && <button disabled={busy} onClick={() => act(() => b.gamePickDir(id))}>{t('juegos.dir.pick')}</button>}
        {st.customDir && <button disabled={busy} onClick={() => act(() => b.gameResetDir(id))}>{t(st.foundDir ? 'juegos.dir.useSteam' : 'juegos.dir.forget')}</button>}
      </div>
      <small className="muted">{t('juegos.safety')}</small>
    </section>}
    {st.canShare && <ShareCard id={id} name={(draft as any).name ?? ''} hasDir={!!st.gameDir} onDone={load} />}
    {bedrock && <p className="muted">{t('juegos.bedrockHint')}</p>}
    {bedrock && !!st.items.length && <BedrockWorldCard id={id} count={st.items.length} />}
    {g && <section className="card" data-tour="search"><h3>{t('juegos.findMods')}</h3><Explore embed={{ game: g, proj: id, onChange: load }} /></section>}
  </div>;
}

/** Qué tipo de juego es para el tutorial: cambia el paso «Poner en el juego». */
export function loaderKind(st: { anticheat?: boolean; installMode?: string | null; target?: string | null; loader?: { name: string } | null }): 'anticheat' | 'open' | 'bepinex' | 'melon' | 'folder' | 'none' {
  if (st.anticheat) return 'anticheat';
  if (st.installMode === 'open') return 'open';
  if (/bepinex/i.test(st.loader?.name ?? '')) return 'bepinex';
  if (/melon/i.test(st.loader?.name ?? '')) return 'melon';
  return st.installMode ? 'folder' : 'none';
}

/** Pasos del tutorial del paso Mods, para cualquier juego (lo que cambia según el cargador sale en su paso). */
function modsTour(t: (k: string, o?: any) => string, g: GameRow, st: any): TourStep[] {
  const k = loaderKind(st); const sites = g.sources.map(s => SOURCE_NAME[s]).join(', ');
  const steps: (TourStep | false)[] = [
    { title: t('tour.mods.welcomeT', { game: g.name }), text: t('tour.mods.welcome', { game: g.name }) },
    { title: t('tour.mods.searchT'), text: t('tour.mods.search', { sites }), target: 'sources' },
    { title: t('tour.mods.listT'), text: t('tour.mods.list'), target: 'list' },
    { title: t('tour.mods.detailT'), text: t('tour.mods.detail'), target: 'detail' },
    { title: t('tour.mods.reviewT'), text: t('tour.mods.review'), target: 'review' },
    (g.sources.includes('thunderstore') || g.sources.includes('nexus')) && { title: t('tour.mods.packsT'), text: t('tour.mods.packs'), target: 'packs' },
    { title: t('tour.mods.mineT'), text: t('tour.mods.mine'), target: 'mymods' },
    { title: t('tour.mods.ingameT'), text: t(`tour.mods.loader.${k}`, { loader: st.loader?.name ?? '' }), target: k === 'open' ? 'mymods' : 'ingame' },
    !!st.canShare && { title: t('tour.mods.shareT'), text: t('tour.mods.share'), target: 'share' },
    g.sources.includes('nexus') && { title: t('tour.mods.nexusT'), text: t('tour.mods.nexus') },
    { title: t('tour.mods.doneT'), text: t('tour.mods.done') },
  ];
  return steps.filter(Boolean) as TourStep[];
}

/** «Crear .exe para compartir»: un instalador chico con los mods (nunca el juego) para que un amigo juegue igual. */
function ShareCard({ id, name, hasDir, onDone }: { id: string; name: string; hasDir: boolean; onDone: () => void }) {
  const { t } = useTranslation(); const err = useErr();
  const [o, setO] = useState({ name, version: '1', author: '', configs: hasDir });
  const [busy, setBusy] = useState(false); const [m, setM] = useState<{ ok: boolean; text: string } | null>(null);
  const make = async () => {
    setBusy(true); setM(null); const r = await b.gameShareExe(id, o); setBusy(false); onDone();
    if (r?.error) return setM({ ok: false, text: err(r.error) });
    const extra = [r.added?.length ? t('share.added', { list: r.added.join(', ') }) : '', r.missing?.length ? t('share.missing', { list: r.missing.join(', ') }) : '',
      r.skipped?.length ? t('share.skipped', { list: r.skipped.join(', ') }) : ''].filter(Boolean).join('\n');
    if (r?.canceled) return extra ? setM({ ok: true, text: extra }) : undefined;
    setM({ ok: true, text: t('share.done', { file: r.out, files: r.files, mb: (r.bytes / 1048576).toFixed(1), configs: r.configs }) + (extra ? '\n' + extra : '') });
  };
  return <section className="card" data-tour="share">
    <h3>{t('share.title')}</h3>
    <p className="muted">{t('share.hint')}</p>
    <p className="warn-box">{t('share.legal')}</p>
    <div className="row wrap">
      <label>{t('share.name')} <input value={o.name} maxLength={60} onChange={e => setO({ ...o, name: e.target.value })} /></label>
      <label>{t('share.version')} <input value={o.version} maxLength={20} style={{ width: 80 }} onChange={e => setO({ ...o, version: e.target.value })} /></label>
      <label>{t('share.author')} <input value={o.author} maxLength={40} onChange={e => setO({ ...o, author: e.target.value })} /></label>
    </div>
    <label className="row"><input type="checkbox" checked={o.configs} disabled={!hasDir} onChange={e => setO({ ...o, configs: e.target.checked })} /> {t('share.configs')}</label>
    <small className="muted">{t(hasDir ? 'share.configsHint' : 'share.configsNoDir')}</small>
    <div className="row wrap"><button className="primary" disabled={busy} onClick={make}>{busy ? t('share.making') : t('share.make')}</button></div>
    {m && <p className={m.ok ? 'notice' : 'errors'} style={{ whiteSpace: 'pre-line' }}>{m.text}</p>}
    <small className="muted">{t('share.friendHint')}</small>
  </section>;
}

/** Bedrock: abrir el .mcpack solo lo importa. Aquí se revisa el add-on (falta la parte BP/RP, dependencias, «API Beta»)
 *  y se activa en el mundo que elijas (world_behavior_packs.json / world_resource_packs.json). */
function BedrockWorldCard({ id, count }: { id: string; count: number }) {
  const { t } = useTranslation(); const err = useErr();
  const [d, setD] = useState<any>(null); const [w, setW] = useState(''); const [busy, setBusy] = useState(false);
  const [m, setM] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => b.bedrockWorlds(id).then((r: any) => { if (r?.error) return setM({ ok: false, text: err(r.error) }); setD(r); setW(x => x || r.worlds[0]?.key || ''); });
  useEffect(() => { load(); }, [id, count]);
  const apply = async () => {
    setBusy(true); setM(null); const r = await b.bedrockApply(id, w); setBusy(false);
    if (r?.error) return setM({ ok: false, text: err(r.error) });
    setD((x: any) => ({ ...x, analysis: r.analysis }));
    setM({ ok: true, text: [t('bedrock.applied', { world: r.world, list: [...r.added, ...r.already].join(', ') }),
      r.beta.length ? t('bedrock.betaSteps', { list: r.beta.join(', ') }) : ''].filter(Boolean).join('\n') });
  };
  if (!d) return m ? <p className="errors">{m.text}</p> : null;
  const a = d.analysis;
  return <section className="card">
    <h3>{t('bedrock.title')}</h3>
    <p className="muted">{t('bedrock.hint')}</p>
    {!!a.packs.length && <ul className="list">{a.packs.map((p: any) => <li key={p.uuid}><span>{p.name} <small className="badge">{p.kind.toUpperCase()}</small>
      <small className="muted"> v{p.version.join('.')}</small></span></li>)}</ul>}
    {a.missingParts.map((x: any) => <p key={x.name} className="warn-box">{t('bedrock.missingPart', { name: x.name, part: x.need.toUpperCase() })}</p>)}
    {!!a.unmetDeps.length && <p className="warn-box">{t('bedrock.unmet', { list: [...new Set(a.unmetDeps.map((x: any) => x.name))].join(', ') })}</p>}
    {!!a.beta.length && <p className="warn-box">{t('bedrock.betaSteps', { list: a.beta.join(', ') })}</p>}
    {!d.worlds.length ? <p className="muted">{t('bedrock.noWorlds')}</p> : <div className="row wrap">
      <label>{t('bedrock.world')} <select value={w} onChange={e => setW(e.target.value)}>{d.worlds.map((x: any) => <option key={x.key} value={x.key}>{x.name}{x.modified ? ` · ${new Date(x.modified).toLocaleString()}` : ''}</option>)}</select></label>
      <button className="primary" disabled={busy || !w} onClick={apply}>{t('bedrock.apply')}</button></div>}
    {m && <p className={m.ok ? 'notice' : 'errors'} style={{ whiteSpace: 'pre-line' }}>{m.text}</p>}
  </section>;
}
