import { useTranslation } from 'react-i18next';
import { alertDialog, Help } from '@lp/ui';
import { useEffect, useState } from 'react';
import { b, type StepProps } from '../api';
import { slugify } from '../../shared/draft';
import { PlayerPreview } from '../components/PlayerPreview';
import { BgFitEditor, measureMedia } from '../components/BgFitEditor';
import { YoutubeBgField, YoutubeMusicField } from '../components/YoutubeFields';
import { youtubeThumb } from '@lp/core/src/pack/youtube';

type Branding = 'logo' | 'background' | 'icon';
const IMAGES: Branding[] = ['logo', 'icon', 'background'];

// Datos y marca: nombre, identificador, versión, color, imágenes y música; a la derecha, la vista previa en vivo.
export function Brand({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const [img, setImg] = useState<Partial<Record<Branding, string>>>({});
  useEffect(() => { b.branding(id).then(setImg); }, [id]);
  const pick = async (w: Branding) => {
    const r = await b.pickImage(id, w); if (!r) return; if (r.error) return alertDialog(r.error);
    setImg({ ...img, [w]: r.url });
    if (w !== 'background') return set(r.draft);
    // Fondo nuevo: se guardan su ancho y alto (para «Automático») y el punto importante vuelve al centro.
    const size = r.url ? await measureMedia(r.url) : null;
    const lu = r.draft.launcherUi; const { bgFocus: _old, ...rest } = lu;
    set({ ...r.draft, launcherUi: { ...rest, bgFit: lu.bgFit ?? 'auto', ...(size ? { bgSize: size } : { bgSize: undefined }) } });
  };
  const clear = async (w: Branding) => { const d = await b.clearImage(id, w); if (d.error) return alertDialog(d.error); set(d); setImg({ ...img, [w]: undefined }); };
  const ui = draft.launcherUi;
  // Otro proyecto con el mismo identificador compartiría la carpeta del juego del jugador (se pisarían).
  const [dupes, setDupes] = useState<string[]>([]);
  useEffect(() => { b.packIdUsers(id, draft.id).then(setDupes); }, [id, draft.id]);
  return <div className="brand-cols">
    <div className="brand-form">
      <label>{t('brand.name')}<input value={draft.name} onChange={e => set({ ...draft, name: e.target.value,
        id: draft.id === slugify(draft.name) ? slugify(e.target.value) : draft.id })} /><Help text={t('help.name')} /></label>
      <label>{t('brand.id')}<input value={draft.id} onChange={e => set({ ...draft, id: e.target.value })} /><Help text={t('help.id')} /></label>
      {dupes.length > 0 && <p className="errors">{t('brand.idInUse', { names: dupes.join(', ') })}</p>}
      <div className="field"><span>{t('brand.packVersion')}</span>
        <VersionEditor value={draft.packVersion} onChange={v => set({ ...draft, packVersion: v })} /><Help text={t('help.packVersion')} /></div>
      <label>{t('brand.color')}<input type="color" value={/^#[0-9a-f]{6}$/i.test(ui.accentColor) ? ui.accentColor : '#e11d48'}
        onChange={e => set({ ...draft, launcherUi: { ...ui, accentColor: e.target.value } })} /><Help text={t('help.color')} /></label>
      {IMAGES.map(w => <div key={w} style={{ marginBottom: 12 }}>
        <b>{t(`brand.${w}`)}</b><Help text={t(`help.${w}`)} />
        {img[w] && (/\.(mp4|webm)$/i.test(img[w]!) ? <video className="preview" src={img[w]} autoPlay loop muted playsInline /> : <img className="preview" src={img[w]} />)}<br />
        <div className="row"><button onClick={() => pick(w)}>{img[w] ? t('brand.change') : t('brand.pick')}</button>
          {img[w] && <button onClick={() => clear(w)}>{t('common.remove')}</button>}</div>
        {/* Fondo en video: el creador decide si suena (si no, siempre va en silencio). */}
        {w === 'background' && img[w] && /\.(mp4|webm)$/i.test(img[w]!) && <label className="check">
          <input type="checkbox" checked={!!ui.bgSound}
            onChange={() => set({ ...draft, launcherUi: { ...ui, bgSound: !ui.bgSound } })} /> {t('brand.bgSound')}</label>}
        {w === 'background' && <YoutubeBgField draft={draft} set={set} hasFallback={!!img[w]} />}
        {w === 'background' && (img[w] || ui.bgYoutube) && <BgFitEditor url={img[w] ?? youtubeThumb(ui.bgYoutube!.id)} draft={draft} set={set} />}
      </div>)}
      <MusicSection id={id} draft={draft} set={set} />
    </div>
    <PlayerPreview id={id} draft={draft} img={img} />
  </div>;
}

/** Versión del pack por segmentos (1 a 6 números): 2, 0.1.0, 1.0.1.2… */
function VersionEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const parts = value.split('.');
  const put = (p: string[]) => onChange(p.join('.'));
  return <div className="row version-edit">
    {parts.map((n, i) => <span key={i} className="seg">{i > 0 && <b>.</b>}
      <input inputMode="numeric" value={n} aria-label={t('brand.segment', { n: i + 1 })}
        onChange={e => put(parts.map((x, j) => j === i ? e.target.value.replace(/\D/g, '') : x))} /></span>)}
    <button title={t('brand.addSegment')} disabled={parts.length >= 6} onClick={() => put([...parts, '0'])}>+</button>
    <button title={t('brand.removeSegment')} disabled={parts.length <= 1} onClick={() => put(parts.slice(0, -1))}>−</button>
  </div>;
}

type Music = NonNullable<StepProps['draft']['launcherUi']['music']>;
type MusicFlag = 'autoplay' | 'shuffle' | 'login' | 'main';

/** Música de fondo: solo archivos que sube el creador (mp3/ogg, máximo 10). Se detiene al pulsar JUGAR. */
function MusicSection({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const ui = draft.launcherUi;
  const m: Music = ui.music ?? { tracks: [], volume: 40, shuffle: false, autoplay: true, login: true, main: true };
  const put = (p: Partial<Music>) => set({ ...draft, launcherUi: { ...ui, music: { ...m, ...p } } });
  const add = async () => {
    const r = await b.pickMusic(id); if (!r) return; if (r.error) return alertDialog(r.error);
    set(r.draft);
    if (r.rejected?.length) alertDialog(t('brand.musicTooBig', { files: r.rejected.join(', ') }));
  };
  const remove = async (rel: string) => { const d = await b.removeMusic(id, rel); if (d?.error) return alertDialog(d.error); set(d); };
  // «branding/music/mi-cancion-1730000000000.mp3» → «mi cancion»
  const name = (rel: string) => rel.replace(/^.*\//, '').replace(/-\d{13,}\.(mp3|ogg)$/i, '').replace(/[-_]+/g, ' ');
  const check = (k: MusicFlag) => <label className="check">
    <input type="checkbox" checked={!!m[k]} onChange={() => put({ [k]: !m[k] })} /> {t(`brand.music_${k}`)}</label>;
  return <div className="music-sec">
    <b>{t('brand.music')}</b><Help text={t('brand.musicHint')} />
    {m.tracks.length > 0 && <ul className="music-list">{m.tracks.map(tr => <li key={tr}>
      <span aria-hidden>♪</span><span className="grow">{name(tr)}</span>
      <button onClick={() => remove(tr)}>{t('common.remove')}</button></li>)}</ul>}
    <div className="row"><button disabled={m.tracks.length >= 10} onClick={add}>{t('brand.addMusic')}</button></div>
    <YoutubeMusicField draft={draft} set={set} />
    {m.tracks.length + (m.youtube?.length ?? 0) > 0 && <>
      <label className="st-range">{t('brand.musicVolume')}<span>
        <input type="range" min={0} max={100} value={m.volume} onChange={e => put({ volume: Number(e.target.value) })} /><output>{m.volume} %</output></span></label>
      {check('autoplay')}{check('shuffle')}{check('login')}{check('main')}
    </>}
  </div>;
}
