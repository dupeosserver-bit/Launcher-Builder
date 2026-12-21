// Paso «Estilo»: plantillas de partida y estilo global del launcher del jugador (colores, tipografía, esquinas,
// fondo, transparencia, brillo, mayúsculas, animaciones), con vista previa en vivo y temas propios (.lbtheme).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Help, alertDialog, confirmDialog } from '@lp/ui';
import { FONTS, FONT_FAMILY, StyleSchema, TEMPLATES, applyTemplate, type SeriesStyle, type TemplateId, type ThemeFile } from '@lp/core/src/pack/style';
import { b, type StepProps } from '../api';
import { PlayerPreview } from '../components/PlayerPreview';
import { TemplateSwatch } from '../components/TemplatePicker';

export function Style({ id, draft, set }: StepProps) {
  const { t, i18n } = useTranslation();
  const ui = draft.launcherUi; const s: SeriesStyle = StyleSchema.catch(StyleSchema.parse({})).parse(ui.style ?? {});
  const put = (p: Partial<SeriesStyle>) => set({ ...draft, launcherUi: { ...ui, style: { ...s, ...p } } });
  const [img, setImg] = useState<{ logo?: string; background?: string }>({});
  useEffect(() => { b.branding(id).then(setImg); }, [id]);
  const [themes, setThemes] = useState<{ file: string; theme: ThemeFile }[]>([]);
  const loadThemes = () => b.themes().then((r: any) => setThemes(Array.isArray(r) ? r : []));
  useEffect(() => { loadThemes(); }, []);
  const [name, setName] = useState('');
  const err = (e: string) => alertDialog(i18n.exists(e) ? t(e) : e);

  const useTemplate = async (tpl: TemplateId) => {
    if (!(await confirmDialog(t('style.templateConfirm')))) return;
    set({ ...draft, launcherUi: applyTemplate(ui, tpl) as typeof ui });
  };
  const themeOf = (n: string): ThemeFile => ({ format: 'lbtheme', version: 1, name: n.trim().slice(0, 40), accentColor: ui.accentColor, style: s });
  const applyTheme = (th: ThemeFile) => set({ ...draft, launcherUi: { ...ui, style: th.style, accentColor: th.accentColor ?? ui.accentColor } });
  const save = async () => { const r = await b.saveTheme(themeOf(name)); if (r?.error) return err(r.error); setName(''); loadThemes(); };
  const exp = async () => { const r = await b.exportTheme(themeOf(name || draft.name)); if (r?.error) err(r.error); };
  const imp = async () => { const r = await b.importTheme(); if (!r) return; if (r.error) return err(r.error); applyTheme(r.theme); loadThemes(); };
  const del = async (file: string) => { if (await confirmDialog(t('style.deleteConfirm'))) { await b.deleteTheme(file); loadThemes(); } };

  const font = (k: 'font' | 'titleFont') => <select value={s[k]} onChange={e => put({ [k]: e.target.value } as Partial<SeriesStyle>)}>
    {FONTS.map(f => <option key={f} value={f} style={{ fontFamily: FONT_FAMILY[f] }}>{FONT_FAMILY[f]}</option>)}</select>;
  const color = (k: 'bg' | 'surface' | 'text') => <label className="st-color"><input type="color" value={s[k]} onChange={e => put({ [k]: e.target.value } as Partial<SeriesStyle>)} />{t(`style.${k}`)}</label>;
  const range = (k: 'bgBlur' | 'bgDim' | 'cardOpacity', min: number, max: number, unit: string) =>
    <label className="st-range">{t(`style.${k}`)}<span><input type="range" min={min} max={max} value={s[k]} onChange={e => put({ [k]: Number(e.target.value) } as Partial<SeriesStyle>)} />
      <output>{s[k]} {unit}</output></span></label>;
  const check = (k: 'glow' | 'neon' | 'glass' | 'vignette' | 'upper' | 'animations') => <label className="check"><input type="checkbox" checked={s[k]} onChange={() => put({ [k]: !s[k] } as Partial<SeriesStyle>)} /> {t(`style.${k}`)}</label>;

  return <div className="brand-cols"><div className="brand-form st-form">
    <h3>{t('style.templates')}</h3><p className="muted">{t('style.templatesHint')}</p>
    <div className="st-templates">
      {TEMPLATES.map(tpl => <button key={tpl} className="st-tpl" onClick={() => useTemplate(tpl)}>
        <TemplateSwatch tpl={tpl} accent={ui.accentColor} />
        <strong>{t(`style.tpl.${tpl}`)}</strong><small>{t(`style.tplHint.${tpl}`)}</small></button>)}
    </div>

    <h3>{t('style.colors')}</h3>
    <div className="row wrap">{color('bg')}{color('surface')}{color('text')}
      <label className="st-color"><input type="color" value={ui.accentColor} onChange={e => set({ ...draft, launcherUi: { ...ui, accentColor: e.target.value } })} />{t('style.accent')}</label></div>
    <h3>{t('style.type')}</h3>
    <div className="st-grid"><label>{t('style.font')}{font('font')}</label><label>{t('style.titleFont')}{font('titleFont')}</label></div>
    {check('upper')}
    <h3>{t('style.shape')}</h3>
    <div className="field"><span>{t('style.radius')}</span><div className="st-seg">
      {(['square', 'soft', 'round'] as const).map(r => <button key={r} className={s.radius === r ? 'on' : ''} aria-pressed={s.radius === r} onClick={() => put({ radius: r })}>{t(`style.r.${r}`)}</button>)}</div></div>
    {range('cardOpacity', 30, 100, '%')}
    {check('glow')}{check('neon')}{check('glass')}
    <h3>{t('style.background')}</h3>
    {range('bgBlur', 0, 24, 'px')}{range('bgDim', 0, 85, '%')}
    {check('vignette')}
    <h3>{t('style.more')}</h3>
    <label>{t('style.news')}<select value={s.news} onChange={e => put({ news: e.target.value as 'side' | 'large' })}>
      <option value="side">{t('style.newsSide')}</option><option value="large">{t('style.newsLarge')}</option></select></label>
    {check('animations')}

    <h3>{t('style.themes')}</h3><p className="muted">{t('style.themesHint')}</p><Help text={t('style.themesHelp')} />
    <div className="row wrap"><input value={name} maxLength={40} placeholder={t('style.themeName')} onChange={e => setName(e.target.value)} />
      <button className="primary" disabled={!name.trim()} onClick={save}>{t('style.saveTheme')}</button>
      <button onClick={exp}>{t('style.exportTheme')}</button><button onClick={imp}>{t('style.importTheme')}</button></div>
    {themes.length > 0 && <ul className="st-themes">{themes.map(({ file, theme }) => <li key={file}>
      <span className="st-dot" style={{ background: theme.style.bg, boxShadow: `inset 0 0 0 6px ${theme.style.surface}, 0 0 0 2px ${theme.accentColor ?? ui.accentColor}` }} />
      <b>{theme.name}</b><button onClick={() => applyTheme(theme)}>{t('style.apply')}</button>
      <button onClick={() => del(file)}>{t('common.remove')}</button></li>)}</ul>}
  </div>
  <PlayerPreview id={id} draft={draft} img={img} />
  </div>;
}
