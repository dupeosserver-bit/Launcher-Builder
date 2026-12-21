// Botones integrados del Diseño del menú (logo, saludo, JUGAR, calidad, teclas, opciones, skin, cerrar sesión) y de la
// Pantalla de entrada (idioma, Microsoft, sin premium, mantener conectado). UNA sola forma de dibujarlos para el
// launcher del jugador y para el lienzo del Builder: así el launcher se ve exactamente como el diseño.
// El Builder no pasa acciones (los botones no hacen nada); el launcher pasa las suyas.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { LayoutItem } from '@lp/core/src/layout/layout';
import { LANGS } from './i18n';

const GlobeIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>;

/** Progreso de la descarga/preparación: pct 0–100 y el texto de la etapa ya traducido. */
export type PlayProgress = { pct: number; label: string };
export type MenuCtx = {
  logoUrl?: string | null; title: string; playerName: string;
  features: { keybinds?: boolean; options?: boolean; skin?: boolean };
  /** Calidad elegible por el jugador; tier = la elegida. */
  tier?: { canChoose: boolean; value: string | null; onChange?: (v: string) => void };
  /** Cuenta premium del jugador (cambiar skin la necesita). undefined = vista previa (se ve como premium). */
  premium?: boolean;
  /** JUGAR: busy = preparando; progress = se dibuja dentro del botón (si el diseño no tiene el bloque «Descarga»). */
  play?: { busy?: boolean; progress?: PlayProgress | null; onPlay?: () => void;
    /** Builder: raya fina de muestra abajo del botón = ahí saldrá la descarga en el launcher. */
    hint?: boolean };
  onKeys?: () => void; onOptions?: () => void; onSkin?: () => void; onLogout?: () => void;
  /** Pantalla de entrada. */
  login?: { premiumOn: boolean; languages: boolean; lang: string; onLang?: (code: string) => void; busy?: boolean; onMs?: () => void;
    sheet?: boolean; onSheet?: () => void; keep: boolean; onKeep?: () => void };
};

