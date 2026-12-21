// Explorar en el celular, como en la PC: Minecraft (Modrinth o CurseForge: mods, modpacks, resource packs, shaders),
// Bedrock y otros juegos (CurseForge, Nexus Mods, Thunderstore), con scroll infinito, favoritos y «Añadir a…» un launcher.
// En el celular se guarda la referencia; la PC baja los archivos (y en otros juegos los pone en el juego).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLoadMore } from '@lp/ui';
import { addedMap, alreadyAdded, type AddedFrom } from '../../../packages/core/src/mods/alreadyAdded';
import { addGameMod, readGameMods, refKey } from '../../../packages/core/src/cloud/gameModRefs';
import type { PackFile } from '../../../packages/core/src/pack/schema';
import { filesOf, loadDraft, saveGameMods, saveProject, type Project } from './cloud';
import { curseforgeEntry, mcReleases, modrinthEntry, searchCurseForge, searchModrinth, searchNexus, searchThunderstore, type Hit, type Kind, type SearchKind } from './sources';
import { gameOf, isMinecraftJava, MORE_GAMES, phoneSources, sameGame, SOURCE_NAME, TOP_GAMES, type GameInfo, type PhoneSource } from './games';
import { useModrinthLinks } from './installed';
import { errText, short } from './i18n';

type Sort = 'downloads' | 'relevance' | 'newest' | 'updated';
const MC_KINDS: SearchKind[] = ['mods', 'modpacks', 'resourcepacks', 'shaderpacks'];
const FIELD = { mods: 'mods', resourcepacks: 'resourcePacks', shaderpacks: 'shaderPacks' } as const;
const LOADER: Record<string, string> = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge' };
const FAV_KEY = 'lb-favoritos';
type Fav = Hit & { kind: string; game: string };
const readFavs = (): Fav[] => { try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]'); } catch { return []; } };
/** ¿Se puede editar completo en el celular? (si no, primero hay que abrirlo en el Builder de la PC). */
export const editable = (p: Project) => !!(p.data?.v >= 2 && p.data?.draft) || (p.device === 'celular' && !p.data?.mods);
const hitKey = (h: Hit) => `${h.source}:${h.id}`;

/** Archivos de Minecraft de un proyecto (para «Ya instalado»). */
const mcFiles = (p: Project): PackFile[] => { if (!editable(p)) return []; const d = loadDraft(p); return [...d.mods, ...d.resourcePacks, ...d.shaderPacks]; };
/** ¿Este resultado ya está en el proyecto? Devuelve de dónde vino el archivo que lo cubre. */
function addedIn(p: Project, h: Hit, linked: PackFile[], java: boolean): AddedFrom | 'saved' | null {
  if (!java) return readGameMods(p.data).some(r => refKey(r) === hitKey(h)) ? 'saved' : null;
  const own = new Set(mcFiles(p).map(f => f.file)); const files = linked.filter(f => own.has(f.file));
  return alreadyAdded(files, { source: h.source ?? 'modrinth', id: h.id, slug: h.slug, title: h.title }, addedMap(files));
}

