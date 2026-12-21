// Ayuda: preguntas frecuentes (las dudas que más llegan a soporte), enlace al Discord de soporte y «Copiar diagnóstico».
// Las respuestas nombran los botones con sus mismas claves de traducción, así nunca quedan desfasadas del resto de la app.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { b } from '../api';

// TODO: poner la invitación real del Discord de soporte (https://discord.gg/…). Vacía = se muestra el aviso «todavía no está listo».
export const SUPPORT_DISCORD_URL = '';

const FAQ = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function Help() {
  const { t, i18n } = useTranslation();
  const [diag, setDiag] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const arrow = (a: string, c: string) => `${t(a)} → ${t(c)}`;
  const names = {
    conn: arrow('nav.settings', 'settings.tabs.connections'), account: arrow('nav.settings', 'settings.tabs.account'),
    version: t('steps.version'), mods: t('steps.mods'), brand: t('steps.brand'), explore: t('nav.search'),
    nxm: t('nexus.nxmTitle'), useBuilder: t('nexus.nxmSet'), fit: t('ui.bg.mode'), fill: t('ui.bg.fit.fill'), auto: t('ui.bg.fit.auto'),
    whole: t('ui.bg.fit.contain'), focus: t('ui.bg.focus'), tall: t('ui.bg.shape.tall'), files: t('juegos.files'), openFile: t('juegos.openFile'),
    addFile: t('juegos.addFile'), inGame: t('juegos.inYourGame'), uninstall: t('juegos.uninstall'), photo: t('settings.acc.changePhoto'),
    remove: t('common.remove'), save: t('common.save'), ready: t('settings.conn.ready'), add: `+ ${t('explore.add')}`,
  };
  const copy = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await b.support.diagnostics(i18n.resolvedLanguage ?? i18n.language);
      if (typeof r !== 'string') throw new Error(r?.error ?? '?');
      setDiag(r); await navigator.clipboard.writeText(r); setMsg({ ok: true, text: t('ayuda.copied') });
    } catch (e) { setMsg({ ok: false, text: t('ayuda.copyFail', { error: (e as Error).message }) }); }
    setBusy(false);
  };
  return <div className="page help">
    <h1>{t('ayuda.title')}</h1>
    <p className="muted">{t('ayuda.intro')}</p>
    <section className="card help-tour">
      <h2>{t('tour.helpTitle')}</h2>
      <p className="muted">{t('tour.helpText')}</p>
      <div className="row wrap"><button className="primary" onClick={() => window.dispatchEvent(new Event('lp:tour-app'))}>{t('tour.helpApp')}</button></div>
    </section>
    <div className="help-cols">
      <section className="help-faq" aria-labelledby="help-faq-t">
        <h2 id="help-faq-t">{t('ayuda.faqTitle')}</h2>
        {FAQ.map(n => <details key={n}><summary>{t(`ayuda.faq.${n}.q`)}</summary><p>{t(`ayuda.faq.${n}.a`, names)}</p></details>)}
      </section>
      <aside className="help-side">
        <section className="card">
          <h2>{t('ayuda.diagTitle')}</h2>
          <p className="muted">{t('ayuda.diagHint')}</p>
          <div className="row">
            <button className="primary" disabled={busy} onClick={copy}>{t('ayuda.copy')}</button>
            <button onClick={() => b.support.openLogs()}>{t('ayuda.openLogs')}</button>
          </div>
          {msg && <p className={msg.ok ? 'notice' : 'errors'} role="status">{msg.text}</p>}
          {diag && <details><summary>{t('ayuda.preview')}</summary><pre className="help-diag">{diag}</pre></details>}
        </section>
        <section className="card">
          <h2>{t('ayuda.supportTitle')}</h2>
          {SUPPORT_DISCORD_URL
            ? <a className="btn-primary" href={SUPPORT_DISCORD_URL} target="_blank" rel="noreferrer">{t('ayuda.discord')}</a>
            : <p className="muted">{t('ayuda.discordSoon')}</p>}
        </section>
      </aside>
    </div>
  </div>;
}
