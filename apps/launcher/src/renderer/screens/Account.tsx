import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountForm, BackgroundMedia, LANGS, LayoutCanvas, alertDialog, useMenuItem, type AccountUser, type Background, type Sound } from '@lp/ui';
import type { Layout, LayoutItem } from '@lp/core/src/layout/layout';
declare const window: any;

/** Sonido de los videos del fondo/bloques (bocina del jugador); bg = el creador dejó sonar el video de fondo. */
type LiveSound = (Sound & { bg: boolean }) | null;

/** Cuenta del launcher (sin premium) en Ajustes: iniciar/cerrar sesión o registrarse. */
export function Account({ onBack, onUser }: { onBack: () => void; onUser: (u: AccountUser | null) => void }) {
  const { t } = useTranslation();
  return <div className="screen narrow">
    <header><button onClick={onBack}>← {t('common.back')}</button><h2>{t('account.title')}</h2></header>
    <div className="card"><AccountForm api={window.lp.account} onUser={onUser} /></div>
  </div>;
}

/**
 * Pantalla de entrada cuando no hay sesión: premium (Microsoft) o sin premium (cuenta del launcher con nombre,
 * correo y contraseña → se juega en modo offline con ese nombre; en el futuro se sincronizará en la nube).
 * Con una sesión premium guardada el launcher entra directo, sin pasar por aquí.
 */
export function Login({ logoUrl, title, background, sound, onLogged }: { logoUrl?: string; title: string; background?: Background; sound?: Sound | null; onLogged: (u: any) => void }) {
  const { t, i18n } = useTranslation();
  // Sin Client ID (el creador no lo puso en el Builder) no hay login premium: se explica en lugar del botón.
  const [st, setSt] = useState<{ premium: boolean; accounts: boolean } | null>(null);
  useEffect(() => { window.lp.authStatus().then(setSt); }, []);
  const ms = async () => { const r = await window.lp.login(); if (r && !r.error) onLogged(r); else if (r?.error) alertDialog(i18n.exists(r.error) ? t(r.error) : r.error); };
  if (!st) return null;
  return <div className="login">
    <BackgroundMedia bg={background} sound={sound} />
    <div className="login-box">
      {logoUrl ? <img className="logo" src={logoUrl} /> : <h1 className="title">{title}</h1>}
      <div className="login-cols">
        <section className="card">
          <h4>{t('login.premium')}</h4>
          <p className="muted">{t('login.premiumHint')}</p>
          {st.premium ? <button className="primary ms" onClick={ms}>{t('home.login')}</button>
            : <p className="warn-box">{t('login.premiumOff')}</p>}
        </section>
        <section className="card">
          <h4>{t('login.offline')}</h4>
          <p className="muted">{t('login.offlineHint')}</p>
          <AccountForm api={window.lp.account} onUser={async u => { if (u) onLogged(await window.lp.currentUser()); }} />
        </section>
      </div>
    </div>
  </div>;
}