export function Explore({ projects, onChanged }: { projects: Project[]; onChanged: () => void }) {
  const { t } = useTranslation();
  const [gameId, setGameId] = useState('minecraft'); const g = gameOf(gameId)!; const java = isMinecraftJava(gameId);
  const sources = phoneSources(g);
  const [src, setSrc] = useState<PhoneSource>('modrinth'); const [kind, setKind] = useState<string>('mods');
  const [q, setQ] = useState(''); const [mc, setMc] = useState(''); const [loader, setLoader] = useState(''); const [sort, setSort] = useState<Sort>('downloads');
  const [mcs, setMcs] = useState<string[]>([]); const [hits, setHits] = useState<Hit[]>([]); const [page, setPage] = useState(0); const [more, setMore] = useState(false);
  const [err, setErr] = useState(''); const [loading, setLoading] = useState(false); const [showFilters, setShowFilters] = useState(false);
  const [favs, setFavs] = useState(readFavs); const [onlyFavs, setOnlyFavs] = useState(false); const [sel, setSel] = useState<Hit | null>(null);
  useEffect(() => { mcReleases().then(setMcs).catch(() => {}); }, []);

  const kinds: { id: string; classId?: number }[] = java ? MC_KINDS.map(id => ({ id }))
    : src === 'curseforge' && g.cfClasses?.length ? g.cfClasses.map(c => ({ id: c.kind, classId: c.classId })) : [];
  const classId = kinds.find(k => k.id === kind)?.classId;
  const run = (p: number) => {
    if (java) {
      const f = { mc: mc || undefined, loader: loader || undefined, sort };
      return src === 'modrinth' ? searchModrinth(kind as SearchKind, q, f, p * 20) : searchCurseForge(kind as SearchKind, q, f, p * 20);
    }
    if (src === 'curseforge') return searchCurseForge('mods', q, { gameId: g.cfId, classId, sort: q ? 'relevance' : 'downloads' }, p * 20);
    if (src === 'nexus') return searchNexus(g.nexus!, q, p * 20);
    return searchThunderstore(g.thunderstore!, q, p * 20);
  };
  // Cada búsqueda nueva borra los resultados viejos al momento (con 3G no se confunden con los nuevos).
  const searchKey = JSON.stringify([gameId, src, kind, q, mc, loader, sort, onlyFavs]);
  const seq = useRef(0);
  const load = (p: number) => {
    const n = ++seq.current; setLoading(true); setErr('');
    run(p).then(r => { if (n !== seq.current) return;
      setHits(prev => { if (!p) return r.hits; const seen = new Set(prev.map(hitKey)); return [...prev, ...r.hits.filter(h => !seen.has(hitKey(h)))]; });
      setPage(p); setMore((p + 1) * 20 < r.total && r.hits.length === 20); })
      .catch(e => { if (n === seq.current) { if (!p) setHits([]); setMore(false); setErr(errText(e)); } })
      .finally(() => { if (n === seq.current) setLoading(false); });
  };
  useEffect(() => {
    ++seq.current; setHits([]); setPage(0); setMore(false); setErr('');
    if (onlyFavs || !sources.length) { setLoading(false); return; }
    setLoading(true); const tm = setTimeout(() => load(0), q ? 400 : 0); return () => clearTimeout(tm);
  }, [searchKey]);
  // Scroll infinito: al acercarse al final se carga sola la página siguiente.
  const sentinel = useLoadMore({ page, more, loading, onLoad: load, resetKey: searchKey });

  const pickGame = (id: string) => {
    const ng = gameOf(id)!; setGameId(id); setSel(null); setOnlyFavs(false);
    setSrc(phoneSources(ng)[0] ?? 'curseforge'); setKind(ng.cfClasses?.[0]?.kind ?? 'mods');
  };
  const favSet = useMemo(() => new Set(favs.map(hitKey)), [favs]);
  const toggleFav = (h: Hit) => { const next = favSet.has(hitKey(h)) ? favs.filter(f => hitKey(f) !== hitKey(h)) : [...favs, { ...h, kind, game: gameId }];
    setFavs(next); try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ } };
  const shown = onlyFavs ? favs.filter(f => f.game === gameId && f.kind === kind) : hits;

  // «Ya instalado»: en qué launchers de este juego ya está cada resultado.
  const targets = projects.filter(p => sameGame(p.game, gameId));
  const linked = useModrinthLinks(useMemo(() => java ? targets.flatMap(mcFiles) : [], [projects, java]));
  const where = (h: Hit) => kind === 'modpacks' ? [] : targets.filter(p => addedIn(p, h, linked, java));

  if (sel) return <Detail hit={sel} kind={kind} game={g} projects={targets} linked={linked} fav={favSet.has(hitKey(sel))} onFav={() => toggleFav(sel)} onBack={() => setSel(null)} onChanged={onChanged} />;
  const favCount = favs.filter(f => f.game === gameId).length;
  return <section className="page"><h1>{t('m.explore.title')}</h1>
    <div className="game-chips" role="radiogroup" aria-label={t('m.explore.game')}>
      {TOP_GAMES.map(x => <button key={x.id} role="radio" aria-checked={gameId === x.id} className={gameId === x.id ? 'on' : ''} onClick={() => pickGame(x.id)}>{gameLabel(x, t)}</button>)}
      {!TOP_GAMES.some(x => x.id === gameId) && <button role="radio" aria-checked className="on">{g.name}</button>}
    </div>
    <select aria-label={t('m.explore.moreGames')} value="" onChange={e => e.target.value && pickGame(e.target.value)}>
      <option value="">{t('m.explore.moreGames')}</option>{MORE_GAMES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
    {!java && <GameNote g={g} />}
    {sources.length > 1 && <div className="seg" role="radiogroup" aria-label={t('m.explore.source')}>{sources.map(s => <button key={s} role="radio" aria-checked={src === s}
      className={src === s ? 'on' : ''} onClick={() => setSrc(s)}>{SOURCE_NAME[s]}</button>)}</div>}
    {kinds.length > 1 && <div className="seg" role="radiogroup" aria-label={t('m.explore.kind')}>{kinds.map(k => <button key={k.id} role="radio" aria-checked={kind === k.id}
      className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>{t(`m.kinds.${k.id}`)}</button>)}</div>}
    {sources.length > 0 && <>
      <input className="search" type="search" enterKeyHint="search" placeholder={t('m.explore.searchIn', { game: java ? 'Minecraft' : g.name })} value={q}
        onChange={e => { setQ(e.target.value); setOnlyFavs(false); }} />
      <div className="row-btns">
        {java && <button onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters}>{t('m.explore.filters')}{mc || loader ? ' •' : ''}</button>}
        <button className={onlyFavs ? 'on' : ''} aria-pressed={onlyFavs} onClick={() => setOnlyFavs(v => !v)}>★ {t('m.explore.favorites', { count: favCount })}</button>
      </div>
    </>}
    {showFilters && java && <div className="filters">
      <label>{t('m.explore.mcVersion')}<select value={mc} onChange={e => setMc(e.target.value)}><option value="">{t('m.explore.all')}</option>{mcs.map(v => <option key={v}>{v}</option>)}</select></label>
      {kind === 'mods' && <label>Loader<select value={loader} onChange={e => setLoader(e.target.value)}>
        <option value="">{t('m.explore.all')}</option><option value="fabric">Fabric</option><option value="forge">Forge</option><option value="neoforge">NeoForge</option></select></label>}
      <label>{t('m.explore.sort')}<select value={sort} onChange={e => setSort(e.target.value as Sort)}>
        {(['downloads', 'relevance', 'updated', 'newest'] as Sort[]).map(s => <option key={s} value={s}>{t(`m.explore.sorts.${s}`)}</option>)}</select></label>
    </div>}
    {err && <p className="error" role="alert">{err}</p>}
    {!loading && !err && !shown.length && sources.length > 0 && <p className="muted">{onlyFavs ? t('m.explore.noFavs') : t('m.explore.none')}</p>}
    <div className="hit-list" aria-busy={loading}>
      {shown.map(h => { const w = where(h);
        return <button key={hitKey(h)} className="row-card hit" onClick={() => setSel(h)}>
          {h.icon ? <img className="mini" src={h.icon} alt="" loading="lazy" /> : <span className="mini">{h.title.slice(0, 2)}</span>}
          <span className="grow"><b>{favSet.has(hitKey(h)) ? '★ ' : ''}{h.title}</b>
            {w.length > 0 && <span className="chip-s aprobado">{w.length === 1 ? t('m.explore.alreadyIn', { name: w[0].name }) : t('m.explore.alreadyInN', { count: w.length })}</span>}
            <small>{h.author ? `${h.author} · ` : ''}{t('m.explore.downloads', { n: short(h.downloads) })}{h.description ? ` · ${h.description}` : ''}</small></span></button>; })}
    </div>
    {!onlyFavs && more && !loading && <div ref={sentinel} aria-hidden className="sentinel" />}
    {!onlyFavs && <p className="muted center" role="status" aria-live="polite">{loading ? (hits.length ? t('m.explore.loadingMore') : t('m.explore.searching')) : !more && hits.length > 0 ? t('m.explore.noMore') : ''}</p>}
  </section>;
}

