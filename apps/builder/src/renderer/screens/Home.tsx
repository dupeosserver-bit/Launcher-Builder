// Inicio (diseño Concept): saludo, el proyecto más reciente en grande con sus números, en qué paso va,
// la lista corta de proyectos, el servidor de la serie y las últimas novedades. Solo muestra datos reales.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alertDialog } from '@lp/ui';
import { b } from '../api';
import { STEPS, gameSteps, progressPct, initialVisited, type StepId } from '../../shared/wizard';

export type Summary = {
  id: string; name: string;
  /** Juego del proyecto ('minecraft' o el id del catálogo). Los de otros juegos traen su nombre y sus mods reales. */
  game?: string; gameName?: string; inGame?: number;
  minecraft: string; loader: string; updatedAt: number; logoUrl?: string; packVersion: string;
  mods: number; resourcePacks: number; shaders: number; ramMb: number; tier: string | null; accent: string;
  lastStep: StepId; visited?: StepId[]; status: 'draft' | 'published' | 'unpublished'; publishedVersion?: string; finished?: boolean;
  publishedAt?: number; hasUpdateUrl?: boolean; history?: { version: string; at: number }[];
  changes?: { added: number; removed: number };
  /** Servidor de la serie (si el creador lo puso). */
  server?: string;
};

/** ¿Proyecto de otro juego (no el launcher de Minecraft)? */
export const isOtherGame = (s: Pick<Summary, 'game'>) => (s.game ?? 'minecraft') !== 'minecraft';
/** Línea corta bajo el nombre: «Minecraft 1.21 · Fabric» o «7 Days to Die · 3 mods». */
export function projectLine(s: Summary, t: (k: string, o?: any) => string) {
  return isOtherGame(s) ? `${s.gameName ?? s.game} · ${t('juegos.modsCount', { count: s.mods })}` : `Minecraft ${s.minecraft || '—'} · ${loaderName(s.loader)}`;
}
/** Portadas de los juegos (cabecera de Steam o Wikipedia): para los proyectos de otros juegos sin logo propio. */
export function useGameArt() {
  const [art, setArt] = useState<Record<string, string>>({});
  useEffect(() => { b.gameArt().then((r: any) => r && !r.error && setArt(r)); }, []);
  return art;
}
/** El logo del proyecto o, si es de otro juego y no tiene, la portada del juego. */
export const withArt = (s: Summary, art: Record<string, string>): Summary => s.logoUrl || !isOtherGame(s) ? s : { ...s, logoUrl: art[s.game!] };

const LOADER: Record<string, string> = { vanilla: 'Vanilla', forge: 'Forge', neoforge: 'NeoForge', fabric: 'Fabric' };
export const loaderName = (l: string) => LOADER[l] ?? l;

/** «hace 2 h», «ayer»… en el idioma de la interfaz. */
export function ago(ms: number, lang: string): string {
  const s = Math.round((ms - Date.now()) / 1000); const f = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const a = Math.abs(s);
  if (a < 60) return f.format(0, 'second');
  if (a < 3600) return f.format(Math.round(s / 60), 'minute');
  if (a < 86400) return f.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return f.format(Math.round(s / 86400), 'day');
  return new Date(ms).toLocaleDateString(lang);
}

export function StatusChip({ s }: { s: Summary }) {
  const { t } = useTranslation();
  // Todo lo de Mis proyectos ya está guardado (se guarda solo): el chip dice si está publicado, no si falta guardar.
  const label = s.status === 'published' ? `${t('home.status.published')} · v${s.publishedVersion ?? s.packVersion}` : t(`flujo.status.${s.status}`);
  return <span className={`chip ${s.status}`}><i />{label}</span>;
}

/** Iniciales sobre el color del pack cuando el proyecto no tiene logo (solo palabras que empiezan con letra). */
export function Mini({ s, size = 44 }: { s: Summary; size?: number }) {
  const words = s.name.split(/\s+/).filter(w => /^\p{L}/u.test(w));
  const ini = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
  return <div className="mini" style={{ width: size, height: size, background: s.logoUrl ? 'var(--surface-2)' : s.accent }}>
    {s.logoUrl ? <img src={s.logoUrl} alt="" /> : ini}
  </div>;
}

