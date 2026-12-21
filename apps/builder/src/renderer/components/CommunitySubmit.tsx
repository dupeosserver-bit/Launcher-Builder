// «Enviar mi launcher» a la Comunidad: descripción, etiquetas y hasta 5 fotos. Llega a revisión; sale cuando Yahir lo aprueba.
// Con `resubmit`: «Corregir y reenviar» un envío rechazado u oculto. Muestra lo que dijo el admin, trae la ficha de antes
// y la rehace desde el proyecto guardado (con lo que el creador ya corrigió).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { b } from '../api';

export type Resubmit = { id: string; localId?: string | null; card: any; reviews?: { id: string; status: string; note: string; created_at: string }[] };

export function CommunitySubmit({ initial, resubmit, onClose, onSent }: { initial?: string; resubmit?: Resubmit; onClose: () => void; onSent?: () => void }) {
  const { t, i18n } = useTranslation();
  const [projects, setProjects] = useState<{ id: string; name: string; packVersion: string }[]>([]);
  const [pid, setPid] = useState(resubmit?.localId ?? initial ?? '');
  const [desc, setDesc] = useState<string>(resubmit?.card?.description ?? ''); const [tags, setTags] = useState<string>((resubmit?.card?.tags ?? []).join(', '));
  const [photos, setPhotos] = useState<{ path: string; url: string }[]>([]);
  // Icono y portada de la ficha: elegidos aquí o, si no, los del proyecto (icono/logo y fondo).
  const [art, setArt] = useState<{ icon?: { path: string; url: string } | null; cover?: { path: string; url: string } | null }>({});
  const [own, setOwn] = useState<{ logo?: string; icon?: string; background?: string }>({});
  useEffect(() => { if (pid) b.branding(pid).then((r: any) => setOwn(r && !r.error ? r : {})).catch(() => setOwn({})); }, [pid]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [sent, setSent] = useState(false);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { b.list().then((l: any[]) => { setProjects(l); if (!pid && l[0]) setPid(l[0].id); }); first.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const tr = (e: string) => i18n.exists(e) ? t(e) : e;
  const addPhotos = async () => { const r = await b.communityPhotos(); if (!r) return; if (r.error) return setErr(tr(r.error));
    setPhotos(p => [...p, ...r].filter((x, i, a) => a.findIndex(y => y.path === x.path) === i).slice(0, 5)); };
  const pickArt = async (k: 'icon' | 'cover') => { const r = await b.communityPhotos(); if (!r) return; if (r.error) return setErr(tr(r.error));
    if (r[0]) setArt(a => ({ ...a, [k]: r[0] })); };
  const isImg = (u?: string) => !!u && !/\.(mp4|webm)(\?|$)/i.test(u);
  const projIcon = isImg(own.icon) ? own.icon : isImg(own.logo) ? own.logo : undefined;
  const projCover = isImg(own.background) ? own.background : undefined;
  const iconUrl = art.icon?.url ?? projIcon; const coverUrl = art.cover?.url ?? projCover;
  const send = async () => {
    setBusy(true); setErr('');
    const form = { description: desc, tags: tags.split(',').map(s => s.trim()).filter(Boolean), photos: photos.map(p => p.path),
      icon: art.icon?.path ?? null, cover: art.cover?.path ?? null };
    const r = resubmit ? await b.communityResubmit(resubmit.id, pid, form) : await b.communitySubmit(pid, form);
    setBusy(false); if (r?.error) return setErr(tr(r.error)); setSent(true); onSent?.();
  };
  const last = resubmit?.reviews?.[0];
  return <div className="tp-backdrop" onClick={onClose}>
    <section className="tp-modal cm-modal" role="dialog" aria-modal="true" aria-labelledby="cm-title" onClick={e => e.stopPropagation()}>
      {sent ? <>
        <h2 id="cm-title">{t(resubmit ? 'community.resent' : 'community.sent')}</h2><p className="muted">{t(resubmit ? 'community.resentText' : 'community.sentText')}</p>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="primary" onClick={onClose}>{t('community.close')}</button></div>
      </> : <>
        <h2 id="cm-title">{t(resubmit ? 'community.resendTitle' : 'community.sendTitle')}</h2>
        <p className="muted">{t(resubmit ? 'community.resendHint' : 'community.sendHint')}</p>
        {last?.note && <div className="cm-review-note"><b>{t('community.adminSaid')}</b><p>{last.note}</p>
          <small className="muted">{t(`community.status.${last.status}`)} · {new Date(last.created_at).toLocaleString(i18n.language)}</small></div>}
        <label>{t('community.project')}<select ref={first} value={pid} onChange={e => setPid(e.target.value)}>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name} · v{p.packVersion}</option>)}</select></label>
        <label>{t('community.description')}<textarea rows={5} maxLength={2000} value={desc} placeholder={t('community.descriptionPh')} onChange={e => setDesc(e.target.value)} /></label>
        <label>{t('community.tags')}<input value={tags} maxLength={200} placeholder={t('community.tagsPh')} onChange={e => setTags(e.target.value)} /></label>
        <div className="field"><span>{t('ui.cm.look')}</span>
          <small className="muted">{t('ui.cm.lookHint')}</small>
          <div className="cm-art">
            <div className="cm-art-card" aria-hidden>
              <div className="cm-pic" style={coverUrl ? { backgroundImage: `url("${coverUrl}")` } : { background: 'var(--surface-2)' }} />
              <span className="cm-icon">{iconUrl ? <img src={iconUrl} alt="" /> : (projects.find(p => p.id === pid)?.name ?? '?').slice(0, 2).toUpperCase()}</span>
            </div>
            <div className="cm-art-btns">
              {(['icon', 'cover'] as const).map(k => <div key={k} className="row wrap">
                <button onClick={() => pickArt(k)}>{t(`ui.cm.pick.${k}`)}</button>
                {art[k] ? <button className="link" onClick={() => setArt(a => ({ ...a, [k]: null }))}>{t('ui.cm.useProject')}</button>
                  : <small className="muted">{t((k === 'icon' ? projIcon : projCover) ? 'ui.cm.fromProject' : 'ui.cm.none')}</small>}
              </div>)}
              {resubmit && <small className="muted">{t('ui.cm.keepArt')}</small>}
            </div>
          </div></div>
        <div className="field"><span>{t('community.photos')}</span>
          {resubmit && <small className="muted">{t('community.keepPhotos', { count: resubmit.card?.photos?.length ?? 0 })}</small>}
          <div className="cm-photos">{photos.map(p => <figure key={p.path}><img src={p.url} alt="" />
            <button aria-label={t('community.removePhoto')} onClick={() => setPhotos(photos.filter(x => x.path !== p.path))}>×</button></figure>)}
            {photos.length < 5 && <button className="cm-add" onClick={addPhotos}>+ {t('community.addPhotos')}</button>}</div></div>
        {err && <p className="errors" role="alert">{err}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button onClick={onClose}>{t('common.cancel')}</button>
          <button className="primary" disabled={busy || !pid || !desc.trim()} onClick={send}>
            {busy ? t('community.sending') : t(resubmit ? 'community.resubmit' : 'community.submit')}</button></div>
      </>}
    </section>
  </div>;
}
