// Explorar (diseño Concept): buscar contenido por juego, con filtros, favoritos y «+ Añadir» al proyecto elegido.
// Minecraft busca en Modrinth y CurseForge sin filtrar versión; al añadir se comprueba si sirve para cada proyecto.
// Los demás juegos (catálogo, detectados en Steam/Epic y agregados a mano) usan solo las fuentes que de verdad los tienen
// (CurseForge si tu llave lo trae, Nexus Mods, Thunderstore) y bajan directo al proyecto elegido.
// Con `embed` es el buscador del paso Mods de un proyecto de otro juego (mismo componente, misma tarjeta).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alertDialog, confirmDialog, useLoadMore } from '@lp/ui';
import { b } from '../api';
import { loaderName, Mini, type Summary } from './Home';
import { GameFiles, InlineMsg, ModCard, ModInfo, Star, useDlResult, useErr, type DlMsg, type GameRow } from '../components/GameMods';
import { SOURCE_NAME, type ModSource } from '../../shared/games';
import { PackPanel } from '../components/GamePacks';

type Game = string;
type Kind = 'mods' | 'modpacks' | 'resourcepacks' | 'shaderpacks';
type Src = ModSource;
type Hit = { source: Src; projectId: string; title: string; author: string; description: string; iconUrl: string | null; downloads: number; pageUrl: string; blocked?: boolean };
type GameInfo = GameRow;
// Tipos de contenido por juego (los demás juegos solo tienen «mods»).
const KINDS: Record<string, Kind[]> = { minecraft: ['mods', 'modpacks', 'resourcepacks', 'shaderpacks'] };
const kindsOf = (id: string): Kind[] => KINDS[id] ?? ['mods'];
const initials = (n: string) => n.split(/[\s:]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const SORTS = ['relevance', 'downloads', 'newest', 'updated'] as const;
const FAV_KEY = 'lp-explore-favs';
/** Lo último que se buscó: al volver a Explorar (p. ej. tras ir a Ajustes) la búsqueda sigue ahí. */
const STATE_KEY = 'lp-explore-state';
const readFavs = (): (Hit & { game: Game; kind: Kind })[] => { try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]'); } catch { return []; } };
const readState = (): { game?: string; kind?: Kind; source?: Src; q?: string; sort?: (typeof SORTS)[number] } => {
  try { return JSON.parse(sessionStorage.getItem(STATE_KEY) ?? '{}'); } catch { return {}; }
};
const key = (h: Pick<Hit, 'source' | 'projectId'>) => `${h.source}:${h.projectId}`;
const short = (n: number, lang: string) => new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const MC_ROW: GameInfo = { id: 'minecraft', name: 'Minecraft', tool: '', sources: ['modrinth', 'curseforge'], installed: true, links: [],
  note: false, anticheat: false, custom: false, auto: false, kinds: [], install: null, loader: null };
const gameOf = (s: Summary) => s.game ?? 'minecraft';

export function Explore({ onAdd, embed }: {
  onAdd?: (projectId: string, kind: Kind, source: Src, contentId: string) => Promise<void>;
  /** Paso Mods de un proyecto de otro juego: juego fijo y todo baja a ese proyecto. */
  embed?: { game: GameInfo; proj: string; onChange: () => void };
}) {
  const { t, i18n } = useTranslation(); const lang = i18n.language;
  const saved = useMemo(() => embed ? {} : readState(), []);
  const [game, setGame] = useState<Game>(embed?.game.id ?? saved.game ?? 'minecraft'); const [kind, setKind] = useState<Kind>(embed ? (embed.game.kinds[0] ?? 'mods') as Kind : saved.kind ?? 'mods');
  const [source, setSource] = useState<Src>(embed?.game.sources[0] ?? saved.source ?? 'modrinth'); const [onlyFavs, setOnlyFavs] = useState(false);
  const [q, setQ] = useState(saved.q ?? ''); const [sort, setSort] = useState<(typeof SORTS)[number]>(saved.sort ?? 'downloads');
  const [page, setPage] = useState(0); const [more, setMore] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]); const [loading, setLoading] = useState(false); const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Hit | null>(null); const [favs, setFavs] = useState(readFavs);
  const [projects, setProjects] = useState<Summary[]>([]); const [keys, setKeys] = useState<Record<string, string[]>>({});
  const [target, setTarget] = useState<Record<string, string>>({});   // proyecto elegido por juego ('' = solo bajar)
  const [cardMsg, setCardMsg] = useState<Record<string, DlMsg>>({}); const [adding, setAddingHit] = useState<string | null>(null);
  // Otros juegos: varios elegidos con su casilla para «Revisar y confirmar (N)»; la lista tiene su propio scroll.
  const [picked, setPicked] = useState<Map<string, Hit>>(new Map()); const [batch, setBatch] = useState(false);
  // 0.2.35: «Mods» o «Modpacks» (Thunderstore y Colecciones de Nexus) en los otros juegos.
  const [mode, setMode] = useState<'mods' | 'packs'>('mods');
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => { setPicked(new Map()); setMode('mods'); }, [game]);
  const seq = useRef(0);
  // Juegos (Minecraft siempre) y sus portadas. Hasta que llega la lista se muestra «Cargando juegos…», no solo Minecraft.
  const [games, setGames] = useState<GameInfo[] | null>(embed ? [embed.game] : null);
  const [detected, setDetected] = useState<{ name: string; appid?: number }[]>([]); const [addingGame, setAddingGame] = useState(false);
  const [art, setArt] = useState<Record<string, string>>({});
  const list = games ?? [MC_ROW];
  const g = list.find(x => x.id === game) ?? (games ? list[0] : MC_ROW);
  const err = useErr(); const res = useDlResult();
  /** pick: juego recién agregado que se abre (con una fuente suya, no la de Minecraft). */
  const loadGames = (pick?: string) => b.exploreGames().then((r: any) => {
    if (!r?.games) { setGames([MC_ROW]); return; }
    setGames(r.games); setDetected(r.detected ?? []);
    const added = pick && r.games.find((x: GameInfo) => x.id === pick);
    if (added) { pickGame(added); return; }
    // El juego guardado ya no existe (p. ej. se quitó): vuelve a Minecraft.
    if (!r.games.some((x: GameInfo) => x.id === game && x.sources.length)) { setGame('minecraft'); setSource('modrinth'); setKind('mods'); }
    b.gameArt().then((a: any) => a && !a.error && setArt(a));
  });
  const loadKeys = async (l: Summary[]) => {
    const mc = l.filter(p => gameOf(p) === 'minecraft').map(p => p.id); const og = l.filter(p => gameOf(p) !== 'minecraft').map(p => p.id);
    const [a, c] = await Promise.all([mc.length ? b.projectKeys(mc) : {}, og.length ? b.gameModKeys(og) : {}]);
    setKeys({ ...(a?.error ? {} : a), ...(c?.error ? {} : c) });
  };
  useEffect(() => {
    if (embed) { b.gameModKeys([embed.proj]).then((r: any) => !r?.error && setKeys(r)); return; }
    b.list().then((l: Summary[]) => { setProjects(l); void loadKeys(l); }); loadGames();
  }, []);
  useEffect(() => { if (!embed) try { sessionStorage.setItem(STATE_KEY, JSON.stringify({ game, kind, source, q, sort })); } catch { /* sin almacenamiento */ } }, [game, kind, source, q, sort]);
  // Cambiar de juego deja filtros válidos para ese juego (los tipos de CurseForge, si los tiene).
  const pickGame = (x: GameInfo) => { if (!x.sources.length) return; setGame(x.id); setKind((x.id === 'minecraft' ? kindsOf(x.id)[0] : x.kinds[0] ?? 'mods') as Kind); setSource(x.sources[0]); setSel(null); };
  // Una fuente que este juego no tiene (p. ej. Modrinth guardado de Minecraft) se cambia por la primera suya.
  useEffect(() => { if (games && g.sources.length && !g.sources.includes(source)) setSource(g.sources[0]); }, [games, g.id]);
  // Mientras cargan los juegos, g es la fila de Minecraft: no mostrar sus fuentes ni tipos en la pantalla de otro juego.
  const ready = g.id === game;
  const kinds: string[] = game === 'minecraft' ? kindsOf('minecraft') : ready && source === 'curseforge' && g.kinds.length > 1 ? g.kinds : [];

  // Proyecto al que va «+ Añadir»: el elegido para este juego o el más reciente de ese juego.
  const gameProjects = projects.filter(p => gameOf(p) === game);
  const chosen = target[game];
  const dest: string | null = embed ? embed.proj : chosen === '' ? null : gameProjects.find(p => p.id === chosen)?.id ?? gameProjects[0]?.id ?? null;
  const have = new Set(dest ? keys[dest] ?? [] : []);
  const installedLabel = (h: Hit) => have.has(key(h)) ? t('juegos.alreadyIn') : null;

  // Búsqueda por páginas de 20; las siguientes llegan solas al bajar (scroll infinito). Un error en una página siguiente no borra lo ya cargado.
  const resetKey = `${game}|${kind}|${source}|${q}|${sort}|${games === null}|${mode}`;
  const [loadedKey, setLoadedKey] = useState('');   // búsqueda a la que pertenece lo cargado (evita pedir la página 2 de otra búsqueda)
  const search = async (p: number) => {
    if (games === null && !embed && game !== 'minecraft') return;   // aún no se sabe qué fuentes tiene el juego guardado
    const k = resetKey; const my = ++seq.current; setLoading(true); setError(null);
    const r = game === 'minecraft' ? await b.explore(game, kind, source, q, p, sort)
      : mode === 'packs' ? await b.exploreGamePacks(game, source, q, p, sort) : await b.exploreGame(game, source, q, p, sort, kind);
    if (my !== seq.current) return; setLoading(false);
    if (r?.error) { setError(err(r.error)); setMore(false); if (!p) { setHits([]); setSel(null); } return; }
    setHits(prev => { if (!p) return r; const seen = new Set(prev.map(key)); return [...prev, ...r.filter((h: Hit) => !seen.has(key(h)))]; });
    setPage(p); setMore(r.length === 20); setLoadedKey(k);
    // Sin elegir nada, el primero se abre solo; en ventana angosta no (en otros juegos el detalle sería una hoja que tapa la lista).
    // 0.2.34: también en el paso Mods (antes el panel quedaba vacío con «Elige un resultado»).
    const auto = game === 'minecraft' ? !embed : window.matchMedia('(min-width: 1151px)').matches;
    if (!p) setSel(s => s && r.some((h: Hit) => key(h) === key(s)) ? s : auto ? r[0] ?? null : null);
  };
  useEffect(() => {
    if (onlyFavs) return;
    const tm = setTimeout(() => search(0), q ? 350 : 0);
    return () => clearTimeout(tm);
  }, [resetKey, onlyFavs]);
  const sentinel = useLoadMore({ page, more: more && loadedKey === resetKey, loading, onLoad: search, resetKey, root: game !== 'minecraft' ? listRef : undefined });

  const favSet = useMemo(() => new Set(favs.map(key)), [favs]);
  const toggleFav = (h: Hit) => {
    const next = favSet.has(key(h)) ? favs.filter(f => key(f) !== key(h)) : [...favs, { ...h, game, kind }];
    setFavs(next); try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  const shown: Hit[] = onlyFavs ? favs.filter(f => f.game === game) : hits;
  // Falta la llave de CurseForge o no es válida: un solo aviso traducido (no el texto de main pegado detrás).
  const cfKeyMsg = !error ? null : /Falta la key de CurseForge/i.test(error) ? t('explore.needKey') : /key de CurseForge no es válida/i.test(error) ? t('txt.cfBadKey') : null;
  const needsKey = !!cfKeyMsg || !!error && /Nexus/.test(error) && /llave|key|Ajustes|Settings/i.test(error);   // llevar a Ajustes → Conexiones

  /** Algo se bajó o se añadió: se refresca «Ya instalado» (y la lista del paso Mods). */
  const changed = () => {
    if (embed) { embed.onChange(); b.gameModKeys([embed.proj]).then((r: any) => !r?.error && setKeys(r)); }
    else b.list().then((l: Summary[]) => { setProjects(l); void loadKeys(l); });
  };
  /** «+ Añadir» de la tarjeta: añade de verdad al proyecto elegido. */
  const add = async (h: Hit) => {
    if (game === 'minecraft') {
      if (kind === 'modpacks' || !dest || !onAdd) { setSel(h); if (!dest && kind !== 'modpacks') setCardMsg(m => ({ ...m, [key(h)]: { ok: false, text: t('juegos.needProject') } })); return; }
      setAddingHit(key(h));
      try { await onAdd(dest, kind, h.source, h.projectId); } catch (e: any) { setCardMsg(m => ({ ...m, [key(h)]: { ok: false, text: String(e?.message ?? e) } })); }
      finally { setAddingHit(null); }
      return;
    }
    setAddingHit(key(h)); setCardMsg(m => { const { [key(h)]: _x, ...rest } = m; return rest; });
    const r = await b.gameQuickAdd(dest, game, h.source, h.projectId, h.title); setAddingHit(null);
    const m = res(r, h.pageUrl); if (m.done && !dest) m.text += ' ' + t('juegos.exploreHint');
    setCardMsg(x => ({ ...x, [key(h)]: m })); if (m.done) changed();
  };

  // Otros juegos: el detalle se queda a la vista al bajar en la lista (en ventana angosta, hoja abajo). Minecraft queda igual.
  const other = game !== 'minecraft';
  const packSrc = !ready ? [] : g.sources.filter((s): s is 'thunderstore' | 'nexus' => s === 'thunderstore' || s === 'nexus');
  const header = !embed && <header className="exp-top">
    <h1>{t('nav.search')}</h1>
    <div className="exp-games" role="radiogroup" aria-label={t('explore.game')} aria-busy={games === null}>
      {games === null ? <span className="muted exp-loading">{t('juegos.loadingGames')}</span> : <>
        {games.map(x => <button key={x.id} role="radio" aria-checked={game === x.id} disabled={!x.sources.length} title={x.sources.length ? undefined : t('explore.soon')}
          className={`exp-game${game === x.id ? ' on' : ''}`} onClick={() => pickGame(x)}>
          <i style={art[x.id] ? { backgroundImage: `url("${art[x.id]}")` } : { background: x.id === 'minecraft' ? '#3f7d2c' : '#4b5563' }}>{art[x.id] ? '' : initials(x.name)}</i>
          {x.name}{!x.sources.length && <small className="exp-soon">{t('explore.soon')}</small>}</button>)}
        <button className="exp-game exp-addgame" onClick={() => setAddingGame(true)}><i>+</i>{t('juegos.addGame')}</button></>}
    </div>
  </header>;

  // ── Otros juegos (Explorar, paso Mods y Bedrock): como el paso Mods de Minecraft. Fuentes a la izquierda, buscador
  // arriba, la lista en su propia caja con scroll (el scroll infinito ocurre dentro), el detalle a la derecha y un pie
  // fijo con el orden y «Revisar y confirmar (N)». Así los botones de abajo (y los del asistente) siempre se alcanzan.
  if (other) {
    const can = (h: Hit) => h.source !== 'workshop' && !h.blocked && !installedLabel(h);
    const pickedList = [...picked.values()];
    const toggle = (h: Hit) => setPicked(m => { const n = new Map(m); if (n.has(key(h))) n.delete(key(h)); else n.set(key(h), h); return n; });
    const review = async () => {
      const list = pickedList.map(h => `• ${h.title}`).join('\n');
      const to = embed ? t('juegos.thisProject') : dest ? gameProjects.find(p => p.id === dest)?.name ?? '' : t('juegos.justDownload');
      if (!(await confirmDialog(t('juegos.reviewConfirm', { count: pickedList.length, list, dest: to })))) return;
      setBatch(true);
      for (const h of pickedList) await add(h);
      setBatch(false); setPicked(new Map());
    };
    return <div className={`explore exp-other${embed ? ' embed' : ''}`}>
      {header}
      <div className="xo">
        <nav className="br-sources xo-src" aria-label={t('explore.source')} data-tour="sources">
          {(!ready ? [] : mode === 'packs' ? packSrc : g.sources).map(s => <button key={s} aria-pressed={source === s && !onlyFavs} className={source === s && !onlyFavs ? 'on' : ''}
            onClick={() => { setSource(s); setOnlyFavs(false); setSel(null); if (s === 'curseforge') setKind((g.kinds[0] ?? 'mods') as Kind); }}>{SOURCE_NAME[s]}</button>)}
          {!embed && <button aria-pressed={onlyFavs} className={onlyFavs ? 'on' : ''} onClick={() => setOnlyFavs(!onlyFavs)}>
            <Star on={onlyFavs} /> {t('explore.favs')} {favs.filter(f => f.game === game).length}</button>}
        </nav>
        <div className="xo-main">
          <div className="xo-top">
            {packSrc.length > 0 && <div className="lp-seg xo-mode" role="radiogroup" aria-label={t('juegos.packs.mode')} data-tour="packs">
              {(['mods', 'packs'] as const).map(m => <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''}
                onClick={() => { if (m === mode) return; setMode(m); setSel(null); setPicked(new Map()); setOnlyFavs(false);
                  if (m === 'packs' && !packSrc.includes(source as never)) setSource(packSrc[0]); }}>{t(`juegos.packs.tab.${m}`)}</button>)}</div>}
            <label className="search-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              <input type="search" value={q} onChange={e => { setQ(e.target.value); setOnlyFavs(false); }} placeholder={t('explore.searchIn', { game: g.name })} aria-label={t('explore.search')} /></label>
            {kinds.length > 0 && <div className="lp-seg" role="radiogroup" aria-label={t('explore.kind')}>
              {kinds.map(k => <button key={k} role="radio" aria-checked={kind === k && !onlyFavs} className={kind === k && !onlyFavs ? 'on' : ''}
                onClick={() => { setKind(k as Kind); setOnlyFavs(false); }}>{t(`juegos.kinds.${k}`)}</button>)}</div>}
            {!embed && games !== null && <label className="exp-sort">{t('juegos.addToProject')}
              <select value={dest ?? ''} onChange={e => setTarget({ ...target, [game]: e.target.value })}>
                {gameProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value="">{t('juegos.justDownload')}</option></select></label>}
          </div>
          {!embed && (g.note || g.anticheat || g.links.length > 0) && <details className="card exp-alt xo-note">
            <summary>{t('juegos.aboutGame', { game: g.name })}</summary>
            {g.note && <p>{t(`juegos.note.${g.id}`)}</p>}
            {g.anticheat && <p className="muted">{t('juegos.anticheat')}</p>}
            {g.links.length > 0 && <p className="muted">{t('juegos.otherSites')} {g.links.map((l, i) => <span key={l.url}>{i > 0 && ' · '}<a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></span>)}</p>}
          </details>}
          {error && <div className="warn-box"><span>{cfKeyMsg ?? error}</span>
            {needsKey && <button onClick={() => window.dispatchEvent(new Event('lp:open-settings'))}>{t('explore.goSettings')}</button>}</div>}
          <div className="xo-body">
            <ul className="xo-list" ref={listRef} aria-busy={loading} aria-label={t('juegos.results')} data-tour="list">
              {!error && !loading && !shown.length && games !== null && <li className="muted xo-empty">{onlyFavs ? t('explore.noFavs') : t('explore.none')}</li>}
              {shown.map(h => { const k = key(h); const inst = installedLabel(h); const on = picked.has(k);
                return <li key={k} className={`xo-row${sel && key(sel) === k ? ' act' : ''}${on ? ' chosen' : ''}${inst ? ' inst' : ''}`}>
                  {mode === 'packs' ? <span aria-hidden /> : <input type="checkbox" checked={on} disabled={!can(h) || batch} aria-label={`${t('browser.select')}: ${h.title}`} onChange={() => toggle(h)} />}
                  <button className="xo-open" onClick={() => setSel(h)} aria-current={sel && key(sel) === k ? 'true' : undefined}>
                    <span className="exp-ic">{h.iconUrl ? <img src={h.iconUrl} alt="" loading="lazy" /> : h.title.slice(0, 2).toUpperCase()}</span>
                    <span className="xo-txt"><b>{h.title}</b>
                      <small>{h.author || '—'} · {t('juegos.dlCount', { n: short(h.downloads, lang) })}{mode === 'packs' && (h as any).mods ? <> · {t('juegos.packs.modsN', { n: (h as any).mods })}</> : null}{inst && <> · <span className="xo-ok">✓ {inst}</span></>}{h.blocked && <> · {t('juegos.cfOnlyChip')}</>}</small>
                      <small className="xo-desc">{h.description}</small></span>
                  </button>
                  {mode === 'packs' ? <button className="xo-add" onClick={() => setSel(h)}>{t('juegos.packs.see')}</button>
                    : h.source === 'workshop' ? <a className="btn-link xo-add" href={h.pageUrl} target="_blank" rel="noreferrer">{t('juegos.steamSubscribe')}</a>
                    : h.blocked ? <a className="btn-link xo-add" href={h.pageUrl} target="_blank" rel="noreferrer">{t('juegos.cfOpen')}</a>
                    : <button className="xo-add" disabled={adding === k || !!inst || batch} onClick={() => add(h)}>
                      {adding === k ? t('juegos.adding') : inst ? '✓' : `+ ${t('explore.add')}`}</button>}
                  {cardMsg[k] && <div className="xo-msg"><InlineMsg m={cardMsg[k]} onRetry={() => add(h)} /></div>}
                </li>; })}
              {!onlyFavs && more && loadedKey === resetKey && !loading && !error && <li className="xo-more" ref={sentinel} aria-hidden />}
              {!onlyFavs && <li className="xo-more muted" role="status" aria-live="polite">
                {loading ? (hits.length ? t('mc.loadingMore') : t('search.searching')) : !more && hits.length > 0 && !error ? t('mc.noMore') : ''}</li>}
            </ul>
            {sel && <div className="exp-sheet-bg" onClick={() => setSel(null)} aria-hidden />}
            {sel && mode === 'packs' ? <PackPanel game={game} gameName={g.name} hit={sel} onClose={() => setSel(null)} />
              : sel ? <Detail hit={sel} game={game} kind={kind} projects={gameProjects} keys={keys} dest={dest} fav={favSet.has(key(sel))}
                onFav={embed ? undefined : () => toggleFav(sel)} onAdd={onAdd} onChanged={changed} onClose={() => setSel(null)} />
              : <aside className="card exp-det xo-nodet" data-tour="detail"><div className="xo-howto"><b>{t('juegos.howto.title')}</b>
                <ol><li>{t('juegos.howto.open')}</li><li>{t('juegos.howto.add')}</li><li>{t('juegos.howto.many')}</li><li>{t('juegos.howto.translate')}</li></ol></div></aside>}
          </div>
          <div className="xo-foot" data-tour="review">
            {!onlyFavs && <label className="exp-sort">{t('explore.sortBy')}
              <select value={sort} onChange={e => setSort(e.target.value as never)}>{SORTS.map(s => <option key={s} value={s}>{t(`explore.sort.${s}`)}</option>)}</select></label>}
            <span className="br-grow" />
            {pickedList.length > 0 && <button className="link" disabled={batch} onClick={() => setPicked(new Map())}>{t('juegos.clearPicked')}</button>}
            {mode === 'mods' && <button className="primary" disabled={!pickedList.length || batch} onClick={review}>
              {batch ? t('juegos.adding') : t('browser.review', { count: pickedList.length })}</button>}
            {mode === 'packs' && <small className="muted">{t('juegos.packs.footHint')}</small>}
          </div>
        </div>
      </div>
      {addingGame && <AddGame detected={detected} onClose={() => setAddingGame(false)} onAdded={id => { setAddingGame(false); void loadGames(id); }} />}
    </div>;
  }

  return <div className={`explore${embed ? ' embed' : ''}`}>
    {header}

    <div className="exp-row">
      {kinds.length > 0 && <div className="lp-seg" role="radiogroup" aria-label={t('explore.kind')}>
        {kinds.map(k => <button key={k} role="radio" aria-checked={kind === k && !onlyFavs} className={kind === k && !onlyFavs ? 'on' : ''}
          onClick={() => { setKind(k as Kind); setOnlyFavs(false); }}>{g.id === 'minecraft' ? t(`explore.kinds.${k}`) : t(`juegos.kinds.${k}`)}</button>)}
      </div>}
      <label className="search-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        <input type="search" value={q} onChange={e => { setQ(e.target.value); setOnlyFavs(false); }} placeholder={t('explore.searchIn', { game: g.name })} aria-label={t('explore.search')} /></label>
    </div>
    <div className="exp-row">
      <div className="lp-seg" role="radiogroup" aria-label={t('explore.source')}>
        {g.sources.map(s => <button key={s} role="radio" aria-checked={source === s && !onlyFavs} className={source === s && !onlyFavs ? 'on' : ''}
          onClick={() => { setSource(s); setOnlyFavs(false); if (s === 'curseforge' && g.id !== 'minecraft') setKind((g.kinds[0] ?? 'mods') as Kind); }}>{SOURCE_NAME[s]}</button>)}
        {!embed && <button role="radio" aria-checked={onlyFavs} className={onlyFavs ? 'on' : ''} onClick={() => setOnlyFavs(!onlyFavs)}>
          <Star on={onlyFavs} /> {t('explore.favs')} {favs.filter(f => f.game === game).length}</button>}
      </div>
      {!onlyFavs && <label className="exp-sort">{t('explore.sortBy')}
        <select value={sort} onChange={e => setSort(e.target.value as never)}>{SORTS.map(s => <option key={s} value={s}>{t(`explore.sort.${s}`)}</option>)}</select></label>}
      {/* A qué proyecto va «+ Añadir» (solo proyectos de este juego). */}
      {!embed && games !== null && <label className="exp-sort">{t('juegos.addToProject')}
        <select value={dest ?? ''} onChange={e => setTarget({ ...target, [game]: e.target.value })}>
          {gameProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          {game !== 'minecraft' && <option value="">{t('juegos.justDownload')}</option>}
          {game === 'minecraft' && !gameProjects.length && <option value="">{t('juegos.noProjects')}</option>}
        </select></label>}
    </div>

    <div className="exp-body">
      <div className="exp-main">
        {/* Cómo se usan los mods de este juego (anticheat, cargador, páginas sin API). En el paso Mods ya sale arriba. */}
        {!embed && g.id !== 'minecraft' && (g.note || g.anticheat || g.links.length > 0) && <div className="card exp-alt">
          {g.note && <p>{t(`juegos.note.${g.id}`)}</p>}
          {g.anticheat && <p className="muted">{t('juegos.anticheat')}</p>}
          {g.links.length > 0 && <p className="muted">{t('juegos.otherSites')} {g.links.map((l, i) => <span key={l.url}>{i > 0 && ' · '}<a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></span>)}</p>}
        </div>}
        {error && <div className="warn-box"><span>{cfKeyMsg ?? error}</span>
          {needsKey && <button onClick={() => window.dispatchEvent(new Event('lp:open-settings'))}>{t('explore.goSettings')}</button>}</div>}
        {!error && !loading && !shown.length && games !== null && <p className="muted">{onlyFavs ? t('explore.noFavs') : t('explore.none')}</p>}
        <div className={`exp-grid${loading && !page ? ' loading' : ''}`} aria-busy={loading}>
          {shown.map(h => <ModCard key={key(h)} h={h} sel={!!sel && key(sel) === key(h)} installed={installedLabel(h)}
            fav={embed ? undefined : { on: favSet.has(key(h)), toggle: () => toggleFav(h) }} busy={adding === key(h)} msg={cardMsg[key(h)]}
            onOpen={() => setSel(h)} onAdd={() => add(h)} onRetry={() => add(h)} />)}
        </div>
        {!onlyFavs && more && loadedKey === resetKey && !loading && !error && <div className="exp-more" ref={sentinel} aria-hidden />}
        {!onlyFavs && <p className="exp-more muted" role="status" aria-live="polite">
          {loading ? (hits.length ? t('mc.loadingMore') : t('search.searching')) : !more && hits.length > 0 && !error ? t('mc.noMore') : ''}</p>}
      </div>
      {sel && other && <div className="exp-sheet-bg" onClick={() => setSel(null)} aria-hidden />}
      {sel && <Detail hit={sel} game={game} kind={kind} projects={gameProjects} keys={keys} dest={dest} fav={favSet.has(key(sel))}
        onFav={embed ? undefined : () => toggleFav(sel)} onAdd={onAdd} onChanged={changed} onClose={other ? () => setSel(null) : undefined} />}
    </div>
    {addingGame && <AddGame detected={detected} onClose={() => setAddingGame(false)} onAdded={id => { setAddingGame(false); void loadGames(id); }} />}
  </div>;
}

/** Panel derecho: detalle, favorito y «Añadir a un launcher» con «Sirve / No sirve» por proyecto. */
function Detail({ hit, game, kind, projects, keys, dest, fav, onFav, onAdd, onChanged, onClose }: { hit: Hit; game: Game; kind: Kind; projects: Summary[];
  keys: Record<string, string[]>; dest: string | null; fav: boolean; onFav?: () => void;
  onAdd?: (projectId: string, kind: Kind, source: Src, contentId: string) => Promise<void>; onChanged: () => void; onClose?: () => void }) {
  const { t, i18n } = useTranslation();
  const [fits, setFits] = useState<Record<string, boolean | null>>({}); const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const addable = game === 'minecraft' && kind !== 'modpacks' && !!onAdd;
  const has = (p: string) => (keys[p] ?? []).includes(key(hit));
  useEffect(() => {
    setFits({}); setTarget(null); if (!addable) return;
    let live = true;
    for (const p of projects) {
      setFits(f => ({ ...f, [p.id]: null }));
      b.exploreFits(hit.source, hit.projectId, kind, p.minecraft, p.loader).then((r: any) => {
        if (!live) return; const ok = r === true; setFits(f => ({ ...f, [p.id]: ok }));
        if (ok && !has(p.id)) setTarget(cur => cur ?? p.id);
      });
    }
    return () => { live = false; };
  }, [hit, kind, projects, addable]);
  const add = async () => {
    if (!target || !onAdd) return; setBusy(true);
    try { await onAdd(target, kind, hit.source, hit.projectId); } catch (e: any) { alertDialog(String(e?.message ?? e)); } finally { setBusy(false); }
  };
  const tp = projects.find(p => p.id === target);
  // Al elegir otro mod, su detalle empieza arriba (la lista no se mueve).
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.scrollTo?.({ top: 0 }); }, [hit.source, hit.projectId]);
  const other = game !== 'minecraft';
  // «Ver en grande»: el mismo panel ocupa casi toda la ventana (para leer la descripción y ver las fotos sin apretarse).
  const [big, setBig] = useState(false);
  useEffect(() => { if (!big) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [big]);
  return <>{big && <div className="exp-big-bg" onClick={() => setBig(false)} aria-hidden />}<aside ref={box} data-tour="detail" className={`card exp-det${big ? ' big' : ''}`} aria-label={hit.title} aria-modal={big || undefined} role={big ? 'dialog' : undefined}>
    <div className="exp-det-head"><span className="exp-ic big">{hit.iconUrl ? <img src={hit.iconUrl} alt="" /> : hit.title.slice(0, 2).toUpperCase()}</span>
      <div><h3>{hit.title}</h3><small>{t('explore.byDl', { author: hit.author || '—', dl: short(hit.downloads, i18n.language) })}</small></div>
      {other && <button className="exp-det-big" aria-pressed={big} onClick={() => setBig(!big)}>{big ? t('juegos.detail.small') : t('juegos.detail.big')}</button>}
      {onClose && !big && <button className="exp-det-close" aria-label={t('juegos.detail.close')} title={t('juegos.detail.close')} onClick={onClose}>×</button>}</div>
    {other ? <ModInfo game={game} hit={hit} /> : <p>{hit.description}</p>}
    {onFav && <button onClick={onFav} aria-pressed={fav}><Star on={fav} /> {fav ? t('explore.inFavs') : t('explore.toFavs')}</button>}
    <b className="exp-det-t">{game === 'minecraft' ? t('explore.addTo') : t('juegos.filesTitle')}</b>
    {game !== 'minecraft' ? <>
        <GameFiles game={game} hit={hit} proj={dest} onDone={onChanged} />
        {!dest && <><div className="row wrap"><button onClick={() => b.gameOpenFolder(null, game)}>{t('juegos.openFolder')}</button></div>
          <p className="muted">{t('juegos.exploreHint')}</p></>}</>
      : !addable ? <p className="muted">{t('explore.modpackHint')}</p>
      : !projects.length ? <p className="muted">{t('home.emptyTitle')}</p>
      : <div className="exp-lans" role="radiogroup" aria-label={t('explore.addTo')}>
        {projects.map(p => { const f = fits[p.id]; const inst = has(p.id);
          return <button key={p.id} role="radio" aria-checked={target === p.id} disabled={f !== true || inst} className={target === p.id ? 'on' : ''} onClick={() => setTarget(p.id)}>
            <Mini s={p} size={34} /><span><b>{p.name}</b><small>{loaderName(p.loader)} {p.minecraft}</small></span>
            <span className={`chip ${inst || f === true ? 'published' : 'draft'}`}><i />{inst ? t('juegos.alreadyIn') : f == null ? t('explore.checking') : f ? t('explore.fits') : t('explore.noFit')}</span>
          </button>; })}
      </div>}
    {addable && <button className="primary" disabled={!target || busy} onClick={add}>{busy ? t('instances.opening') : tp ? t('explore.addToName', { name: tp.name }) : t('explore.add')}</button>}
    <a className="exp-link" href={hit.pageUrl} target="_blank" rel="noreferrer">{t('explore.viewOn', { site: SOURCE_NAME[hit.source] })}</a>
  </aside></>;
}

