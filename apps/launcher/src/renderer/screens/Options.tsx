import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GameOptionsEditor, PerfPanel, VariablesEditor, type OptionsPatch } from '@lp/ui';
declare const window: any;

// Cada cambio se escribe al momento en options.txt: al abrir el juego ya se ve.
export function Options({ only, onBack }: { only?: 'game' | 'keys'; onBack: () => void }) {
  const { t } = useTranslation();
  const [data, setData] = useState<{ mc: string; values: Record<string, any> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modKeys, setModKeys] = useState<any[]>([]); const [perf, setPerf] = useState<{ mod: any; opts: any } | null>(null);
  useEffect(() => { window.lp.getGameOptions().then(setData); window.lp.getModKeys().then(setModKeys); window.lp.getPerf().then(setPerf); window.lp.getVariables().then(setVars); }, []);
  const [vars, setVars] = useState<{ javaArgs: string[]; env: Record<string, string> } | null>(null);
  if (!data) return null;
  const change = async (p: OptionsPatch) => {
    const values = { ...data.values }; for (const [k, v] of Object.entries(p)) if (v === undefined) delete values[k]; else values[k] = v;
    setData({ ...data, values }); setError(null);
    try { await window.lp.setGameOptions(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? null]))); }
    catch (e) { setError((e as Error).message); }
  };
  return <div className="screen">
    <header><button onClick={onBack}>← {t('common.back')}</button><h2>{t(only === 'keys' ? 'options.keysTitle' : 'options.title')}</h2></header>
    <p className="muted">{t('options.hint', { mc: data.mc })}</p>
    {error && <div className="error">{error}</div>}
    <GameOptionsEditor mc={data.mc} values={data.values} onChange={change} only={only} modKeys={modKeys}
      perf={<>{vars && <VariablesEditor javaArgs={vars.javaArgs} env={vars.env} hint={t('options.varsHint')}
        onChange={(javaArgs, env) => { setVars({ javaArgs, env }); window.lp.setVariables(javaArgs, env); }} />}{perf ? <PerfPanel mod={perf.mod} opts={perf.opts} onChange={p => { const opts = { ...perf.opts, ...p }; setPerf({ ...perf, opts }); window.lp.setPerf(opts); }} /> : null}</>} />
  </div>;
}
