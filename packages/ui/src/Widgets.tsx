// Bloques con datos de la serie (Fase 2): novedades, servidor, requisitos del sistema, redes, Discord, descarga,
// mascota, texto y galería. Solo dibujan: cada app (launcher del jugador o vista previa del Builder) les pasa sus datos.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons';
import type { IconId } from '@lp/core/src/layout/layout';

export type NewsEntry = { id: string; title: string; text: string; at: number };
/** Las novedades que salen en el bloque: en modo completo todas (la más nueva arriba); si no, las 3 primeras. */
export function newsToShow(items: NewsEntry[], full?: boolean): NewsEntry[] {
  return full ? [...items].sort((a, b) => b.at - a.at) : items.slice(0, 3);
}
/** full = el bloque del editor visual y la ventanita «Noticias»: todas las novedades con su texto completo
 *  (saltos de línea y emojis tal cual) y scroll dentro del bloque si no caben. Sin full: el resumen de siempre. */
export function NewsBlock({ items, full }: { items: NewsEntry[]; full?: boolean }) {
  const { t, i18n } = useTranslation();
  const list = newsToShow(items, full);
  const body = list.length === 0 ? <p className="lpw-empty">{t('w.noNews')}</p> : list.map(n => <article key={n.id}>
    <small>{new Date(n.at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }).toUpperCase()}</small>
    <b>{n.title}</b>{n.text && <p>{n.text}</p>}</article>);
  return <div className={`lpw lpw-news${full ? ' lpw-news-full' : ''}`}>
    <h3>{t('w.news')}</h3>
    {full ? <div className="lpw-scroll" tabIndex={0}>{body}</div> : body}
  </div>;
}

/** names: quiénes están (players.sample del ping); null = el servidor no da la lista. */
export type ServerState = { online: boolean; players?: number; max?: number; names?: string[] | null } | null;
/** Bloque «Servidor»: solo informa (en línea o no, cuántos y quiénes). No abre el juego: eso es siempre JUGAR.
 *  Al tocarlo se abre la lista completa de jugadores. La app lo vuelve a preguntar cada ~30 s. */
export function ServerBlock({ address, status }: { address?: string; status: ServerState }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const on = !!status?.online;
  const names = on ? status!.names : undefined;
  const preview = names?.length ? names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '') : null;
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);
  return <div className="lpw-server-wrap">
    <button type="button" className="lpw lpw-server" disabled={!on} aria-expanded={open} title={on ? t('w.srvSeeAll') : undefined} onClick={() => setOpen(!open)}>
      <span className={`lpw-dot${on ? ' on' : ''}`} aria-hidden />
      <span className="lpw-srv-txt"><b>{!address ? t('w.noServer') : !status ? t('w.checking') : on ? t('w.online') : t('w.offline')}</b>
        <small>{on ? (preview ?? (status!.players ? t('w.srvNoNames') : t('w.srvNobody'))) : address ?? ''}</small></span>
      {on && <strong>{status!.players}<small>/{status!.max}</small></strong>}
    </button>
    {open && on && <div className="lpw-srv-list" role="dialog" aria-label={t('w.srvPlayers', { n: status!.players, max: status!.max })}>
      <header><b>{t('w.srvPlayers', { n: status!.players, max: status!.max })}</b>
        <button type="button" aria-label={t('w.srvClose')} onClick={() => setOpen(false)}>×</button></header>
      {names == null ? <p>{t('w.srvNoNames')}</p> : !names.length ? <p>{status!.players ? t('w.srvNoNames') : t('w.srvNobody')}</p>
        : <ul>{names.map(n => <li key={n}>{n}</li>)}</ul>}
      {names && names.length > 0 && (status!.players ?? 0) > names.length && <small>{t('w.srvMore', { n: (status!.players ?? 0) - names.length })}</small>}
      <small className="lpw-srv-addr">{address}</small>
    </div>}
  </div>;
}