type ServerStatus = { online: boolean; players: number; max: number };
type NewsItem = { id: string; title: string; text: string; at: number; hidden?: boolean };

export function Home({ onOpen, onNew, onImport, onAll, onNews }: {
  onOpen: (id: string) => Promise<void>; onNew: () => void; onImport: () => void; onAll: () => void; onNews?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [list, setList] = useState<Summary[] | null>(null);
  const [who, setWho] = useState<string>('');
  const [opening, setOpening] = useState<string | null>(null);
  const [srv, setSrv] = useState<ServerStatus | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const art = useGameArt();
  useEffect(() => {
    const load = () => b.list().then((l: Summary[]) => {
      setList(l);
      if (!l[0]) return;
      if (l[0].server) b.serverStatus(l[0].server).then(setSrv);
      b.news(l[0].id).then((n: any) => setNews(Array.isArray(n) ? n.filter((x: NewsItem) => !x.hidden).slice(0, 3) : []));
    });
    load();
    // Al abrir: trae de la nube los proyectos hechos en otra PC y recarga si cambió algo.
    b.cloudSync().then((r: any) => { if (r && (r.pulled || r.created || r.deleted)) load(); });
    b.account.current().then((r: any) => setWho(r?.user?.username ?? '')).catch(() => {});
  }, []);
  const open = async (id: string) => {
    if (opening) return; setOpening(id);
    try { await onOpen(id); } catch (e: any) { alertDialog(String(e?.message ?? e)); } finally { setOpening(null); }
  };
  if (!list) return <div className="page" />;
  const lang = i18n.language; const hero = list[0] && withArt(list[0], art); const other = !!hero && isOtherGame(hero);
  const pending = list.filter(s => s.status !== 'published').length;
  const sub = !list.length ? t('home.subEmpty') : pending ? t('home.subPending', { count: pending }) : t('home.subAllGood');

  return <div className="home">
    <header className="home-top">
      <h1>{who ? t('home.helloName', { name: who }) : t('home.hello')}<small>{sub}</small></h1>
      <button onClick={onImport}>{t('nav.import')}</button>
      <button className="primary" onClick={onNew}>+ {t('home.new')}</button>
    </header>

    {!hero ? <section className="card home-empty">
      <h2>{t('home.emptyTitle')}</h2><p className="muted">{t('home.emptyText')}</p>
      <div className="row"><button className="primary" onClick={onNew}>+ {t('home.new')}</button><button onClick={onImport}>{t('nav.import')}</button></div>
    </section> : <>
      <section className="hero" style={{ ['--pack' as any]: hero.accent }}>
        {hero.logoUrl && <img className="hero-art" src={hero.logoUrl} alt="" />}
        <StatusChip s={hero} />
        <h2>{hero.name}</h2>
        <p>{other ? t('juegos.homeMeta', { game: hero.gameName ?? hero.game, when: ago(hero.updatedAt, lang) })
          : t('home.meta', { mc: hero.minecraft || '—', loader: loaderName(hero.loader), when: ago(hero.updatedAt, lang) })}</p>
        {/* Otros juegos: solo lo que tienen (mods bajados y puestos en el juego), nada de RAM ni shaders. */}
        {other ? <dl className="nums">
          <div><dt>{t('home.nums.mods')}</dt><dd>{hero.mods}</dd></div>
          <div><dt>{t('juegos.inGame')}</dt><dd>{hero.inGame ?? 0}</dd></div>
        </dl> : <dl className="nums">
          <div><dt>{t('home.nums.mods')}</dt><dd>{hero.mods}</dd></div>
          <div><dt>{t('home.nums.shaders')}</dt><dd>{hero.shaders}</dd></div>
          <div><dt>{t('home.nums.ram')}</dt><dd>{(hero.ramMb / 1024).toLocaleString(lang, { maximumFractionDigits: 1 })} GB</dd></div>
          <div><dt>{t('home.nums.tier')}</dt><dd>{hero.tier ? t(`home.tier.${hero.tier}`) : '—'}</dd></div>
        </dl>}
        <div className="row">
          <button className="primary" disabled={!!opening} aria-busy={opening === hero.id} onClick={() => open(hero.id)}>
            {opening === hero.id ? t('instances.opening') : t('home.continue')}</button>
        </div>
      </section>
      <StepsCard s={hero} />
      <section className="card home-list">
        <h2>{t('nav.projects')}<button className="link" onClick={onAll}>{t('home.seeAll')}</button></h2>
        {list.slice(0, 4).map(s => <button key={s.id} className="fila" disabled={!!opening} onClick={() => open(s.id)}>
          <Mini s={withArt(s, art)} /><span className="fila-txt"><b>{s.name}</b><small>{projectLine(s, t)}</small></span>
          <span className="fila-x"><StatusChip s={s} /><small>{opening === s.id ? t('instances.opening') : ago(s.updatedAt, lang)}</small></span>
        </button>)}
      </section>
      {/* Servidor de la serie: si está en línea y cuántos jugadores hay. */}
      {hero.server && <section className="card home-srv">
        <h2>{t('home.server')}</h2>
        <div className="srv-row">
          <span className={`srv-dot${srv?.online ? ' on' : ''}`} aria-hidden />
          <div><b>{!srv ? t('home.srvChecking') : srv.online ? t('home.srvOnline') : t('home.srvOffline')}</b><small>{hero.server}</small></div>
          {srv?.online && <div className="srv-n"><b>{srv.players}</b><small>{t('home.srvOf', { max: srv.max })}</small></div>}
        </div>
        {srv?.online && srv.max > 0 && <div className="bar"><i style={{ width: `${Math.min(100, (srv.players / srv.max) * 100)}%`, background: '#34d399' }} /></div>}
      </section>}
      {/* Novedades del proyecto más reciente (las 3 más nuevas que no están ocultas). */}
      <section className="card home-news">
        <h2>{t('nav.news')}{onNews && <button className="link" onClick={onNews}>+ {t('home.write')}</button>}</h2>
        {!news.length ? <p className="muted">{t('home.noNews')}</p> : news.map(n => <div key={n.id} className="home-nv">
          <span className="tag">{new Date(n.at).toLocaleDateString(lang, { day: 'numeric', month: 'short' }).toUpperCase()}</span>
          <div><b>{n.title}</b>{n.text && <p>{n.text}</p>}</div>
        </div>)}
      </section>
    </>}
  </div>;
}

/** Pasos del asistente con palomita en los que ya pasó y el actual resaltado (la lista se desplaza hasta el actual). */
function StepsCard({ s }: { s: Summary }) {
  const { t } = useTranslation();
  const steps = isOtherGame(s) ? gameSteps : STEPS.map(x => x.id);
  const cur = s.finished ? steps.length : Math.max(0, steps.indexOf(s.lastStep));
  const pct = progressPct(cur, steps.length, s.finished);
  // Palomita solo en los pasos que ya abrió (proyectos de antes: los anteriores al actual).
  const seen = new Set(initialVisited({ visited: s.visited, lastStep: s.lastStep }, steps));
  const done = (id: StepId, i: number) => !!s.finished || (i !== cur && seen.has(id));
  const ol = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ol.current, li = el?.querySelector<HTMLLIElement>('li.now');
    if (el && li) el.scrollTop = li.offsetTop - el.offsetTop - el.clientHeight / 2 + li.clientHeight / 2;
  }, [cur]);
  return <section className="card home-steps">
    <div className="steps-head"><span>{s.finished ? t('home.finished') : t('home.stepOf', { n: cur + 1, total: steps.length })}</span><span>{pct} %</span></div>
    <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
    <ol ref={ol}>{steps.map((id, i) => <li key={id} className={i === cur ? 'now' : done(id, i) ? 'done' : ''}>
      <b aria-hidden>{i !== cur && done(id, i) ? '✓' : i + 1}</b>{t(`steps.${id}`)}{i === cur && <em>{t('home.hereNow')}</em>}
    </li>)}</ol>
  </section>;
}
