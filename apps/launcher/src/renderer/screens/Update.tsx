// Aviso de actualizaciones (arriba al centro): «Buscando…», «Actualizando a la vN (n %)», «Actualizado» y, si falla, el
// motivo con «Reintentar». Nunca bloquea: si falla se juega con la versión instalada.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

export type UpdateState = { state: 'checking' } | { state: 'updating'; to: string; done: number; total: number } | { state: 'done'; to: string }
  | { state: 'latest' } | { state: 'error'; reason: string };

/** Motivo técnico → clave de texto (ENOTFOUND = el nombre del servidor no se encontró: DNS o sin internet). */
export function updateWhy(reason: string): string | null {
  if (reason === 'ENOTFOUND' || reason === 'EAI_AGAIN') return 'update.why.dns';
  if (['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH'].includes(reason)) return 'update.why.down';
  if (['TIMEOUT', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT'].includes(reason)) return 'update.why.timeout';
  if (reason === 'BAD_MANIFEST') return 'update.why.bad';
  // Firma (0.2.22): la actualización no la firmó el creador de este launcher; no se instala nada.
  if (reason === 'UNSIGNED' || reason === 'BAD_SIGNATURE' || reason === 'KEY_CHANGED') return 'update.why.signature';
  if (/^(CERT_|ERR_TLS|UNABLE_TO_VERIFY|SELF_SIGNED|DEPTH_ZERO)/.test(reason)) return 'update.why.cert';
  return null;
}

export function UpdateToast({ state, version, onRetry, onClose }: { state: UpdateState | null; version: string; onRetry: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  // «Actualizado» y «ya es la última» se van solos.
  useEffect(() => {
    if (state?.state !== 'done') return;
    const id = setTimeout(onClose, 5000); return () => clearTimeout(id);
  }, [state]);
  if (!state || state.state === 'latest') return null;
  if (state.state === 'error') {
    const why = updateWhy(state.reason);
    return <div className="upd-toast err" role="alert">
      <div><b>{t('update.failed', { v: version })}</b><small>{why ? `${t(why)} (${state.reason})` : state.reason}</small></div>
      <button onClick={onRetry}>{t('update.retry')}</button>
      <button className="upd-x" aria-label={t('update.close')} title={t('update.close')} onClick={onClose}>×</button>
    </div>;
  }
  const pct = state.state === 'updating' ? Math.round((state.done / Math.max(state.total, 1)) * 100) : null;
  return <div className="upd-toast" role="status" aria-live="polite">
    <div><b>{state.state === 'checking' ? t('update.checking') : state.state === 'done' ? t('update.done', { v: state.to }) : `${t('update.updating', { v: state.to })} (${pct} %)`}</b>
      {pct != null && <i className="upd-bar"><b style={{ width: `${pct}%` }} /></i>}</div>
  </div>;
}
