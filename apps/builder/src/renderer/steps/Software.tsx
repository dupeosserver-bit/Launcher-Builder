import { useTranslation } from 'react-i18next';
import type { StepProps } from '../api';
import { Help } from '@lp/ui';
import { useSwitchGuard } from '../switchGuard';

const OPTIONS = [['vanilla', 'Vanilla'], ['forge', 'Forge'], ['neoforge', 'NeoForge'], ['fabric', 'Fabric']] as const;

export function Software({ id, draft, set }: StepProps) {
  const { t } = useTranslation(); const change = useSwitchGuard(id, draft, set);
  return <div>
    <p className="notice">{t('flujo.softwareHint')}</p>
    {OPTIONS.map(([t, label]) => <label key={t} className="check">
      <input type="radio" checked={draft.loader.type === t}
        onChange={() => void change({ ...draft, loader: t === 'vanilla' ? { type: 'vanilla' } : { type: t, version: '' } })} /> {label}
    </label>)}
    {OPTIONS.map(([k]) => draft.loader.type === k && <Help key={k} text={t(`help.loader.${k}`)} />)}
    {draft.loader.type === 'vanilla' && draft.mods.length > 0 && <p className="errors">{t('validate.vanillaMods', { count: draft.mods.length })}</p>}
  </div>;
}
