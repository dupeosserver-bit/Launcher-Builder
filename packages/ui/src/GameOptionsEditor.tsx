import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { optionsFor, readOption, writeOption, DEFAULT_KEYBINDS, keyShown, type OptionDef, type Raw, type Shown, type SliderDef } from '@lp/core/src/options/gameOptions';
import { keyNameFromCode, keyNameFromMouse } from '@lp/core/src/options/keyNames';
import { guessModKey } from '@lp/core/src/mods/modKeyNames';
import { KeyboardMap, type Binding, type KeyGroup } from './KeyboardMap';

export type OptionsPatch = Record<string, Raw | undefined>;
type Props = {
  mc: string; values: Record<string, Raw>; onChange: (patch: OptionsPatch) => void;
  /** 'game' = vídeo/sonido/controles; 'keys' = solo teclas; por defecto ambas. */
  only?: 'game' | 'keys';
  /** Teclas que añaden los mods (leídas de sus .jar): se pueden cambiar o quitar. */
  modKeys?: { key: string; label: string; mod: string }[];
  /** Panel del mod de rendimiento (Sodium y similares), si lo hay. */
  perf?: React.ReactNode;
};
/** En options.txt, una tecla "sin asignar" (Minecraft la muestra vacía). */
export const UNBOUND = 'key.keyboard.unknown';

/** Captura la siguiente tecla o botón del ratón (Esc = valor por defecto del juego). */
export function KeyCapture({ value, def, onChange }: { value?: string; def?: string; onChange: (v: string | undefined) => void }) {
  const { t } = useTranslation(); const show = useShown(); const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const k = (e: KeyboardEvent) => { e.preventDefault(); onChange(e.code === 'Escape' ? undefined : keyNameFromCode(e.code)); setOn(false); };
    const m = (e: MouseEvent) => { e.preventDefault(); onChange(keyNameFromMouse(e.button)); setOn(false); };
    // El clic que abrió la captura ya pasó: el siguiente botón del ratón asigna.
    const tm = setTimeout(() => { addEventListener('keydown', k); addEventListener('mousedown', m); });
    return () => { clearTimeout(tm); removeEventListener('keydown', k); removeEventListener('mousedown', m); };
  }, [on]);
  return <button className={`lp-key ${value ? '' : 'dim'}`} onClick={() => setOn(true)} onContextMenu={e => e.preventDefault()}>
    {on ? t('mc.pressKey') : value === UNBOUND ? t('mc.unbound') : value ?? def ? show(keyShown(value ?? def ?? '')) : t('mc.default')}</button>;
}

function useShown() {
  const { t } = useTranslation();
  return (s: Shown): string => typeof s === 'string' ? s : String(t(s.k, s.v as any));
}

// El valor se ve al arrastrar y se guarda al soltar: no escribe options.txt/pack.json en cada píxel.
function Slider({ def, value, onCommit }: { def: SliderDef; value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value); const show = useShown();
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v !== value) onCommit(v); };
  return <>
    <input type="range" min={def.min} max={def.max} step={def.step} value={v} onChange={e => setV(Number(e.target.value))}
      onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
    <output>{show(def.show(v))}</output>
  </>;
}

function Row({ def, mc, values, onChange }: { def: OptionDef; mc: string; values: Record<string, Raw>; onChange: Props['onChange'] }) {
  const { t } = useTranslation();
  const cur = readOption(def, values, mc); const isSet = cur !== undefined; const v = cur ?? def.def;
  const set = (ui: number | string | boolean) => { const [key, raw] = writeOption(def, ui, mc); onChange({ [key]: raw }); };
  return <div className={`lp-opt ${isSet ? '' : 'unset'}`}>
    <span className="lp-opt-label">{t(`mc.opt.${def.id}`)}</span>
    <div className="lp-opt-ctl">
      {def.kind === 'slider' && <Slider def={def} value={Number(v)} onCommit={set} />}
      {def.kind === 'choice' && <div className="lp-seg">{def.choices(mc).map(c =>
        <button key={c.value} className={String(v) === c.value ? 'on' : ''} onClick={() => set(c.value)}>{t(c.label)}</button>)}</div>}
      {def.kind === 'toggle' && <div className="lp-seg">{[true, false].map(b =>
        <button key={String(b)} className={v === b ? 'on' : ''} onClick={() => set(b)}>{t(b ? 'mc.on' : 'mc.off')}</button>)}</div>}
    </div>
    <button className="lp-reset" title={t('mc.resetTip')} disabled={!isSet} onClick={() => onChange({ [def.key(mc)]: undefined })}>↺</button>
  </div>;
}