export const REQ_OS = ['windows', 'mac', 'linux'] as const;
const ROWS = ['os', 'arch', 'cpu', 'cpuFeatures', 'gpu', 'ram', 'storage'] as const;
type ReqSide = Partial<Record<(typeof ROWS)[number], string>>;
export type Requirements = Partial<Record<(typeof REQ_OS)[number], { min: ReqSide; rec: ReqSide }>>;
export function RequirementsBlock({ req }: { req: Requirements }) {
  const { t } = useTranslation();
  const systems = REQ_OS.filter(o => req[o]);
  const [os, setOs] = useState(systems[0] ?? 'windows');
  const cur = req[os];
  const rows = ROWS.filter(r => cur?.min?.[r] || cur?.rec?.[r]);
  return <div className="lpw lpw-req">
    <div className="lpw-req-head"><h3>{t('w.requirements')}</h3>
      {systems.length > 1 && <div className="lpw-tabs" role="tablist">{systems.map(o => <button key={o} role="tab" aria-selected={os === o}
        className={os === o ? 'on' : ''} onClick={() => setOs(o)}>{t(`w.os.${o}`)}</button>)}</div>}</div>
    {!cur || rows.length === 0 ? <p className="lpw-empty">{t('w.noReq')}</p> : <table>
      <thead><tr><th /><th>{t('w.min')} <span className="lpw-fps">30 FPS</span></th><th className="rec">{t('w.rec')} <span className="lpw-fps">60 FPS</span></th></tr></thead>
      <tbody>{rows.map(r => <tr key={r}><th scope="row">{t(`w.row.${r}`)}</th><td>{cur.min?.[r] ?? '—'}</td><td className="rec">{cur.rec?.[r] ?? '—'}</td></tr>)}</tbody>
    </table>}
  </div>;
}

export function SocialsBlock({ links, vertical, onOpen }: { links: { icon: IconId; url: string }[]; vertical?: boolean; onOpen?: (url: string) => void }) {
  const { t } = useTranslation();
  if (!links.length) return <div className="lpw lpw-socials lpw-empty-socials">{t('w.noSocials')}</div>;
  return <nav className={`lpw lpw-socials${vertical ? ' vertical' : ''}`} aria-label={t('w.socials')}>
    {links.map((l, i) => <button key={i} title={l.url} aria-label={l.icon} onClick={() => onOpen?.(l.url)}><Icon id={l.icon} size={20} /></button>)}
  </nav>;
}

export function DiscordBlock({ members, onOpen }: { members: number | null; onOpen?: () => void }) {
  const { t, i18n } = useTranslation();
  return <button className="lpw lpw-discord" onClick={onOpen} disabled={!onOpen}>
    <Icon id="discord" size={22} />
    <span><b>{members == null ? 'Discord' : new Intl.NumberFormat(i18n.language).format(members)}</b><small>{members == null ? t('w.join') : t('w.members')}</small></span>
  </button>;
}

export function ProgressBlock({ done, total, label }: { done: number; total: number; label?: string }) {
  const { t } = useTranslation();
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return <div className="lpw lpw-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? t('w.download')}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
    <div><i style={{ width: `${pct}%` }} /></div><b>{pct}%</b>
  </div>;
}

export function TextBlock({ body }: { body?: string }) {
  const { t } = useTranslation();
  return <div className="lpw lpw-text">{body?.trim() ? body : <span className="lpw-empty">{t('w.textPh')}</span>}</div>;
}

export function GalleryBlock({ urls }: { urls: string[] }) {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  useEffect(() => { if (urls.length < 2) return; const id = setInterval(() => setI(n => (n + 1) % urls.length), 5000); return () => clearInterval(id); }, [urls.length]);
  if (!urls.length) return <div className="lpw lpw-gallery lpw-empty">{t('w.noImages')}</div>;
  return <div className="lpw lpw-gallery">
    {urls.map((u, n) => <img key={u} src={u} alt="" draggable={false} className={n === i % urls.length ? 'on' : ''} />)}
    {urls.length > 1 && <div className="lpw-dots">{urls.map((_, n) => <button key={n} aria-label={`${n + 1}`} className={n === i % urls.length ? 'on' : ''} onClick={() => setI(n)} />)}</div>}
  </div>;
}

export function MascotBlock({ url }: { url?: string }) {
  const { t } = useTranslation();
  return url ? <img className="lpw-mascot" src={url} alt="" draggable={false} /> : <div className="lpw lpw-empty">{t('w.noMascot')}</div>;
}
