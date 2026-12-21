import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { b, type StepProps } from '../api';
import { Help } from '@lp/ui';
import { applyLoaderVersions } from '../../shared/draft';
import { filterVersions } from '../../shared/wizard';
import { loaderTooOld } from '@lp/core/src/versions/recommend';
import { loaderName } from '../screens/Home';
import { useSwitchGuard } from '../switchGuard';

// Al cambiar MC o loader se preselecciona la versión recomendada del loader.
export function Version({ id, draft, set }: StepProps) {
  const { t } = useTranslation(); const change = useSwitchGuard(id, draft, set);
  const [mcs, setMcs] = useState<string[] | null>(null); const [lv, setLv] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null); const l = draft.loader;
  // Buscar en las listas largas; «Solo estables» viene puesto.
  const [qMc, setQMc] = useState(''); const [qLv, setQLv] = useState(''); const [stable, setStable] = useState(true);
  // La respuesta puede llegar tarde: se aplica al borrador actual (ref) y se descarta si la MC o el loader cambiaron.
  const latest = useRef(draft); latest.current = draft;
  // Recomendada = la versión estable más nueva; si aún no hay ninguna elegida, queda puesta.
  useEffect(() => { b.releases().then((r: any) => {
    if (r.error) return setError(r.error);
    setMcs(r); const d = latest.current;
    if (!d.minecraft && r[0]) set({ ...d, minecraft: r[0], loader: d.loader.type === 'vanilla' ? d.loader : { type: d.loader.type, version: '' } });
  }); }, []);
  useEffect(() => {
    setLv(null); setError(null);
    if (l.type === 'vanilla' || !draft.minecraft) return;
    const type = l.type, mc = draft.minecraft; let stale = false;
    b.loaderVersions(type, mc).then((r: any) => {
      if (stale) return;
      if (r.error) { setLv([]); return setError(r.error); }
      setLv(r);
      const next = applyLoaderVersions(latest.current, type, mc, r);
      if (next) set(next);
    });
    return () => { stale = true; };
  }, [l.type, draft.minecraft]);
  return <div>
    {error && <p className="errors">{error}</p>}
    <div className="row wrap"><input type="search" value={qMc} onChange={e => setQMc(e.target.value)} placeholder={t('version.searchMc')} aria-label={t('version.searchMc')} /></div>
    <label>Minecraft<select value={draft.minecraft} onChange={e => void change({ ...draft, minecraft: e.target.value,
      loader: l.type === 'vanilla' ? l : { type: l.type, version: '' } })}>
      <option value="">{t('version.choose')}</option>{mcs && filterVersions(mcs.map((v, n) => ({ version: v, n })), qMc, false, draft.minecraft).map(({ version: v, n }) => <option key={v} value={v}>{v}{n === 0 ? ` (${t('version.recommended')})` : ''}</option>)}
    </select><Help text={t('help.minecraft')} /></label>
    {l.type !== 'vanilla' && draft.minecraft && <label>{t('version.loaderVersion', { loader: loaderName(l.type) })}
      {!lv ? <span>{t('version.loading')}</span> : !lv.length ? <span>{loaderTooOld(l.type, draft.minecraft) ? <>{t(`mc.tooOld.${l.type}`, { mc: draft.minecraft })}{' '}
        {/* NeoForge en 1.19.2: Forge sí existe para esa versión. */}
        <button type="button" className="primary" onClick={() => void change({ ...draft, loader: { type: 'forge', version: '' } })}>{t('flujo.switchToForge')}</button></>
        : t('version.none', { loader: loaderName(l.type), mc: draft.minecraft })}</span> :
        <span className="row wrap">
        <input type="search" value={qLv} onChange={e => setQLv(e.target.value)} placeholder={t('version.searchLoader')} aria-label={t('version.searchLoader')} />
        <label className="check"><input type="checkbox" checked={stable} onChange={e => setStable(e.target.checked)} /> {t('version.onlyStable')}</label>
        <select value={l.version} onChange={e => set({ ...draft, loader: { type: l.type, version: e.target.value } })}>
          {filterVersions(lv, qLv, stable, l.version).map(v => <option key={v.version} value={v.version}>{v.version}{v.recommended ? ` (${t('version.recommended')})` : ''}{v.stable === false ? ` (${t('version.beta')})` : ''}</option>)}
        </select></span>}
      <Help text={t('help.loaderVersion')} />
    </label>}
  </div>;
}
