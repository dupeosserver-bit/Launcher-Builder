import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Diálogos propios en lugar de alert()/confirm() nativos: en Electron (Windows), tras un diálogo nativo los campos de
// texto pueden quedarse sin recibir teclado hasta que la ventana pierde y recupera el foco.
/** labels: textos de los botones que dicen qué pasa («Dejarla» / «Quitarla») en vez de Cancelar / Aceptar. */
type Labels = { ok?: string; cancel?: string };
type Req = { kind: 'alert' | 'confirm'; text: string; labels?: Labels; resolve: (ok: boolean) => void };
let push: ((r: Req) => void) | null = null;
const queue: Req[] = [];
const open = (kind: Req['kind'], text: string, labels?: Labels) => new Promise<boolean>(resolve => {
  const r = { kind, text, labels, resolve }; if (push) push(r); else queue.push(r);
});
export const confirmDialog = (text: string, labels?: Labels) => open('confirm', text, labels);
export const alertDialog = (text: string) => open('alert', text).then(() => undefined);

/** Se monta una vez junto a la app. */
export function DialogHost() {
  const { t } = useTranslation();
  const [items, setItems] = useState<Req[]>([]);
  useEffect(() => { push = r => setItems(i => [...i, r]); setItems(queue.splice(0)); return () => { push = null; }; }, []);
  const cur = items[0]; if (!cur) return null;
  const close = (ok: boolean) => { cur.resolve(ok); setItems(i => i.slice(1)); };
  return <div className="lp-modal" onKeyDown={e => { if (e.key === 'Escape') close(false); }}>
    <div className="lp-modal-box" role="dialog" aria-modal>
      <p style={{ whiteSpace: 'pre-line' }}>{cur.text}</p>
      <div className="lp-row lp-end">
        {cur.kind === 'confirm' && <button onClick={() => close(false)}>{cur.labels?.cancel ?? t('dialog.cancel')}</button>}
        <button className="primary" autoFocus onClick={() => close(true)}>{cur.labels?.ok ?? t('dialog.ok')}</button>
      </div>
    </div>
  </div>;
}
