// 0.2.37 · Mexicanland Launcher (fork de Prism): instancias de su carpeta compartida → «Importar como proyecto».
// También lo usa App cuando llega un enlace launcherbuilder:// (botón «Abrir en Launcher Builder» del launcher).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { alertDialog, confirmDialog } from '@lp/ui';
import { b } from '../api';

export type MxlInstance = { dir: string; name: string; minecraft?: string; loader?: { type: string; version: string }; mods: number };

/** Texto de un error del proceso principal («mxl.outside»…) o el mensaje tal cual. */
export const mxlError = (t: TFunction, e: string) => (/^mxl\.[a-zA-Z]+$/.test(e) ? t(e) : e);
const line = (t: TFunction, it: MxlInstance) => [it.minecraft ? `Minecraft ${it.minecraft}` : '', it.loader ? `${it.loader.type} ${it.loader.version}` : 'Vanilla',
  t('mxl.mods', { count: it.mods })].filter(Boolean).join(' · ');

/** Pregunta y, si se acepta, importa la instancia como proyecto nuevo. Devuelve el id o null. */
export async function askImport(t: TFunction, it: MxlInstance, onProgress?: (p: unknown) => void): Promise<string | null> {
  if (!(await confirmDialog(t('mxl.confirm', { name: it.name, info: line(t, it) })))) return null;
  if (onProgress) b.onProgress(onProgress);
  const r = await b.mxlImport(it.dir, it.name);
  if (!r || r.error) { await alertDialog(mxlError(t, r?.error ?? 'mxl.notFound')); return null; }
  if (r.warnings?.length) await alertDialog(`${t('instances.warnings')}\n\n${r.warnings.slice(0, 25).join('\n')}`);
  return r.id;
}

export function MxlSection({ onImported }: { onImported: (id: string) => void }) {
  const { t } = useTranslation();
  const [st, setSt] = useState<{ found: boolean; version?: string } | null>(null);
  const [list, setList] = useState<MxlInstance[] | null>(null); const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { b.mxlStatus().then((r: any) => { if (!r?.found) return; setSt(r); b.mxlInstances().then((l: any) => setList(Array.isArray(l) ? l : [])); }); }, []);
  if (!st?.found) return null;
  const go = async (it: MxlInstance) => {
    if (busy) return; setBusy(it.dir);
    const id = await askImport(t, it).finally(() => setBusy(null));
    if (id) onImported(id);
  };
  return <section className="card mxl">
    <h2>{t('mxl.title')} <span className="chip published"><i />{t('mxl.detected', { version: st.version || '—' })}</span></h2>
    <p className="muted">{t('mxl.text')}</p>
    {list === null ? <p className="muted">{t('mxl.loading')}</p> : !list.length ? <p className="muted">{t('mxl.empty')}</p>
      : <ul className="mxl-list">{list.map(it => <li key={it.dir}>
          <div><b>{it.name}</b><small>{line(t, it)}</small></div>
          <button disabled={!!busy} onClick={() => go(it)}>{busy === it.dir ? t('mxl.importing') : t('mxl.import')}</button>
        </li>)}</ul>}
  </section>;
}