export const gameLabel = (g: GameInfo, t: (k: string) => string) => g.id === 'minecraft' ? t('m.games.java') : g.id === 'bedrock' ? 'Minecraft Bedrock' : g.name;

/** Lo que se puede hacer con este juego desde el celular, y lo que solo se hace en la PC. */
export function GameNote({ g }: { g: GameInfo }) {
  const { t, i18n } = useTranslation();
  return <div className="pc-only">
    <b>{t('m.games.pcOnlyTitle')}</b>
    <small>{g.anticheat ? t('m.games.anticheat') : i18n.exists(`m.games.note.${g.id}`) ? t(`m.games.note.${g.id}`) : t('m.games.pcOnly')}</small>
    {!phoneSources(g).length && <small>{t('m.games.noSearch')}</small>}
    {!!g.links?.length && <small>{t('m.explore.otherSites')} {g.links.map((l, i) => <span key={l.url}>{i > 0 && ' · '}<a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></span>)}</small>}
  </div>;
}

function Detail({ hit, kind, game, projects, linked, fav, onFav, onBack, onChanged }: { hit: Hit; kind: string; game: GameInfo; projects: Project[]; linked: PackFile[];
  fav: boolean; onFav: () => void; onBack: () => void; onChanged: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [done, setDone] = useState<Record<string, true>>({});
  const java = game.id === 'minecraft'; const modpack = java && kind === 'modpacks';
  const say = (id: string, ok: boolean, text: string) => setMsg(m => ({ ...m, [id]: { ok, text } }));
  const srcName = (s: AddedFrom) => s === 'embedded' ? t('m.explore.ownFile') : SOURCE_NAME[s];

  const add = async (p: Project) => {
    setBusy(p.id);
    try {
      if (!java) {
        const { list, added } = addGameMod(readGameMods(p.data), { source: hit.source as 'curseforge' | 'nexus' | 'thunderstore', projectId: hit.id, title: hit.title,
          ...(hit.url ? { pageUrl: hit.url } : {}), kind });
        if (!added) say(p.id, true, t('m.explore.wasThere'));
        else { await saveGameMods(p, list); setDone(d => ({ ...d, [p.id]: true })); say(p.id, true, t('m.explore.savedRef')); onChanged(); }
      } else {
        const d = loadDraft(p); const k = kind as Kind; const field = FIELD[k]; const list = d[field] as PackFile[];
        const e = hit.source === 'curseforge' ? await curseforgeEntry(k, hit.id, d.minecraft, d.loader.type) : await modrinthEntry(k, hit.id, d.minecraft, d.loader.type);
        // Mismo archivo o mismo mod (por id o enlace): no se repite.
        if (list.some(f => f.file === e.file) || alreadyAdded(list, { source: e.source, id: String((e as { projectId: unknown }).projectId) })) say(p.id, true, t('m.explore.wasThere'));
        else { await saveProject(p, { ...d, [field]: [...list, e] }, filesOf(p)); setDone(x => ({ ...x, [p.id]: true }));
          say(p.id, true, t('m.explore.added', { file: e.file.split('/').pop() })); onChanged(); }
      }
    } catch (e) { say(p.id, false, errText(e)); }
    setBusy('');
  };
  const sourceName = hit.source ? SOURCE_NAME[hit.source] : 'Modrinth';
  return <section className="page">
    <button className="back" onClick={onBack}>‹ {t('m.explore.title')}</button>
    <div className="detail-head">{hit.icon ? <img className="mini big" src={hit.icon} alt="" /> : <span className="mini big">{hit.title.slice(0, 2)}</span>}
      <div><h1>{hit.title}</h1><small>{hit.author ? `${hit.author} · ` : ''}{t('m.explore.downloads', { n: short(hit.downloads) })} · {sourceName}</small></div></div>
    {hit.description && <p>{hit.description}</p>}
    {!!hit.categories.length && <div className="chips">{hit.categories.slice(0, 8).map(c => <span key={c} className="tag">{c}</span>)}</div>}
    <div className="row-btns"><button onClick={onFav} aria-pressed={fav}>{fav ? `★ ${t('m.explore.inFavs')}` : `☆ ${t('m.explore.fav')}`}</button>
      {hit.url && <a className="btn" href={hit.url} target="_blank" rel="noreferrer">{t('m.explore.viewOn', { site: sourceName })}</a>}</div>
    {modpack ? <div className="pc-only"><b>{t('m.explore.modpackTitle')}</b><small>{t('m.explore.modpackPc')}</small></div> : <>
      <h2>{java ? t('m.explore.addTo') : t('m.explore.saveTo')}</h2>
      {!java && <GameNote g={game} />}
      {!projects.length && <p className="muted">{t('m.explore.noTargets', { game: java ? 'Minecraft' : game.name })}</p>}
      {projects.map(p => { const ok = !java || editable(p); const m = msg[p.id]; const st = done[p.id] ? 'saved' : ok ? addedIn(p, hit, linked, java) : null;
        const d = ok && java ? loadDraft(p) : null;
        return <div key={p.id} className="row-card static">
          <span className="grow"><b>{p.name}</b>
            <small>{!ok ? t('m.explore.openOnPc') : d ? `${d.minecraft || t('m.explore.noVersion')} · ${d.loader.type === 'vanilla' ? 'Vanilla' : LOADER[d.loader.type]}` : game.name}</small>
            {st && st !== 'saved' && !m && <small className="ok">{st === hit.source ? t('m.explore.isIn') : t('m.explore.isInFrom', { source: srcName(st) })}</small>}
            {m && <small className={m.ok ? 'ok' : 'error'} role="status">{m.text}</small>}</span>
          <button disabled={!ok || !!busy || !!st} onClick={() => add(p)}>{busy === p.id ? '…' : st ? t('m.explore.already') : java ? t('m.explore.add') : t('m.explore.save')}</button></div>; })}
    </>}
  </section>;
}