/** Botones de minimizar y cerrar (ventana sin marco, estilo «barra») y franja de arriba para arrastrar la ventana. */
export function WinControls({ maximized }: { maximized?: boolean }) {
  const { t } = useTranslation();
  return <><div className="drag-strip" aria-hidden />
    <div className="win-ctl">
      <button aria-label={t('login.minimize')} title={t('login.minimize')} onClick={() => window.lp.minimize()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M5 12h14" /></svg></button>
      {maximized && <button aria-label={t('lpm.restore')} title={t('lpm.restore')} onClick={() => window.lp.toggleMaximize()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden><rect x="4" y="8" width="12" height="12" rx="1.5" /><path d="M8 8V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H16" /></svg></button>}
      <button aria-label={t('login.closeWin')} title={t('login.closeWin')} onClick={() => window.lp.closeWindow()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div></>;
}

/**
 * Inicio de sesión «barra» (elegido por el creador): el fondo de la serie a pantalla completa, desenfocado y oscuro;
 * logo arriba a la izquierda; abajo una barra con idioma, Microsoft, sin premium, «Mantener conectado» y Discord.
 */
export function BarLogin({ pack, logoUrl, mascotUrl, background, sound, onLogged }: { pack: any; logoUrl?: string; mascotUrl?: string; background?: Background;
  sound?: Sound | null; onLogged: (u: any) => void }) {
  const { t, i18n } = useTranslation();
  const ui = pack.launcherUi; const cfg = ui.login ?? {}; const title = ui.title ?? pack.name;
  const [st, setSt] = useState<{ premium: boolean; accounts: boolean } | null>(null);
  const [keep, setKeep] = useState(true); const [dc, setDc] = useState<{ members: number } | null>(null);
  const [sheet, setSheet] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.lp.authStatus().then(setSt); window.lp.getKeep().then((k: boolean) => setKeep(k));
    if (cfg.discordInvite) window.lp.discord().then(setDc).catch(() => {});
  }, []);
  const ms = async () => {
    setBusy(true); const r = await window.lp.login(); setBusy(false);
    if (r && !r.error) onLogged(r); else if (r?.error) alertDialog(i18n.exists(r.error) ? t(r.error) : r.error);
  };
  const lang = (code: string) => { i18n.changeLanguage(code); window.lp.setLang(code); };
  if (!st) return null;
  const cur = i18n.resolvedLanguage ?? i18n.language;
  return <div className="blogin">
    <div className="blogin-bg"><BackgroundMedia bg={background} sound={sound} /></div>
    {logoUrl ? <img className="blogin-logo" src={logoUrl} alt={title} draggable={false} /> : <h1 className="blogin-title">{title}</h1>}
    {mascotUrl && <img className="blogin-mascot" src={mascotUrl} alt="" draggable={false} />}
    {sheet && <section className="blogin-sheet" role="dialog" aria-label={t('login.offline')}>
      <header><h4>{t('login.offline')}</h4><button className="blogin-x" aria-label={t('login.closeWin')} onClick={() => setSheet(false)}>×</button></header>
      <p className="muted">{t('login.offlineHint')}</p>
      <AccountForm api={window.lp.account} onUser={async u => { if (u) onLogged(await window.lp.currentUser()); }} />
    </section>}
    <div className="blogin-bar">
      {cfg.languages !== false && <label className="blogin-lang" title={t('login.language')}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>
        <span>{cur.split('-')[0].toUpperCase()}</span>
        <select aria-label={t('login.language')} value={cur} onChange={e => lang(e.target.value)}>
          {LANGS.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>}
      {st.premium && <button className="blogin-ms" disabled={busy} onClick={ms}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden><path fill="currentColor" d="M2 2h9.5v9.5H2zM12.5 2H22v9.5h-9.5zM2 12.5h9.5V22H2zM12.5 12.5H22V22h-9.5z" /></svg>
        {busy ? t('home.preparing') : t('home.login')}</button>}
      <button className={st.premium ? 'blogin-alt' : 'blogin-ms'} aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
        {t(st.premium ? 'login.noPremium' : 'login.withAccount')}</button>
      <label className="blogin-keep"><input type="checkbox" checked={keep} onChange={() => { setKeep(!keep); window.lp.setKeep(!keep); }} />{t('login.keep')}</label>
      {dc && <a className="blogin-dc" href={`https://discord.gg/${cfg.discordInvite}`} target="_blank" rel="noreferrer" title={t('login.discordMembers', { n: dc.members })}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2M16 4.9a3.2 3.2 0 0 1 0 6.2M18 14.9c1.6.7 2.7 2.4 3 5.1" /></svg>
        {new Intl.NumberFormat(i18n.language).format(dc.members)}</a>}
    </div>
    <small className="blogin-foot">© {new Date().getFullYear()} {title} · v{pack.packVersion}</small>
  </div>;
}

/**
 * Entrada armada con bloques (login.style = 'blocks'): el diseño que hizo el creador en «Diseño del menú → Pantalla de
 * entrada». Los botones integrados (idioma, Microsoft, sin premium, mantener conectado) funcionan igual que en la barra.
 */
export function BlocksLogin({ pack, logoUrl, background, sound, layout, widget, winControls, onLogged }: { pack: any; logoUrl?: string; background?: Background;
  sound?: LiveSound; layout: Layout; widget: (it: LayoutItem) => ReactNode; winControls?: ReactNode; onLogged: (u: any) => void }) {
  const { t, i18n } = useTranslation();
  const ui = pack.launcherUi; const title = ui.title ?? pack.name;
  const [st, setSt] = useState<{ premium: boolean; accounts: boolean } | null>(null);
  const [keep, setKeep] = useState(true); const [sheet, setSheet] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { window.lp.authStatus().then(setSt); window.lp.getKeep().then((k: boolean) => setKeep(k)); }, []);
  const ms = async () => {
    setBusy(true); const r = await window.lp.login(); setBusy(false);
    if (r && !r.error) onLogged(r); else if (r?.error) alertDialog(i18n.exists(r.error) ? t(r.error) : r.error);
  };
  // Integrados (logo, idioma, Microsoft, sin premium, mantener conectado): el mismo dibujo que el lienzo del Builder.
  const builtin = useMenuItem({ logoUrl, title, playerName: '', features: {},
    login: { premiumOn: !!st?.premium, languages: ui.login?.languages !== false, lang: i18n.resolvedLanguage ?? i18n.language,
      onLang: code => { i18n.changeLanguage(code); window.lp.setLang(code); }, busy, onMs: ms, sheet, onSheet: () => setSheet(!sheet),
      keep, onKeep: () => { setKeep(!keep); window.lp.setKeep(!keep); } } });
  if (!st) return null;
  const render = (it: LayoutItem): ReactNode => { const own = builtin(it); return own !== undefined ? own : widget(it); };
  return <div className="blogin-blocks">
    <LayoutCanvas layout={layout} editing={false} selected={null} onSelect={() => {}} onMove={() => {}} render={render} background={background} sound={sound}
      winControls={winControls} mediaUrl={src => `lp-asset://pack/${src.replace(/^pack:/, '')}`} onCustom={it => { if (it.action?.type === 'url') window.open(it.action.url); }}>
      {sheet && <section className="blogin-sheet" role="dialog" aria-label={t('login.offline')}>
        <header><h4>{t('login.offline')}</h4><button className="blogin-x" aria-label={t('login.closeWin')} onClick={() => setSheet(false)}>×</button></header>
        <p className="muted">{t('login.offlineHint')}</p>
        <AccountForm api={window.lp.account} onUser={async u => { if (u) onLogged(await window.lp.currentUser()); }} />
      </section>}
    </LayoutCanvas>
  </div>;
}