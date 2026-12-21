import { useTranslation } from 'react-i18next';
import type { OptimizationMod, SodiumOpts } from '@lp/core/src/options/optimization';

const CHECKS = ['entityCulling', 'fogOcclusion', 'blockFaceCulling', 'animateOnlyVisible'] as const;
const Q = ['DEFAULT', 'FAST', 'FANCY'] as const;

/** Ajustes del mod de rendimiento (Sodium y sus ports Embeddium/Rubidium): mismo panel en Builder y launcher. */
export function PerfPanel({ mod, opts, onChange }: { mod: OptimizationMod; opts: SodiumOpts; onChange: (p: Partial<SodiumOpts>) => void }) {
  const { t } = useTranslation();
  return <section className="lp-perf">
    <h4>{t('perf.title', { mod })}</h4>
    {CHECKS.map(k => <label key={k} className="lp-check"><input type="checkbox" checked={opts[k]} onChange={e => onChange({ [k]: e.target.checked })} /> {t(`perf.${k}`)}</label>)}
    <div className="lp-opt"><span className="lp-opt-label">{t('perf.chunkThreads')}</span>
      <div className="lp-opt-ctl"><input type="range" min={0} max={16} value={opts.chunkThreads} onChange={e => onChange({ chunkThreads: Number(e.target.value) })} />
        <output>{opts.chunkThreads || t('mc.auto')}</output></div><span /></div>
    {(['leaves', 'weather'] as const).map(k => <div key={k} className="lp-opt"><span className="lp-opt-label">{t(`perf.${k}`)}</span>
      <div className="lp-seg">{Q.map(q => <button key={q} className={opts[k] === q ? 'on' : ''} onClick={() => onChange({ [k]: q })}>{t(`perf.q.${q}`)}</button>)}</div><span /></div>)}
  </section>;
}
