// Pantallas del menú Comunidad y Más juegos.
// Comunidad: launchers que los creadores mandan a revisar (en la nube); los admins aprueban, rechazan u ocultan.
// Más juegos: no muestra juegos inventados como si fueran reales: lo que es idea va marcado como idea.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmDialog } from '@lp/ui';
import { b } from '../api';
import { CommunitySubmit, type Resubmit } from '../components/CommunitySubmit';
import type { GameRow } from '../components/GameMods';
import { SOURCE_NAME } from '../../shared/games';

type Status = 'en_revision' | 'aprobado' | 'rechazado' | 'oculto';
type Review = { id: string; status: Status; note: string; created_at: string };
/** Tarjeta pública que se manda con cada launcher (la arma el main al enviar). */
type Card = { name?: string; accent?: string; packVersion?: string; minecraft?: string; loader?: string; mods?: number; resourcePacks?: number;
  shaders?: number; ramMb?: number; description?: string; tags?: string[] };
type Item = { id: string; localId?: string | null; card?: Card; photo?: string | null; icon?: string | null; cover?: string | null; mine?: boolean; status: Status; reviews?: Review[] };
type ReviewItem = Item & { photos: (string | null)[]; resubmitted?: boolean; sent_at?: string | null; created_at: string };
type Report = { id: string; name: string; reason: string };
type NoteState = { id: string; action: 'approve' | 'reject' | 'hide'; text: string };

/** Notas de la revisión (de la más vieja a la más nueva). */
function ReviewHistory({ reviews, pending, title }: { reviews?: Review[]; pending?: boolean; title?: string }) {
  const { t, i18n } = useTranslation();
  if (!reviews?.length) return null;
  return <div className="cm-history">
    <b>{title ?? t('community.notesTitle')}</b>
    {pending && <small className="muted">{t('community.notesPending')}</small>}
    <ol>{reviews.map(r => <li key={r.id}>
      <small><span className={`cm-st ${r.status}`}>{t(`community.status.${r.status}`)}</span> · {new Date(r.created_at).toLocaleString(i18n.language)}</small>
      <p className={r.note ? '' : 'muted'}>{r.note || t('community.noNote')}</p>
    </li>)}</ol>
  </div>;
}

