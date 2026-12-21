// Enlaces de YouTube del Builder: el video de fondo (con sonido y volumen) y la música por enlace (aviso de derechos).
// Solo se guarda el id del video; el launcher arma el reproductor de youtube-nocookie.com.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseYoutubeUrl, youtubeThumb } from '@lp/core/src/pack/youtube';
import type { Draft } from '../../shared/draft';

/** Casilla para pegar un enlace: valida que sea de YouTube y devuelve el video. */
function LinkInput({ onPick, button }: { onPick: (v: { id: string; vertical: boolean }) => void; button: string }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(''); const [bad, setBad] = useState(false);
  const use = () => { const v = parseYoutubeUrl(url); setBad(!v); if (v) { onPick(v); setUrl(''); } };
  return <>
    <div className="row">
      <input value={url} maxLength={300} placeholder={t('layout.yt.ph')} spellCheck={false} aria-invalid={bad}
        onChange={e => { setUrl(e.target.value); setBad(false); }} onKeyDown={e => { if (e.key === 'Enter') use(); }} />
      <button disabled={!url.trim()} onClick={use}>{button}</button>
    </div>
    {bad && <p className="errors">{t('layout.yt.bad')}</p>}
  </>;
}

/** Video de YouTube como fondo. Sin internet, el launcher usa el fondo normal (imagen o video) como respaldo. */
export function YoutubeBgField({ draft, set, hasFallback }: { draft: Draft; set: (d: Draft) => void; hasFallback: boolean }) {
  const { t } = useTranslation();
  const ui = draft.launcherUi; const yt = ui.bgYoutube;
  const put = (v: Draft['launcherUi']['bgYoutube']) => set({ ...draft, launcherUi: { ...ui, bgYoutube: v } });
  return <section className="yt-field">
    <b>{t('layout.yt.title')}</b>
    {yt ? <div className="yt-current">
      <img src={youtubeThumb(yt.id)} alt="" />
      <div className="yt-opts">
        <label className="check"><input type="checkbox" checked={!!yt.sound} onChange={() => put({ ...yt, sound: !yt.sound || undefined })} /> {t('layout.yt.sound')}</label>
        {yt.sound && <label className="st-range">{t('layout.yt.volume')}<span>
          <input type="range" min={0} max={100} value={yt.volume ?? 50} onChange={e => put({ ...yt, volume: Number(e.target.value) })} /><output>{yt.volume ?? 50} %</output></span></label>}
        <button onClick={() => put(undefined)}>{t('layout.yt.remove')}</button>
      </div>
    </div> : <LinkInput button={t('layout.yt.use')} onPick={v => put({ id: v.id, ...(v.vertical ? { vertical: true } : {}) })} />}
    <small className="muted">{t('layout.yt.hint')}</small>
    {yt && !hasFallback && <small className="muted">{t('layout.yt.noFallback')}</small>}
  </section>;
}

/** Música por enlace de YouTube (además de los archivos). Máximo 10 entre enlaces. */
export function YoutubeMusicField({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const ui = draft.launcherUi; const m = ui.music; const list = m.youtube ?? [];
  const put = (l: string[]) => set({ ...draft, launcherUi: { ...ui, music: { ...m, youtube: l.length ? l : undefined } } });
  return <section className="yt-field">
    <b>{t('layout.music.yt')}</b>
    <p className="warn-box">{t('layout.music.rights')}</p>
    {list.length > 0 && <ul className="music-list">{list.map(id => <li key={id}>
      <img className="yt-mini" src={youtubeThumb(id)} alt="" /><span className="grow">youtu.be/{id}</span>
      <button onClick={() => put(list.filter(x => x !== id))}>{t('common.remove')}</button></li>)}</ul>}
    {list.length < 10 && <LinkInput button={t('layout.music.add')} onPick={v => { if (!list.includes(v.id)) put([...list, v.id]); }} />}
  </section>;
}
