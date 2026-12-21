import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Help } from '@lp/ui';
import { b, type StepProps } from '../api';
import { recommendRamMb } from '../../shared/draft';

// El creador pone la RAM mínima y la recomendada. En el launcher el jugador empieza con la recomendada y puede subirla
// (hasta lo que tenga su PC, dejando 2 GB al sistema) o bajarla hasta la mínima. «Bloquear la RAM» (apagado por defecto)
// la deja fija. El tope de los sliders es la RAM total de este PC (redondeada a 512 MB).
export function Ram({ draft, set }: StepProps) {
  const { t } = useTranslation();
  const [total, setTotal] = useState(16384);
  useEffect(() => { b.systemRam().then((mb: number) => setTotal(Math.max(2048, Math.floor(mb / 512) * 512))); }, []);
  const rec = recommendRamMb(draft.mods.length); const m = draft.memory;
  const f = draft.launcherUi.features;
  // La recomendada nunca queda por debajo de la mínima (y al revés).
  const put = (k: 'minMb' | 'maxMb', v: number) => set({ ...draft, memory: k === 'minMb' ? { minMb: v, maxMb: Math.max(v, m.maxMb) } : { minMb: Math.min(v, m.minMb), maxMb: v } });
  const slider = (k: 'minMb' | 'maxMb', label: string) => <label>{label}: {(m[k] / 1024).toFixed(1)} GB
    <input type="range" min={1024} max={Math.max(total, m[k])} step={512} value={m[k]} onChange={e => put(k, Number(e.target.value))} />
    <Help text={t(`help.ram.${k}`)} /></label>;
  return <div>
    <p>{t('ram.recommended', { count: draft.mods.length })} <b>{rec / 1024} GB</b> <button onClick={() => set({ ...draft, memory: { minMb: Math.min(2048, rec), maxMb: Math.min(rec, total) } })}>{t('ram.useRec')}</button></p>
    <p className="muted">{t('ram.total', { gb: (total / 1024).toFixed(1) })}</p>
    {slider('minMb', t('ram.min'))}{slider('maxMb', t('ram.max'))}
    <label className="check"><input type="checkbox" checked={!!f.ramLocked}
      onChange={() => set({ ...draft, launcherUi: { ...draft.launcherUi, features: { ...f, ramLocked: !f.ramLocked } } })} /> {t('ram.lock')}</label>
    <Help text={t(f.ramLocked ? 'ram.lockOn' : 'ram.lockOff')} />
  </div>;
}
