// Al crear un proyecto: elegir la plantilla de partida (estilo, diseño del menú y pantalla de entrada).
// Todo se puede cambiar después en el paso «Estilo».
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { seriesAttrs } from '@lp/ui';
import { FONT_FAMILY, StyleSchema, TEMPLATES, TEMPLATE_DATA, type TemplateId } from '@lp/core/src/pack/style';

/** Muestra en miniatura de una plantilla: sus colores, su letra y dónde quedan el logo, JUGAR y las novedades. */
export function TemplateSwatch({ tpl, accent: mine }: { tpl: TemplateId; accent: string }) {
  const accent = TEMPLATE_DATA[tpl].accent ?? mine;
  const d = StyleSchema.parse(TEMPLATE_DATA[tpl].style); const a = seriesAttrs(d, accent);
  const at = (k: string) => TEMPLATE_DATA[tpl].layout.items.find(i => i.kind === k) ?? { x: 50, y: 50 };
  const logo = at('logo'), play = at('play'); const panel = TEMPLATE_DATA[tpl].layout.items.find(i => i.kind === 'panel');
  return <span className={`st-swatch ${a.className}`} style={{ ...a.style, background: d.bg }} aria-hidden>
    {d.bgBlur > 0 && <span className="st-sw-blur" />}
    {panel && <span className="st-sw-panel" style={{ left: `${panel.x - (panel.w ?? 30) / 2}%`, width: `${panel.w ?? 30}%` }} />}
    {d.news === 'large' && <span className="st-sw-news" />}
    <b style={{ left: `${logo.x}%`, top: `${logo.y}%`, fontFamily: FONT_FAMILY[d.titleFont], textTransform: d.upper ? 'uppercase' : 'none' }}>Aa</b>
    <em style={{ left: `${play.x}%`, top: `${play.y}%`, background: accent, borderRadius: a.style['--s-radius' as keyof typeof a.style] as string }} />
  </span>;
}

export function TemplatePicker({ onPick, onCancel }: { onPick: (t: TemplateId) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return <div className="tp-backdrop" onClick={onCancel}>
    <section className="tp-modal" role="dialog" aria-modal="true" aria-labelledby="tp-title" onClick={e => e.stopPropagation()}>
      <h2 id="tp-title">{t('style.pickTitle')}</h2><p className="muted">{t('style.pickHint')}</p>
      <div className="st-templates">
        {TEMPLATES.map((tpl, i) => <button key={tpl} ref={i === 0 ? first : undefined} className="st-tpl" onClick={() => onPick(tpl)}>
          <TemplateSwatch tpl={tpl} accent="#e11d48" />
          <strong>{t(`style.tpl.${tpl}`)}</strong><small>{t(`style.tplHint.${tpl}`)}</small></button>)}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button onClick={onCancel}>{t('common.cancel')}</button></div>
    </section>
  </div>;
}
