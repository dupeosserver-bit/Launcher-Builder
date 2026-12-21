import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { b, type StepProps } from '../api';
import { GameOptionsEditor, Help, PerfPanel, VariablesEditor, type OptionsPatch } from '@lp/ui';
import { sodiumConfig, readSodiumOpts, type OptimizationMod, type SodiumOpts } from '../../shared/optimization';
import { TIERS, applyTierToDraft } from '../../shared/tier';
import { isHeavyPackName } from '@lp/core/src/options/presets';
import { RECOMMENDED_JAVA_ARGS } from '@lp/core/src/launch/variables';

export function Game({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const o = draft.options; const keys = draft.options.keybinds;
  const [opt, setOpt] = useState<OptimizationMod | null>(null);
  const [modKeys, setModKeys] = useState<any[]>([]);
  useEffect(() => { b.modInfo(id).then((r: any) => setOpt(r.optimization)); b.modKeys(id).then(setModKeys); }, [id]);
  // Teclas (key_*) van a options.keybinds; el resto, al nivel de options. undefined = no tocar esa opción del juego.
  const { keybinds: _k, ...flat } = o;
  const patchOptions = (p: OptionsPatch) => {
    const n = { ...draft.options, keybinds: { ...keys } };
    for (const [k, v] of Object.entries(p)) { const tg: Record<string, any> = k.startsWith('key_') ? n.keybinds : n; if (v === undefined) delete tg[k]; else tg[k] = v; }
    set({ ...draft, options: n });
  };
  const so = readSodiumOpts(opt ? draft.modConfigs[`${opt}-options.json`] : undefined);
  const setSo = (p: Partial<SodiumOpts>) => { const c = sodiumConfig(opt!, { ...so, ...p }); set({ ...draft, modConfigs: { ...draft.modConfigs, [c.file]: c.content } }); };
  return <div>
    <h3>{t('game.tierTitle')}</h3>
    <p className="muted">{t(opt ? 'game.tierHintPanel' : 'game.tierHint', { mod: opt })}</p>
    <div className="row">{TIERS.map(x => <button key={x.id} className={draft.performance.defaultTier === x.id ? 'primary' : ''}
      onClick={() => set(applyTierToDraft(draft, x.id, opt))}>{t(`tiers.${x.id}`)}</button>)}</div>
    <LowEndOptions draft={draft} set={set} />

    <h3>{t('game.optionsTitle')}</h3>
    <p className="muted">{draft.minecraft ? t('game.sameControls', { mc: draft.minecraft }) : t('game.pickVersion')} {t('game.unsetHint')}</p>
    <GameOptionsEditor mc={draft.minecraft || '1.21'} values={{ ...flat, ...keys }} onChange={patchOptions} modKeys={modKeys}
      perf={opt ? <PerfPanel mod={opt} opts={so} onChange={setSo} /> : undefined} />
    {!modKeys.length && draft.mods.length > 0 && <p className="muted">{t('game.modKeysHint')}</p>}
    <label className="check"><input type="checkbox" checked={draft.optionsPolicy === 'everyUpdate'}
      onChange={e => set({ ...draft, optionsPolicy: e.target.checked ? 'everyUpdate' : 'firstInstall' })} /> {t('game.everyUpdate')}</label>
    <Help text={t('help.everyUpdate')} />
    {/* Argumentos de Java y variables de entorno al lanzar el juego. */}
    <VariablesEditor javaArgs={draft.javaArgs} env={draft.env} hint={t('game.varsHint')} onChange={(javaArgs, env) => set({ ...draft, javaArgs, env })} />
    {/* 0.2.28: reemplaza los argumentos (p. ej. los del .mrpack) por el set G1 de cliente; nunca se cambian solos. */}
    <div className="row"><button onClick={() => set({ ...draft, javaArgs: [...RECOMMENDED_JAVA_ARGS] })}
      disabled={draft.javaArgs.join('\n') === RECOMMENDED_JAVA_ARGS.join('\n')}>{t('game.recommendedArgs')}</button>
      <Help text={t('game.recommendedArgsHelp')} /></div>
  </div>;
}

/** PCs con gráficos básicos: la detección del launcher (se puede apagar) y qué resource packs son pesados. */
export function LowEndOptions({ draft, set }: Pick<StepProps, 'draft' | 'set'>) {
  const { t } = useTranslation();
  const on = draft.performance.autoLowEnd !== false;
  const heavy = (f: (typeof draft.resourcePacks)[number]) => f.heavy ?? isHeavyPackName(f.file);
  const toggle = (i: number) => set({ ...draft, resourcePacks: draft.resourcePacks.map((f, j) => j === i ? { ...f, heavy: !heavy(f) } : f) });
  return <div>
    <label className="check"><input type="checkbox" checked={on}
      onChange={() => set({ ...draft, performance: { ...draft.performance, autoLowEnd: !on } })} /> {t('lowEnd.autoLowEnd')}</label>
    <Help text={t('lowEnd.autoLowEndHelp')} />
    {on && <details>
      <summary>{t('lowEnd.heavyTitle')} ({draft.resourcePacks.filter(heavy).length}/{draft.resourcePacks.length})</summary>
      <p className="muted">{draft.resourcePacks.length ? t('lowEnd.heavyHint') : t('lowEnd.heavyNone')}</p>
      {draft.resourcePacks.map((f, i) => <label key={f.file} className="check"><input type="checkbox" checked={heavy(f)} onChange={() => toggle(i)} />
        {' '}{f.file.split('/').pop()}</label>)}
    </details>}
  </div>;
}