/** Comunidad: aprobados, los míos y (solo admins) la revisión. */
export function Community() {
  const { t, i18n } = useTranslation();
  type Tab = 'approved' | 'mine' | 'review';
  const [tab, setTab] = useState<Tab>('approved');
  const [admin, setAdmin] = useState(false);
  useEffect(() => { b.myRole().then((r: string) => setAdmin(r === 'admin')).catch(() => { /* sin nube */ }); }, []);
  const [items, setItems] = useState<Item[] | null>(null);
  const [off, setOff] = useState(false);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [resend, setResend] = useState<Resubmit | null>(null);
  const load = () => {
    setItems(null); setErr('');
    b.communityList(tab).then((r: any) => {
      if (r?.off) { setOff(true); setItems([]); }
      else if (r?.error) { setErr(i18n.exists(r.error) ? t(r.error) : r.error); setItems([]); }
      else setItems(r);
    });
  };
  useEffect(() => { if (tab !== 'review') load(); }, [tab]);
  return <div className="page extra">
    <header className="home-top"><h1>{t('nav.community')}<small>{t('community.sub')}</small></h1>
      <button className="primary" onClick={() => setSending(true)}>{t('community.send')}</button></header>
    {off && <section className="card warn-box">{t('community.off')}</section>}
    <div className="lay-tabs" role="tablist">
      {(admin ? ['approved', 'mine', 'review'] as Tab[] : ['approved', 'mine'] as Tab[]).map(k =>
        <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''}
          onClick={() => setTab(k)}>{t(`community.tab.${k}`)}</button>)}
    </div>
    {err && <p className="errors" role="alert">{err}</p>}
    {tab === 'review' ? <ReviewPanel />
      : items === null ? <p className="muted">{t('community.loading')}</p>
      : items.length === 0 ? <section className="card home-empty"><p className="muted">{t(tab === 'approved' ? 'community.emptyApproved' : 'community.emptyMine')}</p></section>
      : <div className="cm-grid">{items.map(it => <article key={it.id} className="card cm-card">
        <div className="cm-head">
          <div className="cm-pic" style={(it.cover ?? it.photo) ? { backgroundImage: `url("${it.cover ?? it.photo}")` } : { background: it.card?.accent ?? 'var(--surface-2)' }} role="img" aria-label={it.card?.name} />
          <span className="cm-icon" style={it.icon ? undefined : { background: it.card?.accent }} aria-hidden>{it.icon ? <img src={it.icon} alt="" loading="lazy" decoding="async" /> : String(it.card?.name ?? '?').slice(0, 2).toUpperCase()}</span>
        </div>
        <div className="cm-body">
          <b>{it.card?.name}</b>
          <small>v{it.card?.packVersion}{it.card?.minecraft ? ` · Minecraft ${it.card.minecraft}` : ''}{it.card?.loader ? ` · ${it.card.loader}` : ''} · {t('community.mods', { count: it.card?.mods ?? 0 })}</small>
          {it.card?.description && <p>{it.card.description}</p>}
          {!!it.card?.tags?.length && <div className="cm-tags">{it.card.tags.map(x => <span key={x}>#{x}</span>)}</div>}
          {it.mine && <span className={`chip ${it.status === 'aprobado' ? 'published' : it.status === 'en_revision' ? 'unpublished' : 'draft'}`}><i />{t(`community.status.${it.status}`)}</span>}
          {tab === 'mine' && <ReviewHistory reviews={it.reviews} pending={it.status === 'en_revision'} />}
          {tab === 'mine' && (it.status === 'rechazado' || it.status === 'oculto') && <div className="row wrap">
            <button className="primary" onClick={() => setResend({ id: it.id, localId: it.localId, card: it.card, reviews: it.reviews })}>{t('community.fixResend')}</button></div>}
        </div>
      </article>)}</div>}
    <section className="card extra-note"><b>{t('community.whatTitle')}</b><p className="muted">{t('community.whatText')}</p></section>
    {sending && <CommunitySubmit onClose={() => setSending(false)} onSent={() => { setTab('mine'); load(); }} />}
    {resend && <CommunitySubmit resubmit={resend} onClose={() => setResend(null)} onSent={load} />}
  </div>;
}

/** Revisión (solo admins): envíos por estado, denuncias y el acceso a Microsoft de cada creador. */
function ReviewPanel() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<Status>('en_revision');
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState<NoteState | null>(null);
  const load = () => {
    setItems(null);
    b.communityReview(status).then((r: any) => setItems(Array.isArray(r) ? r : []));
    b.communityReports().then((r: any) => setReports(Array.isArray(r) ? r : []));
  };
  useEffect(load, [status]);
  const act = async (id: string, action: NoteState['action'] | 'delete', text = '') => {
    if (action === 'delete' && !(await confirmDialog(t('community.deleteConfirm')))) return;
    setBusy(id); setErr('');
    const r = await b.communityModerate(id, action, text);
    setBusy(null);
    if (r?.error) setErr(i18n.exists(r.error) ? t(r.error) : r.error);
    else { setNote(null); load(); }
  };
  return <>
    <div className="row wrap cm-review-head"><label>{t('community.show')}
      <select value={status} onChange={e => setStatus(e.target.value as Status)}>
        {(['en_revision', 'aprobado', 'rechazado', 'oculto'] as const).map(s => <option key={s} value={s}>{t(`community.status.${s}`)}</option>)}
      </select></label></div>
    {err && <p className="errors" role="alert">{err}</p>}
    {items === null ? <p className="muted">{t('community.loading')}</p>
      : items.length === 0 ? <section className="card home-empty"><p className="muted">{t('community.emptyReview')}</p></section>
      : items.map(it => <article key={it.id} className="card cm-rev">
        <div className="cm-rev-pics">{(it.icon || it.cover) && <div className="cm-head">
          <div className="cm-pic" style={it.cover ? { backgroundImage: `url("${it.cover}")` } : { background: it.card?.accent ?? 'var(--surface-2)' }} />
          {it.icon && <span className="cm-icon" aria-hidden><img src={it.icon} alt="" loading="lazy" decoding="async" /></span>}</div>}
          {(it.photos.length ? it.photos : [null]).map((u, i) =>
          <div key={i} className="cm-pic" style={u ? { backgroundImage: `url("${u}")` } : { background: it.card?.accent ?? 'var(--surface-2)' }} />)}</div>
        <div className="cm-body">
          <b>{it.card?.name}{it.resubmitted && <span className="chip unpublished cm-resent"><i />{t('community.resubmitted')}</span>}</b>
          <small>v{it.card?.packVersion}{it.card?.minecraft ? ` · Minecraft ${it.card.minecraft}` : ''}{it.card?.loader ? ` · ${it.card.loader}` : ''} · {t('community.mods', { count: it.card?.mods ?? 0 })}
            {it.card?.resourcePacks ? ` · ${it.card.resourcePacks} packs` : ''}{it.card?.shaders ? ` · ${it.card.shaders} shaders` : ''}{it.card?.ramMb ? ` · ${Math.round(it.card.ramMb / 1024)} GB RAM` : ''}</small>
          <p className="cm-full">{it.card?.description}</p>
          {!!it.card?.tags?.length && <div className="cm-tags">{it.card.tags.map(x => <span key={x}>#{x}</span>)}</div>}
          <small className="muted">{t(it.resubmitted ? 'community.resentOn' : 'community.sentOn', { date: new Date(it.sent_at ?? it.created_at).toLocaleString(i18n.language) })}</small>
          <ReviewHistory reviews={it.reviews} title={t('community.historyTitle')} />
          {note && note.id === it.id
            ? <NoteBox note={note} busy={busy === it.id} onChange={setNote} onSend={() => act(it.id, note.action, note.text)} />
            : <div className="row wrap">
              {status !== 'aprobado' && <button className="primary" disabled={busy === it.id} onClick={() => setNote({ id: it.id, action: 'approve', text: '' })}>{t('community.approve')}</button>}
              {status !== 'rechazado' && <button disabled={busy === it.id} onClick={() => setNote({ id: it.id, action: 'reject', text: '' })}>{t('community.reject')}</button>}
              {status !== 'oculto' && <button disabled={busy === it.id} onClick={() => setNote({ id: it.id, action: 'hide', text: '' })}>{t('community.hide')}</button>}
              <button className="danger" disabled={busy === it.id} onClick={() => act(it.id, 'delete')}>{t('community.delete')}</button>
            </div>}
        </div>
      </article>)}
    <h2>{t('community.reports')}</h2>
    {reports.length === 0 ? <p className="muted">{t('community.noReports')}</p> : <ul className="cm-reports">
      {reports.map(r => <li key={r.id}><b>{r.name}</b><span>{r.reason}</span>
        <button onClick={async () => { await b.communityResolveReport(r.id); load(); }}>{t('community.resolve')}</button></li>)}
    </ul>}
    <MsAccess />
  </>;
}

/** Nota para el creador al aprobar, rechazar (obligatoria) u ocultar. */
function NoteBox({ note, busy, onChange, onSend }: { note: NoteState; busy: boolean; onChange: (n: NoteState | null) => void; onSend: () => void }) {
  const { t } = useTranslation();
  return <div className="cm-note-box">
    <label>{t(note.action === 'reject' ? 'community.noteRequired' : 'community.noteOptional')}
      <textarea autoFocus rows={3} maxLength={1000} value={note.text} placeholder={t('community.notePh')} onChange={e => onChange({ ...note, text: e.target.value })} /></label>
    <div className="row wrap">
      <button className={note.action === 'approve' ? 'primary' : note.action === 'reject' ? 'danger' : ''}
        disabled={busy || (note.action === 'reject' && !note.text.trim())} onClick={onSend}>{t(`community.${note.action}`)}</button>
      <button onClick={() => onChange(null)}>{t('common.cancel')}</button>
    </div>
  </div>;
}

/** Quién puede poner el inicio de sesión de Microsoft en sus launchers (lo decide un admin). */
function MsAccess() {
  const { t } = useTranslation();
  const [list, setList] = useState<{ id: string; name: string; admin?: boolean; allowed: boolean }[] | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { b.msAccessList().then((r: any) => Array.isArray(r) ? setList(r) : setErr(r?.error ?? '')); }, []);
  const toggle = async (id: string, allowed: boolean) => {
    setBusy(id); setErr('');
    const r = await b.setMsAccess(id, allowed);
    setBusy('');
    if (Array.isArray(r)) setList(r); else setErr(r?.error ?? '');
  };
  return <section className="ms-access">
    <h2>{t('msAccess.title')}</h2>
    <p className="muted">{t('msAccess.hint')}</p>
    {err && <p className="errors">{err}</p>}
    {list === null ? <p className="muted">…</p> : <ul className="cm-reports">
      {list.map(c => <li key={c.id}><b>{c.name}</b>
        <span>{c.admin ? t('nav.admin') : c.allowed ? t('msAccess.allowed') : t('msAccess.notAllowed')}</span>
        {!c.admin && <button disabled={busy === c.id} className={c.allowed ? 'danger outline' : 'primary'} onClick={() => toggle(c.id, !c.allowed)}>
          {c.allowed ? t('msAccess.revoke') : t('msAccess.grant')}</button>}
      </li>)}
    </ul>}
  </section>;
}

type Game = { id: string; name: string; colors: [string, string]; icon: keyof typeof ART; tool: string };
// Ilustraciones PROPIAS (trazos simples sobre un degradado): no se usa arte oficial de los juegos, que tiene derechos.
const ART = {
  cube: <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></>,
  sword: <><path d="M14.5 3H21v6.5L10 20.5 3.5 14z" /><path d="m7 17-3 3M5 15l4 4" /></>,
  leaf: <><path d="M5 19C5 10 11 4 20 4c0 9-6 15-15 15z" /><path d="M5 19 14 10" /></>,
  mountain: <><path d="m3 20 6-11 4 6 2-3 6 8z" /><path d="m8 11 1.5 1.5L11 11" /></>,
  atom: <><circle cx="12" cy="12" r="1.8" /><ellipse cx="12" cy="12" rx="9" ry="3.6" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  planet: <><circle cx="12" cy="12" r="6" /><path d="M3 15c3 2 15-1 18-6" /></>,
  house: <><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10M10 20v-6h4v6" /></>,
  factory: <><path d="M3 20V10l5 3V10l5 3V6h5v14z" /><path d="M7 17h2M12 17h2" /></>,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  axe: <><path d="M14 4c4 0 6 3 6 6l-6-2z" /><path d="M14 4 4 20M12 7.5l4 2" /></>,
  city: <><path d="M3 20h18M5 20V9h5v11M10 20V4h6v16M16 20v-8h3v8" /></>,
  paw: <><circle cx="7" cy="9" r="1.8" /><circle cx="12" cy="6.5" r="1.8" /><circle cx="17" cy="9" r="1.8" /><path d="M8 17c0-3 1.8-5 4-5s4 2 4 5c0 1.5-1.5 2.5-4 2.5S8 18.5 8 17z" /></>,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  flame: <path d="M12 21c-4 0-6-2.5-6-6 0-4 4-6 4-11 3 2 8 6 8 11 0 3.5-2 6-6 6zM12 21c-1.6 0-2.5-1-2.5-2.6 0-1.8 2.5-3.4 2.5-3.4s2.5 1.6 2.5 3.4c0 1.6-.9 2.6-2.5 2.6z" />,
  rocket: <><path d="M12 3c3 2 5 6 5 10l-2 3H9l-2-3c0-4 2-8 5-10z" /><circle cx="12" cy="10" r="1.6" /><path d="M9 16l-2 4 3-1M15 16l2 4-3-1" /></>,
  boat: <><path d="M3 15h18l-3 5H6z" /><path d="M12 3v12M12 4l6 8h-6" /></>,
  foot: <><path d="M12 21c-3 0-4-2.5-3-5l3-6 3 6c1 2.5 0 5-3 5z" /><path d="M6 9l1.5-4M12 6V2M18 9l-1.5-4" /></>,
  wrench: <path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2zM14.5 6.5l3-3a4 4 0 0 1 3 3l-3 3" />,
  plug: <><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0z" /><path d="M12 17v4" /></>,
} as const;
/** Portada del juego: la foto de Steam si se pudo bajar; si no, la ilustración propia. */
function Art({ g, img }: { g: Game; img?: string }) {
  if (img) return <div className="game-art photo" style={{ backgroundImage: `url("${img}")` }} role="img" aria-label={g.name} />;
  return <div className="game-art" style={{ background: `radial-gradient(120% 120% at 20% 10%, ${g.colors[0]}, ${g.colors[1]})` }}>
    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ART[g.icon]}</svg>
  </div>;
}
const MC: Game = { id: 'minecraft', name: 'Minecraft', colors: ['#5fae3f', '#1f4d14'], icon: 'cube', tool: '' };
/** Juegos que aceptan mods, plugins o modificaciones (ideas, no prometidos). */
const IDEAS: Game[] = [
  { id: 'terraria', name: 'Terraria', colors: ['#4f7cf0', '#1b2f75'], icon: 'sword', tool: 'tModLoader' },
  { id: 'stardew', name: 'Stardew Valley', colors: ['#7ccf5a', '#2c6b2a'], icon: 'leaf', tool: 'SMAPI' },
  { id: 'skyrim', name: 'Skyrim', colors: ['#9aa5b1', '#2b3440'], icon: 'mountain', tool: 'Nexus Mods' },
  { id: 'fallout4', name: 'Fallout 4', colors: ['#d9b44a', '#5c4512'], icon: 'atom', tool: 'Nexus Mods' },
  { id: 'factorio', name: 'Factorio', colors: ['#e08a3c', '#5a2c0c'], icon: 'gear', tool: 'Factorio Mod Portal' },
  { id: 'rimworld', name: 'RimWorld', colors: ['#c98b5a', '#4a2a17'], icon: 'planet', tool: 'Steam Workshop' },
  { id: 'sims4', name: 'The Sims 4', colors: ['#56c7a0', '#145a4a'], icon: 'house', tool: 'CurseForge' },
  { id: 'satisfactory', name: 'Satisfactory', colors: ['#f0a53c', '#6b3c08'], icon: 'factory', tool: 'Satisfactory Mod Manager' },
  { id: '7dtd', name: '7 Days to Die', colors: ['#b84a3a', '#3a0f0a'], icon: 'moon', tool: 'Mods y servidores' },
  { id: 'zomboid', name: 'Project Zomboid', colors: ['#8a9a5b', '#2b3317'], icon: 'axe', tool: 'Steam Workshop' },
  { id: 'cities', name: 'Cities: Skylines', colors: ['#4ab0e8', '#0f3c5c'], icon: 'city', tool: 'Steam Workshop' },
  { id: 'palworld', name: 'Palworld', colors: ['#5ac8f0', '#155075'], icon: 'paw', tool: 'Mods y servidores' },
  { id: 'starbound', name: 'Starbound', colors: ['#8f6df0', '#2a1a6b'], icon: 'star', tool: 'Steam Workshop' },
  { id: 'dst', name: 'Don\u2019t Starve Together', colors: ['#c7783a', '#2a1607'], icon: 'flame', tool: 'Steam Workshop' },
  { id: 'spaceeng', name: 'Space Engineers', colors: ['#6b8fb5', '#1a2638'], icon: 'rocket', tool: 'Steam Workshop' },
  { id: 'valheim', name: 'Valheim', colors: ['#7f6ad1', '#241a4f'], icon: 'boat', tool: 'BepInEx' },
  { id: 'ark', name: 'ARK: Survival Ascended', colors: ['#3fb59a', '#0c3b31'], icon: 'foot', tool: 'CurseForge' },
  { id: 'rust', name: 'Rust', colors: ['#c4572e', '#4a1909'], icon: 'plug', tool: 'Oxide / uMod (plugins)' },
  { id: 'gmod', name: 'Garry\u2019s Mod', colors: ['#7d8a99', '#262c33'], icon: 'wrench', tool: 'Steam Workshop' },
  { id: 'hytale', name: 'Hytale', colors: ['#e6b04a', '#2d5e8c'], icon: 'cube', tool: 'Mods (cuando salga)' },
];
const KEY = 'lp-games-interest';
const readInterest = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };

/** Más juegos: Minecraft disponible; el resto son ideas que el creador puede marcar (se guarda en este PC). */
/** Más juegos: lo que ya se puede hacer con cada juego (mods por juego) y lo que todavía no (el .exe es solo de Minecraft). */
export function Games({ onNew }: { onNew: (game?: string) => void }) {
  const { t } = useTranslation();
  const [counts, setCounts] = useState<Record<string, number>>({}); const [want, setWant] = useState<string[]>(readInterest);
  const count = counts.minecraft ?? 0;
  const [art, setArt] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<GameRow[] | null>(null);
  useEffect(() => {
    // Proyectos por juego: cada tarjeta dice cuántos tiene (antes solo Minecraft).
    b.list().then((l: { game?: string }[]) => { const c: Record<string, number> = {}; for (const x of l) { const g = x.game ?? 'minecraft'; c[g] = (c[g] ?? 0) + 1; } setCounts(c); });
    b.gameArt().then((r: any) => r && !r.error && setArt(r));
    b.exploreGames(true).then((r: any) => setRows(r?.games?.filter((g: GameRow) => g.id !== 'minecraft') ?? []));
  }, []);
  const toggle = (id: string) => {
    const next = want.includes(id) ? want.filter(x => x !== id) : [...want, id]; setWant(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  // Con fuente de mods (CurseForge con tu llave, Nexus, Thunderstore): ya se puede. Sin fuente: sigue siendo idea.
  const ready = (rows ?? []).filter(g => g.sources.length > 0); const ideas = (rows ?? []).filter(g => !g.sources.length);
  const look = (g: GameRow): Game => IDEAS.find(x => x.id === g.id) ?? { id: g.id, name: g.name, colors: ['#4b5563', '#1f2937'], icon: 'cube', tool: g.tool };
  return <div className="page extra">
    <header className="home-top"><h1>{t('nav.games')}<small>{t('juegos.more.sub')}</small></h1></header>
    <div className="games-grid">
      <article className="game">
        <div className="game-head"><Art g={MC} img={art.minecraft} /><span className="chip published"><i />{t('juegos.more.launcher')}</span></div>
        <div className="game-inf"><h3>Minecraft</h3><small>{t('games.mcText', { count })}</small>
          <button className="primary" onClick={() => onNew()}>+ {t('home.new')}</button></div>
      </article>
      {rows === null && <p className="muted">{t('juegos.loadingGames')}</p>}
      {ready.map(g => <article key={g.id} className="game">
        <div className="game-head"><Art g={look(g)} img={art[g.id]} /><span className="chip published"><i />{t('juegos.more.mods')}</span></div>
        <div className="game-inf"><h3>{g.name}</h3><small>{g.sources.map(s => SOURCE_NAME[s]).join(' · ')}{g.install === 'open' ? ` · ${t('juegos.more.open')}` : ''}
          {' · '}{t('juegos.more.projects', { count: counts[g.id] ?? 0 })}</small>
          {g.loader && <small className="game-loader">{t('juegos.more.loader', { loader: g.loader })}</small>}
          <button className="primary" onClick={() => onNew(g.id)}>+ {t('home.new')}</button></div>
      </article>)}
      {ideas.map(g => <article key={g.id} className="game off">
        <div className="game-head"><Art g={look(g)} img={art[g.id]} /><span className="chip draft"><i />{t('games.idea')}</span></div>
        <div className="game-inf"><h3>{g.name}</h3><small>{g.tool}</small>
          <button aria-pressed={want.includes(g.id)} className={want.includes(g.id) ? 'on' : ''} onClick={() => toggle(g.id)}>
            {want.includes(g.id) ? t('games.noted') : t('games.interested')}</button></div>
      </article>)}
    </div>
    <section className="card extra-note"><b>{t('juegos.more.noteTitle')}</b><p className="muted">{t('juegos.more.noteText')}</p>
      {Object.keys(art).length > 0 && <small className="muted">{t('games.steamCredit')}</small>}</section>
  </div>;
}
