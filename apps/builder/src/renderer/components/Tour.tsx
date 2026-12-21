// Mini tutorial (0.2.34): una tarjeta con pasos que señala cada parte de la pantalla (data-tour="…").
// Sale sola la primera vez (se recuerda en este PC) y se vuelve a ver con el botón «?».
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type TourStep = { title: string; text: string; target?: string };
const SEEN = (name: string) => `lp-tour-${name}`;

/** [abierto, abrir, cerrar]. Abre solo si nunca se vio (auto). Al cerrar se marca como visto. */
export function useTour(name: string, auto = true): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!auto) return;
    let seen = true; try { seen = localStorage.getItem(SEEN(name)) === '1'; } catch { /* sin almacenamiento */ }
    if (!seen) { const tm = setTimeout(() => setOpen(true), 600); return () => clearTimeout(tm); }
  }, [name, auto]);
  const close = () => { setOpen(false); try { localStorage.setItem(SEEN(name), '1'); } catch { /* sin almacenamiento */ } };
  return [open, () => setOpen(true), close];
}

export function Tour({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [i, setI] = useState(0); const s = steps[Math.min(i, steps.length - 1)];
  const card = useRef<HTMLElement>(null);
  // Resalta la parte de la pantalla de este paso y la trae a la vista.
  useLayoutEffect(() => {
    const el = s?.target ? document.querySelector<HTMLElement>(`[data-tour="${s.target}"]`) : null;
    if (!el) return;
    el.classList.add('tour-hi'); el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return () => el.classList.remove('tour-hi');
  }, [s?.target, i]);
  useEffect(() => { card.current?.focus(); }, [i]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI(x => Math.min(x + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setI(x => Math.max(x - 1, 0));
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [steps.length]);
  if (!s) return null;
  const last = i === steps.length - 1;
  return <section ref={card} className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-t" tabIndex={-1}>
    <small className="tour-n">{t('tour.step', { n: i + 1, total: steps.length })}</small>
    <h3 id="tour-t">{s.title}</h3>
    <p style={{ whiteSpace: 'pre-line' }}>{s.text}</p>
    <div className="tour-dots" aria-hidden>{steps.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
    <div className="row">
      <button className="link" onClick={onClose}>{t('tour.skip')}</button>
      <span className="br-grow" />
      {i > 0 && <button onClick={() => setI(i - 1)}>{t('tour.back')}</button>}
      <button className="primary" onClick={() => last ? onClose() : setI(i + 1)}>{last ? t('tour.done') : t('tour.next')}</button>
    </div>
  </section>;
}

/** Botón «?» que vuelve a abrir un tutorial. */
export function TourButton({ onClick, label }: { onClick: () => void; label?: string }) {
  const { t } = useTranslation();
  return <button className="tour-btn" onClick={onClick} title={label ?? t('tour.again')} aria-label={label ?? t('tour.again')}>?<span>{label ?? t('tour.again')}</span></button>;
}
