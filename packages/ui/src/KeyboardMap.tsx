// Teclado dibujado (diseño Concept): cada tecla ocupada se pinta con el color de su grupo, las repetidas se marcan
// y al tocar una tecla se ve qué hace. Lo usan el Builder (paso Configuración del juego) y el launcher del jugador.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type KeyGroup = 'mov' | 'acc' | 'int' | 'mod';
export type Binding = { id: string; label: string; key: string; group: KeyGroup };
const COLORS: Record<KeyGroup | 'clash', string> = { mov: '#7b61ff', acc: '#e11d48', int: '#f59e0b', mod: '#14b8a6', clash: '#ef4444' };

/** Fila del teclado: [valor de Minecraft sin «key.keyboard.», texto, ancho]. */
type K = [string, string, number?];
const ROWS: K[][] = [
  [['escape', 'ESC'], ...Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, `F${i + 1}`] as K)],
  [['grave.accent', '`'], ...'1234567890'.split('').map(d => [d, d] as K), ['minus', '-'], ['equal', '='], ['backspace', '⌫', 2]],
  [['tab', 'TAB', 1.5], ...'qwertyuiop'.split('').map(c => [c, c.toUpperCase()] as K), ['left.bracket', '['], ['right.bracket', ']'], ['backslash', '\\', 1.5]],
  [['caps.lock', 'MAYÚS', 1.75], ...'asdfghjkl'.split('').map(c => [c, c.toUpperCase()] as K), ['semicolon', 'Ñ'], ['apostrophe', '´'], ['enter', 'ENTER', 2.25]],
  [['left.shift', 'SHIFT', 2.25], ...'zxcvbnm'.split('').map(c => [c, c.toUpperCase()] as K), ['comma', ','], ['period', '.'], ['slash', '/'], ['right.shift', 'SHIFT', 2.75]],
  [['left.control', 'CTRL', 1.5], ['left.win', 'WIN', 1.25], ['left.alt', 'ALT', 1.25], ['space', '', 6.25], ['right.alt', 'ALT', 1.25], ['right.win', 'WIN', 1.25], ['right.control', 'CTRL', 1.5]],
];

/** Teclas con más de una acción (las «repetidas»). */
export function keyClashes(b: Binding[]): Map<string, Binding[]> {
  const by = new Map<string, Binding[]>();
  for (const x of b) if (x.key && x.key !== 'key.keyboard.unknown') by.set(x.key, [...(by.get(x.key) ?? []), x]);
  return new Map([...by].filter(([, v]) => v.length > 1));
}

export function KeyboardMap({ bindings, onEdit }: { bindings: Binding[]; onEdit?: (b: Binding) => void }) {
  const { t } = useTranslation();
  const [sel, setSel] = useState<string | null>(null);
  const byKey = useMemo(() => { const m = new Map<string, Binding[]>(); for (const b of bindings) m.set(b.key, [...(m.get(b.key) ?? []), b]); return m; }, [bindings]);
  const clashes = useMemo(() => keyClashes(bindings), [bindings]);
  const style = (code: string) => {
    const used = byKey.get(code); if (!used) return undefined;
    if (clashes.has(code)) return { background: 'repeating-linear-gradient(135deg, #ef444433 0 6px, #ef444411 6px 12px)', borderColor: COLORS.clash, color: '#fff' };
    const c = COLORS[used[0].group]; return { background: `${c}22`, borderColor: c, color: '#fff' };
  };
  const mouse = (b: 'left' | 'right' | 'middle') => byKey.get(`key.mouse.${b}`)?.map(x => x.label).join(' · ');
  const selected = sel ? byKey.get(sel) ?? [] : [];
  return <div className="kbd">
    <div className="kbd-board" role="group" aria-label={t('kbd.label')}>
      {ROWS.map((row, i) => <div key={i} className="kbd-row">
        {row.map(([code, text, w = 1]) => { const full = `key.keyboard.${code}`; const used = byKey.get(full);
          return <button key={code} type="button" className={`kbd-k${sel === full ? ' sel' : ''}`} style={{ flexGrow: w, ...style(full) }}
            aria-label={`${text || t('kbd.space')}${used ? `: ${used.map(u => u.label).join(', ')}` : ''}`} onClick={() => setSel(sel === full ? null : full)}>
            <b>{text}</b>{used && <i>{used.map(u => u.label).join(' · ')}</i>}</button>; })}
      </div>)}
    </div>
    <div className="kbd-legend">{(['mov', 'acc', 'int', 'mod', 'clash'] as const).map(g => <span key={g}><i style={{ background: COLORS[g] }} />{t(`kbd.g.${g}`)}</span>)}</div>
    <div className="kbd-info">
      {[...clashes].length > 0 ? [...clashes].map(([k, list]) => <div key={k} className="kbd-clash">
        <b>{t('kbd.clashTitle', { key: list[0] && labelOf(k) })}</b>
        <p>{t('kbd.clashText', { actions: list.map(l => l.label).join(' / ') })}</p>
        {onEdit && <div className="row wrap">{list.map(l => <button key={l.id} onClick={() => onEdit(l)}>{t('kbd.change', { action: l.label })}</button>)}</div>}
      </div>) : sel ? <div className="kbd-sel"><b>{labelOf(sel)}</b><p>{selected.length ? selected.map(s => s.label).join(' · ') : t('kbd.free')}</p>
        {onEdit && selected.map(s => <button key={s.id} onClick={() => onEdit(s)}>{t('kbd.change', { action: s.label })}</button>)}</div>
        : <p className="muted">{t('kbd.hint')}</p>}
      <div className="kbd-mouse" aria-label={t('kbd.mouse')}>
        <div className="kbd-mouse-body"><span className={byKey.has('key.mouse.left') ? 'on' : ''} /><span className={byKey.has('key.mouse.right') ? 'on' : ''} /><i className={byKey.has('key.mouse.middle') ? 'on' : ''} /></div>
        <small>{[mouse('left'), mouse('right')].filter(Boolean).join(' · ')}{mouse('middle') ? ` · ${t('kbd.wheel')}: ${mouse('middle')}` : ''}</small>
      </div>
    </div>
  </div>;
}

const labelOf = (k: string) => k.replace(/^key\.(keyboard|mouse)\./, '').replace(/\./g, ' ').toUpperCase();