/** Grupo (color del teclado) de cada tecla básica de Minecraft. */
const KEY_GROUP: Record<string, KeyGroup> = { forward: 'mov', back: 'mov', left: 'mov', right: 'mov', jump: 'mov', sneak: 'mov', sprint: 'mov',
  inventory: 'int', chat: 'int', command: 'int', playerlist: 'int' };
/** Lleva a la fila de esa acción y abre su captura (desde «Cambiar …» del teclado). */
const editRow = (b: Binding) => { const el = document.getElementById(`lp-key-${b.id}`); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.querySelector('button')?.click(); };

export function GameOptionsEditor({ mc, values, onChange, only, modKeys = [], perf }: Props) {
  const { t } = useTranslation();
  const defs = optionsFor(mc);
  const known = new Set(DEFAULT_KEYBINDS.map(k => k.key));
  const fromMods = new Set(modKeys.map(k => k.key));
  // Teclas de options.txt que ningún .jar explicó (sin traducción): nombre legible y mod probable, igual se editan y se pintan.
  const guessed = Object.keys(values).filter(k => k.startsWith('key_') && !known.has(k) && !fromMods.has(k)).sort().map(guessModKey);
  const allMod = [...modKeys, ...guessed];
  const mods = [...new Set(allMod.map(k => k.mod))];
  const bindings: Binding[] = [
    ...DEFAULT_KEYBINDS.map(k => ({ id: k.id, label: String(t(`mc.key.${k.id}`)), key: String(values[k.key] ?? k.def), group: KEY_GROUP[k.id] ?? 'acc' as KeyGroup })),
    ...allMod.filter(k => values[k.key] && values[k.key] !== UNBOUND).map(k => ({ id: k.key, label: `${k.label} (${k.mod})`, key: String(values[k.key]), group: 'mod' as KeyGroup })),
  ];
  return <div className="lp-options">
    {only !== 'keys' && (['video', 'sound', 'controls'] as const).map(g => <section key={g}>
      <h4>{t(`mc.group.${g}`)}</h4>
      {defs.filter(d => d.group === g).map(d => <Row key={d.id} def={d} mc={mc} values={values} onChange={onChange} />)}
    </section>)}
    {only !== 'keys' && perf}
    {only !== 'game' && <section>
      <h4>{t('mc.group.keys')}</h4>
      <p className="lp-hint">{t('mc.keysHint')}</p>
      <KeyboardMap bindings={bindings} onEdit={editRow} />
      <div className="lp-keys">
        {DEFAULT_KEYBINDS.map(k => <div key={k.key} id={`lp-key-${k.id}`} className="lp-opt"><span className="lp-opt-label">{t(`mc.key.${k.id}`)}</span>
          <KeyCapture value={values[k.key] as string | undefined} def={k.def} onChange={v => onChange({ [k.key]: v })} /></div>)}
      </div>
    </section>}
    {only !== 'game' && mods.length > 0 && <section>
      <h4>{t('mc.group.modKeys')}</h4>
      <p className="lp-hint">{t('mc.modKeysHint')}</p>
      {mods.map(m => <div key={m} className="lp-keys">
        <b className="lp-mod">{m}</b>
        {allMod.filter(k => k.mod === m).map(k => <div key={k.key} id={`lp-key-${k.key}`} className="lp-opt lp-opt-mod">
          <span className="lp-opt-label" title={`${k.label} — ${k.key.replace(/^key_/, '')}`}>{k.label}</span>
          <KeyCapture value={values[k.key] === UNBOUND ? undefined : values[k.key] as string | undefined} def={values[k.key] === UNBOUND ? t('mc.unbound') : undefined}
            onChange={v => onChange({ [k.key]: v })} />
          <button className="lp-reset" title={t('mc.unbindTip')} disabled={values[k.key] === UNBOUND} onClick={() => onChange({ [k.key]: UNBOUND })}>✕</button>
        </div>)}
      </div>)}
    </section>}
  </div>;
}
