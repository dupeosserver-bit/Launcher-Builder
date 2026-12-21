import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { confirmDialog, useLoadMore } from '@lp/ui';
import { b, type StepProps } from '../api';
import type { SearchKind } from '@lp/core/src/sources/types';
import { installedKeys } from '@lp/core/src/mods/links';
import { applyLinkUpdates } from '../../shared/draft';

type Src = 'modrinth' | 'curseforge';
type Hit = { source: Src; projectId: string; title: string; author: string; description: string; iconUrl: string | null; downloads: number; pageUrl: string };
type Version = { id: string; name: string; type: string; date: string };
const SORTS = ['relevance', 'downloads', 'follows', 'newest', 'updated'] as const;
const key = (h: { source: string; projectId: string }) => `${h.source}:${h.projectId}`;

// Enlaces de la descripción: siempre en el navegador del sistema (target=_blank lo abre fuera el main).
DOMPurify.addHook('afterSanitizeAttributes', n => { if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); } });
const toHtml = (d: { body: string; format: string }) =>
  DOMPurify.sanitize(d.format === 'markdown' ? (marked.parse(d.body, { async: false }) as string) : d.body, { FORBID_TAGS: ['style', 'iframe', 'form'] });

/** Buscador estilo Prism: fuentes a la izquierda, lista con casillas, detalles a la derecha, versión y orden abajo. */
export function Browser({ id, draft, set, kind }: StepProps & { kind: SearchKind }) {
  const { t, i18n } = useTranslation();
  const [source, setSource] = useState<Src>('modrinth'); const [q, setQ] = useState(''); const [sort, setSort] = useState<(typeof SORTS)[number]>('relevance');
  const [hits, setHits] = useState<Hit[]>([]); const [page, setPage] = useState(0); const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false); const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<Hit | null>(null); const [details, setDetails] = useState<any>(null); const [versions, setVersions] = useState<Version[] | null>(null);
  const [chosen, setChosen] = useState<Map<string, { hit: Hit; versionId: string }>>(new Map());
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ text: string[]; error?: boolean } | null>(null);
  const seq = useRef(0);
  const modpacks = kind === 'modpacks';
  // Clave → de qué página vino el archivo instalado (el mismo mod bajado de CurseForge cuenta como instalado en Modrinth).
  const installed = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of [...draft.mods, ...draft.resourcePacks, ...draft.shaderPacks]) for (const k of installedKeys(f)) if (!m.has(k) || k.startsWith(f.source)) m.set(k, f.source);
    return m;
  }, [draft]);
  const latest = useRef(draft); latest.current = draft;
  // Busca los ids de la otra página de los archivos que aún no los tienen (sha1 → Modrinth, murmur2 → CurseForge).
  const unlinked = [...draft.mods, ...draft.resourcePacks, ...draft.shaderPacks].filter(f => !f.links).map(f => f.file).join('|');
  const link = async (fresh: string[] = []) => {
    const r = await b.linkSources(id, fresh);
    if (!r || r.error) return [];
    if (Object.keys(r.updates).length) set(applyLinkUpdates(latest.current, r.updates));
    return r.similar as { file: string; other: string; modId: string }[];
  };
  useEffect(() => { if (unlinked && !modpacks) void link(); }, [id, unlinked]);

  // CurseForge necesita la key de Ajustes → APIs y autenticación (se lee al abrir el buscador); Modrinth no.
  const [cfKey, setCfKey] = useState<boolean | null>(null);
  useEffect(() => { b.getSettings().then((s: any) => setCfKey(!!s?.curseforge?.set)); }, []);
  const cfLocked = source === 'curseforge' && cfKey === false;
  const search = async (p = 0) => {
    if (source === 'curseforge' && !cfKey) { ++seq.current; setHits([]); setMore(false); setLoading(false); return; }
    const n = ++seq.current; setLoading(true); setError(null);
    const r = await b.search(id, kind, source, q, p, sort);
    if (n !== seq.current) return; setLoading(false);
    if (r.error) { setHits([]); setMore(false); return setError(r.error); }
    setHits(prev => { if (!p) return r; const seen = new Set(prev.map(key)); return [...prev, ...r.filter((h: Hit) => !seen.has(key(h)))]; });
    setPage(p); setMore(r.length === 20);
  };
  // Scroll infinito: al acercarse al final de la lista se pide sola la página siguiente.
  const listRef = useRef<HTMLUListElement>(null);
  const sentinel = useLoadMore({ page, more, loading, onLoad: p => search(p), root: listRef,
    resetKey: `${q}|${source}|${sort}|${kind}|${draft.minecraft}|${draft.loader.type}|${cfKey}` });
  // Busca solo al escribir (con pausa), al cambiar de fuente o de orden; sin texto muestra lo más popular.
  useEffect(() => { const tm = setTimeout(() => search(0), q ? 400 : 0); return () => clearTimeout(tm); }, [q, source, sort, kind, draft.minecraft, draft.loader.type, cfKey]);
  useEffect(() => {
    setDetails(null); setVersions(null); if (!active) return; let stale = false;
    b.details(active.source, active.projectId).then((r: any) => !stale && setDetails(r));
    b.versions(id, kind, active.source, active.projectId).then((r: any) => !stale && setVersions(r.error ? [] : r));
    return () => { stale = true; };
  }, [active]);

  const toggle = (h: Hit, on = !chosen.has(key(h))) => {
    const m = new Map(modpacks ? [] : chosen); if (on) m.set(key(h), { hit: h, versionId: chosen.get(key(h))?.versionId ?? '' }); else m.delete(key(h)); setChosen(m);
  };
  const setVersion = (v: string) => { if (!active) return; const m = new Map(modpacks ? [] : chosen); m.set(key(active), { hit: active, versionId: v }); setChosen(m); };
  const confirm = async () => {
    setBusy(true); setMsg(null); const lines: string[] = []; let err = false; let d = draft;
    if (modpacks) {
      const [c] = [...chosen.values()];
      if (!(await confirmDialog(t('browser.modpackWarn', { name: c.hit.title })))) { setBusy(false); return; }
      const r = await b.importRemoteModpack(id, c.hit.source, c.hit.projectId, c.versionId || versions?.[0]?.id);
      if (r.error) { err = true; lines.push(r.error); } else { d = r.draft; lines.push(t('browser.modpackDone', { name: c.hit.title }), ...r.warnings.slice(0, 20)); }
    } else {
      // «Revisar»: primero la lista de verdad (cada elegido con las dependencias que traerá) y luego se confirma.
      const plans = await Promise.all([...chosen.values()].map(async c => ({ c, r: await b.planRemote(id, kind, c.hit.source, c.hit.projectId, c.versionId || undefined) })));
      const list = plans.map(({ c, r }) => r?.error ? `• ${c.hit.title}: ${r.error}`
        : !r.titles.length ? `• ${c.hit.title}: ${t('flujo.reviewAlready')}`
        : `• ${r.titles[0]}${r.titles.length > 1 ? `\n   + ${t('flujo.reviewDeps', { list: r.titles.slice(1).join(', ') })}` : ''}`).join('\n');
      if (!(await confirmDialog(t('flujo.reviewTitle', { list })))) { setBusy(false); return; }
    }
    if (!modpacks) for (const c of chosen.values()) {
      const r = await b.addRemote(id, kind, c.hit.source, c.hit.projectId, c.versionId || undefined);
      if (r.error) { err = true; lines.push(`${c.hit.title}: ${r.error}`); continue; }
      d = r.draft; if (r.added.length) lines.push(t('search.added', { list: r.added.join(', ') })); lines.push(...r.warnings);
    }
    set(d); setChosen(new Map()); setBusy(false); setMsg({ text: lines.length ? lines : [t('search.nothingAdded')], error: err });
    if (modpacks) return;
    const before = new Set(draft.mods.map(f => f.file)); const fresh = d.mods.map(f => f.file).filter(f => !before.has(f));
    if (!fresh.length) return;
    const similar = await link(fresh);
    if (similar.length) setMsg(m => ({ text: [...(m?.text ?? []), ...similar.map(s => t('mc.lookalike', { file: s.file.split('/').pop(), other: s.other, modId: s.modId }))], error: m?.error }));
  };

  if (!draft.minecraft && !modpacks) return <p className="muted">{t('search.needVersion')}</p>;
  const sel = active ? chosen.get(key(active)) : undefined;
  return <div className="browser">
    <nav className="br-sources">{(['modrinth', 'curseforge'] as const).map(s =>
      <button key={s} className={s === source ? 'on' : ''} onClick={() => { setSource(s); setActive(null); }}>{s === 'modrinth' ? 'Modrinth' : 'CurseForge'}</button>)}</nav>
    <div className="br-main">
      <input className="br-q" value={q} placeholder={t(modpacks ? 'browser.searchModpacks' : 'search.placeholder')} onChange={e => setQ(e.target.value)} />
      <div className="br-body">
        <ul className="br-list" ref={listRef} aria-busy={loading}>
          {cfLocked && <li className="warn-box">{t('apis.cfMissing')}
            <button onClick={() => window.dispatchEvent(new Event('lp:open-settings'))}>{t('apis.goSettings')}</button></li>}
          {error && <li className="errors">{error}</li>}
          {!cfLocked && !error && !loading && !hits.length && <li className="muted">{t('browser.noResults')}</li>}
          {hits.map(h => { const from = installed.get(key(h)); const inst = !!from; const on = chosen.has(key(h));
            return <li key={key(h)} className={`${active && key(active) === key(h) ? 'act' : ''} ${on ? 'chosen' : ''} ${inst ? 'inst' : ''}`} onClick={() => setActive(h)}
              tabIndex={0} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setActive(h); } }}>
              <input type="checkbox" checked={on} disabled={inst} onClick={e => e.stopPropagation()} onChange={() => toggle(h)} />
              {h.iconUrl ? <img src={h.iconUrl} loading="lazy" /> : <span className="br-noicon" />}
              <div><b>{h.title}{inst && ` [${from === h.source ? t('mc.installed') : t('mc.installedFrom', { source: from === 'modrinth' ? 'Modrinth' : from === 'curseforge' ? 'CurseForge' : t('mc.ownFile') })}]`}</b><small>{h.description}</small></div>
            </li>; })}
          {more && !loading && !error && <li className="br-more" ref={sentinel} aria-hidden />}
          <li className="br-more muted" role="status" aria-live="polite">
            {loading ? (page > 0 || hits.length ? t('mc.loadingMore') : t('search.searching')) : !more && hits.length > 0 && !error ? t('mc.noMore') : ''}</li>
        </ul>
        <article className="br-detail">
          {!active ? <p className="muted">{t('browser.pickToSee')}</p> : <>
            <a href={active.pageUrl} target="_blank">{active.title}</a> <small>{t('search.by', { author: active.author, downloads: active.downloads.toLocaleString(i18n.language) })}</small>
            {details?.links?.length > 0 && <p className="br-links">{details.links.map((l: any) => <a key={l.url} href={l.url} target="_blank">{t(`browser.link.${l.label}`)}</a>)}</p>}
            <hr />
            {!details ? <p className="muted">{t('version.loading')}</p> : details.error ? <p className="errors">{details.error}</p>
              : <div className="br-html" dangerouslySetInnerHTML={{ __html: toHtml(details) }} />}
          </>}
        </article>
      </div>
      <div className="br-foot">
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}>{SORTS.map(s => <option key={s} value={s}>{t(`browser.sort.${s}`)}</option>)}</select>
        <span className="br-grow" />
        {active && <label className="br-ver">{t('browser.version')}
          <select value={sel?.versionId ?? ''} disabled={!versions?.length} onChange={e => setVersion(e.target.value)}>
            <option value="">{versions === null ? t('version.loading') : versions.length ? t('browser.best') : t('browser.noVersions')}</option>
            {versions?.map(v => <option key={v.id} value={v.id}>{v.name}{v.type !== 'release' ? ` [${v.type}]` : ''}</option>)}</select></label>}
        {active && !installed.has(key(active)) && <button onClick={() => toggle(active)}>{t(chosen.has(key(active)) ? 'browser.deselect' : 'browser.select')}</button>}
        <button className="primary" disabled={!chosen.size || busy} onClick={confirm}>
          {busy ? t('browser.working') : t(modpacks ? 'browser.importModpack' : 'browser.review', { count: chosen.size })}</button>
      </div>
      {msg && <div className={msg.error ? 'errors' : 'notice'}>{msg.text.map((x, i) => <p key={i}>{x}</p>)}</div>}
    </div>
  </div>;
}