/** «Agregar juego»: buscar por nombre en CurseForge (los juegos de tu llave) y en Nexus; los detectados sin fuente salen como sugerencia. */
function AddGame({ detected, onClose, onAdded }: { detected: { name: string; appid?: number }[]; onClose: () => void; onAdded: (id: string) => void }) {
  const { t } = useTranslation(); const err = useErr();
  const [q, setQ] = useState(''); const [res, setRes] = useState<{ name: string; cfId?: number; nexus?: string; mods?: number }[] | null>(null);
  const [msg, setMsg] = useState(''); const [appid, setAppid] = useState<number | undefined>();
  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const tm = setTimeout(() => b.gameCatalogSearch(q).then((r: any) => r?.error ? setMsg(err(r.error)) : setRes(r)), 300);
    return () => clearTimeout(tm);
  }, [q]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const add = async (x: { name: string; cfId?: number; nexus?: string }) => {
    const r = await b.addCustomGame({ ...x, appid }); if (r?.error) return setMsg(err(r.error)); onAdded(r.id);
  };
  return <div className="tp-backdrop" onClick={onClose}>
    <section className="tp-modal" role="dialog" aria-modal="true" aria-labelledby="ag-title" onClick={e => e.stopPropagation()}>
      <h2 id="ag-title">{t('juegos.addGame')}</h2><p className="muted">{t('juegos.addHint')}</p>
      <label className="search-box"><input autoFocus type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('juegos.addSearch')} aria-label={t('juegos.addSearch')} /></label>
      {detected.length > 0 && !q && <><b className="exp-det-t ag-detected">{t('juegos.detectedTitle')}</b>
        <div className="row wrap">{detected.map(d => <button key={d.name} onClick={() => { setQ(d.name); setAppid(d.appid); }}>{d.name}</button>)}</div></>}
      {res && !res.length && <p className="muted">{t('juegos.addNone')}</p>}
      {res && res.length > 0 && <ul className="list">{res.map(x => <li key={x.name}>
        <span><b>{x.name}</b> {x.cfId && <small className="badge">CurseForge</small>}{x.nexus && <small className="badge">Nexus Mods</small>}</span>
        <button className="primary" onClick={() => add(x)}>{t('juegos.add')}</button></li>)}</ul>}
      {msg && <p className="errors">{msg}</p>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button onClick={onClose}>{t('common.cancel')}</button></div>
    </section>
  </div>;
}