/** Dibujo de un integrado; undefined = no es integrado (bloque con datos: lo dibuja la app). null = no se muestra. */
export function useMenuItem(ctx: MenuCtx): (it: LayoutItem) => ReactNode | null | undefined {
  const { t } = useTranslation();
  const still = !ctx.play?.onPlay && !ctx.onLogout && !ctx.login?.onSheet;   // vista previa del Builder
  const tab = still ? -1 : undefined;
  const text = (it: LayoutItem, def: string) => it.label ? it.label.replace('{name}', ctx.playerName) : def;
  return (it: LayoutItem) => {
    switch (it.kind) {
      case 'logo': return ctx.logoUrl ? <img className="lpm-logo" src={ctx.logoUrl} alt={ctx.title} draggable={false} />
        : <h1 className="lpm-title">{text(it, ctx.title)}</h1>;
      case 'user': return <p className="lpm-hello">{text(it, t('lpm.hello', { name: ctx.playerName }))}</p>;
      case 'play': {
        const pr = ctx.play?.progress; const busy = !!ctx.play?.busy;
        // El texto de JUGAR queda en su sitio (invisible al preparar): el botón nunca cambia de tamaño.
        return <button className={`primary lpm-play${pr ? ' loading' : ''}`} tabIndex={tab} disabled={busy} aria-busy={busy || undefined} onClick={ctx.play?.onPlay}>
          <span className="lpm-play-label" aria-hidden={pr ? true : undefined}>{text(it, t('layout.kind.play'))}</span>
          {pr && <span className="lpm-play-prog" role="progressbar" aria-valuenow={Math.round(pr.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={pr.label}>
            <i style={{ width: `${Math.max(0, Math.min(100, pr.pct))}%` }} />
            <span className="lpm-play-stage">{pr.label}</span><b>{Math.round(pr.pct)} %</b></span>}
          {!pr && ctx.play?.hint && <i className="lpm-play-hint" title={t('lpm.progressHere')} aria-hidden><b /></i>}
        </button>;
      }
      case 'quality': return ctx.tier?.canChoose ? <label className="lpm-chip lpm-tier">{text(it, t('layout.kind.quality'))}
        <select value={ctx.tier.value ?? ''} disabled={!ctx.tier.onChange} tabIndex={tab} onChange={e => ctx.tier?.onChange?.(e.target.value)}>
          <option value="" disabled>{t('lpm.choose')}</option>
          {(['low', 'medium', 'high'] as const).map(k => <option key={k} value={k}>{t(`lpm.tier.${k}`)}</option>)}</select></label> : null;
      case 'keys': return ctx.features.keybinds ? <button className="lpm-btn" tabIndex={tab} onClick={ctx.onKeys}>{text(it, t('layout.kind.keys'))}</button> : null;
      case 'options': return ctx.features.options ? <button className="lpm-btn" tabIndex={tab} onClick={ctx.onOptions}>{text(it, t('layout.kind.options'))}</button> : null;
      // Cambiar skin necesita premium: sin premium se ve igual (el diseño no cambia) pero no se puede pulsar.
      case 'skin': return ctx.features.skin ? <button className="lpm-btn" tabIndex={tab} disabled={ctx.premium === false}
        title={ctx.premium === false ? t('lpm.needPremium') : undefined} onClick={ctx.onSkin}>{text(it, t('layout.kind.skin'))}</button> : null;
      case 'logout': return <button className="lpm-btn" tabIndex={tab} onClick={ctx.onLogout}>{text(it, t('layout.kind.logout'))}</button>;
      // Pantalla de entrada
      case 'lang': { const l = ctx.login; if (l && !l.languages) return null;
        const cur = l?.lang ?? 'es';
        return <label className="lpl-lang" title={t('layout.kind.lang')}><GlobeIcon />{cur.split('-')[0].toUpperCase()}
          <select aria-label={t('layout.kind.lang')} value={cur} disabled={!l?.onLang} tabIndex={tab} onChange={e => l?.onLang?.(e.target.value)}>
            {LANGS.map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select></label>; }
      case 'loginMs': return ctx.login && !ctx.login.premiumOn ? null
        : <button className="lpl-ms" tabIndex={tab} disabled={!!ctx.login?.busy} onClick={ctx.login?.onMs}>{ctx.login?.busy ? t('lpm.preparing') : text(it, t('layout.kind.loginMs'))}</button>;
      case 'loginOffline': { const solo = !!ctx.login && !ctx.login.premiumOn;
        return <button className={solo ? 'lpl-ms' : 'lpl-alt'} tabIndex={tab} aria-expanded={ctx.login?.sheet} onClick={ctx.login?.onSheet}>
          {text(it, solo ? t('lpm.withAccount') : t('layout.kind.loginOffline'))}</button>; }
      case 'keep': return <label className="lpl-keep"><input type="checkbox" checked={ctx.login?.keep ?? true} readOnly={!ctx.login?.onKeep} tabIndex={tab}
        onChange={ctx.login?.onKeep} />{text(it, t('layout.kind.keep'))}</label>;
      default: return undefined;
    }
  };
}

/** Minimizar y cerrar: fijos arriba a la derecha del lienzo (también en el Builder, para ver que ahí no va nada).
 *  Con la ventana maximizada sale también «Restaurar» (para volver siempre al tamaño normal). */
export function WinButtons({ onMinimize, onClose, maximized, onRestore }: { onMinimize?: () => void; onClose?: () => void; maximized?: boolean; onRestore?: () => void }) {
  const { t } = useTranslation(); const tab = onClose ? undefined : -1;
  return <div className="lp-winctl">
    <button tabIndex={tab} aria-label={t('lpm.minimize')} title={t('lpm.minimize')} onClick={onMinimize}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M5 12h14" /></svg></button>
    {maximized && onRestore && <button className="lp-restore" aria-label={t('lpm.restore')} title={t('lpm.restore')} onClick={onRestore}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden><rect x="4" y="8" width="12" height="12" rx="1.5" /><path d="M8 8V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H16" /></svg></button>}
    <button tabIndex={tab} aria-label={t('lpm.close')} title={t('lpm.close')} onClick={onClose}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg></button>
  </div>;
}
