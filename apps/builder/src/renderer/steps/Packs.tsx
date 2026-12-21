import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import type { StepProps } from '../api';
import { Files } from './Files';

export function Packs(p: StepProps) {
  const { t } = useTranslation(); const [tab, setTab] = useState<'resourcepacks' | 'shaderpacks'>('resourcepacks');
  return <div>
    <div className="lp-seg tabs">{(['resourcepacks', 'shaderpacks'] as const).map(k =>
      <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(k === 'resourcepacks' ? 'packs.resourcepacks' : 'packs.shaders')}</button>)}</div>
    <Files key={tab} {...p} kind={tab} />
  </div>;
}
