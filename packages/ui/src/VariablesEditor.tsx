import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isEnvName } from '@lp/core/src/launch/variables';

type Props = { javaArgs: string[]; env: Record<string, string>; onChange: (javaArgs: string[], env: Record<string, string>) => void; hint?: string };

/** Argumentos de Java (uno por línea) y variables de entorno (NOMBRE = valor) para lanzar el juego. */
export function VariablesEditor({ javaArgs, env, onChange, hint }: Props) {
  const { t } = useTranslation();
  const [args, setArgs] = useState(javaArgs.join('\n'));
  const [rows, setRows] = useState<[string, string][]>(Object.entries(env));
  useEffect(() => setArgs(javaArgs.join('\n')), [javaArgs.join('\n')]);
  useEffect(() => setRows(Object.entries(env)), [JSON.stringify(env)]);
  // Se guarda al salir del campo: no en cada tecla.
  const save = (a = args, r = rows) => onChange(a.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    Object.fromEntries(r.filter(([k]) => isEnvName(k.trim())).map(([k, v]) => [k.trim(), v])));
  const setRow = (i: number, k: string, v: string) => setRows(r => r.map((x, j) => j === i ? [k, v] : x));
  return <section className="lp-vars">
    <h4>{t('vars.title')}</h4>
    {hint && <p className="lp-hint">{hint}</p>}
    <label>{t('vars.javaArgs')}
      <textarea rows={3} value={args} placeholder="-XX:+UseG1GC" onChange={e => setArgs(e.target.value)} onBlur={() => save()} spellCheck={false} /></label>
    <span className="lp-vars-label">{t('vars.env')}</span>
    {rows.map(([k, v], i) => <div key={i} className="lp-row lp-env">
      <input value={k} placeholder="NOMBRE" spellCheck={false} className={k && !isEnvName(k.trim()) ? 'bad' : ''}
        onChange={e => setRow(i, e.target.value, v)} onBlur={() => save()} />
      <input value={v} placeholder={t('vars.value')} spellCheck={false} onChange={e => setRow(i, k, e.target.value)} onBlur={() => save()} />
      <button className="lp-reset" title={t('vars.remove')} onClick={() => { const r = rows.filter((_, j) => j !== i); setRows(r); save(args, r); }}>✕</button>
    </div>)}
    <button onClick={() => setRows([...rows, ['', '']])}>+ {t('vars.add')}</button>
  </section>;
}
