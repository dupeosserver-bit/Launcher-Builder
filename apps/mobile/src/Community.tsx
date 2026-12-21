// Comunidad en el celular (igual que en la PC): ver los launchers aprobados, mandar uno a revisión, ver mis envíos
// (con las notas del admin y «Corregir y reenviar») y, para administradores, «Revisar» (aprobar, rechazar u ocultar con
// una nota para el creador, ver las revisiones anteriores, borrar) y los reportes.
// Las reglas de la base (RLS) deciden: un creador no puede aprobarse solo ni ver lo que no es suyo.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadDraft, sb, type Project } from './cloud';
import { editable } from './Explore';
import { gameName, isMinecraftJava } from './games';
import { dateTime } from './i18n';
import { ownCardFiles } from './communityFiles';

type Review = { id: string; status: string; note: string; created_at: string };
type Item = { id: string; status: string; created_at: string; sent_at?: string; card: any; owner?: string; project?: string | null;
  photos: (string | null)[]; reviews?: Review[];
  /** Icono y portada de la ficha (los pone el creador desde el Builder de la PC). */
  icon?: string | null; cover?: string | null };
const STATUSES = ['en_revision', 'aprobado', 'rechazado', 'oculto'] as const;
const ok = <T,>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };
const sign = (paths: (string | null | undefined)[]) => Promise.all(paths.map(async p => p ? (await sb.storage.from('community').createSignedUrl(p, 3600)).data?.signedUrl ?? null : null));
/** «Minecraft 1.21.1» o el nombre del juego (nunca el id crudo como «minecraft-bedrock»). */
const gameLine = (c: any) => isMinecraftJava(c?.game) && c?.minecraft ? `Minecraft ${c.minecraft}` : gameName(c?.game);
const loaderName = (l?: string) => !l ? '' : l === 'neoforge' ? 'NeoForge' : l.charAt(0).toUpperCase() + l.slice(1);
/** Con `withReviews`: las reseñas del admin (tabla community_reviews). Las reglas RLS solo dan las del creador del envío o al admin. */
async function rows(q: any, withReviews = false): Promise<Item[]> {
  const list = ok(await q) as any[];
  const reviews: Record<string, Review[]> = {};
  if (withReviews && list.length) {
    const rv = ok(await sb.from('community_reviews').select('id,launcher,status,note,created_at').in('launcher', list.map(r => r.id))
      .order('created_at', { ascending: false }).limit(500)) as any[];
    for (const r of rv) (reviews[r.launcher] ??= []).push(r);
  }
  return Promise.all(list.map(async r => { const [icon, cover] = await sign([r.card?.icon, r.card?.cover]);
    return { ...r, photos: await sign(r.card?.photos ?? []), icon, cover, ...(withReviews ? { reviews: reviews[r.id] ?? [] } : {}) }; }));
}

/** Notas del admin, la más nueva arriba: estado, fecha y nota. */
function ReviewHistory({ reviews, title, pending }: { reviews?: Review[]; title: string; pending?: boolean }) {
  const { t } = useTranslation();
  if (!reviews?.length) return null;
  return <div className="cm-history"><b>{title}</b>{pending && <small className="muted">{t('m.cm.resentWait')}</small>}
    {reviews.map(r => <div key={r.id} className="cm-history-item"><small><b className={`cm-st ${r.status}`}>{t(`m.cm.st.${r.status}`, r.status)}</b> · {dateTime(r.created_at)}</small>
      <p className={r.note ? '' : 'muted'}>{r.note || t('m.cm.noNote')}</p></div>)}</div>;
}
const PHOTO = /^image\/(png|jpeg|webp)$/; const MAX_PHOTO = 3 * 1024 * 1024;

/** Ficha pública: solo datos para mostrar (nunca llaves ni datos de la cuenta). Igual que communityCard de la PC. */
function card(d: any, description: string, tags: string[]) {
  return { name: String(d.name).slice(0, 80), packVersion: d.packVersion, game: d.game ?? 'minecraft', minecraft: d.minecraft, loader: d.loader?.type,
    mods: d.mods?.length ?? 0, resourcePacks: d.resourcePacks?.length ?? 0, shaders: d.shaderPacks?.length ?? 0, ramMb: d.memory?.maxMb, accent: d.launcherUi?.accentColor,
    description: description.trim().slice(0, 2000), tags: [...new Set(tags.map(t => t.trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, 8), photos: [] as string[] };
}

/** Portada (o la primera foto) con el icono encima; sin imágenes, las iniciales en una franja baja. */
function Head({ it, big }: { it: Item; big?: boolean }) {
  const img = it.cover ?? it.photos.find(Boolean) ?? null;
  return <span className={`cm-head${big ? ' big' : ''}`}>
    {img ? <img src={img} alt="" /> : <span className="cm-noimg" style={{ background: it.card?.accent }}>{String(it.card?.name ?? '?').slice(0, 2)}</span>}
    {it.icon && <img className="cm-icon" src={it.icon} alt="" />}</span>;
}

export function Community({ projects }: { projects: Project[] }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'approved' | 'mine' | 'review'>('approved');
  const [role, setRole] = useState<string | null>(null); const [uid, setUid] = useState<string | null>(null);
  const [items, setItems] = useState<Item[] | null>(null); const [err, setErr] = useState(''); const [open, setOpen] = useState<Item | null>(null);
  const [sending, setSending] = useState(false); const [resend, setResend] = useState<Item | null>(null);
  useEffect(() => { sb.auth.getSession().then(async s => { const u = s.data.session?.user; setUid(u?.id ?? null);
    if (u) setRole((await sb.from('profiles').select('role').eq('id', u.id).maybeSingle()).data?.role ?? 'creator'); }); }, []);
  const load = () => { setItems(null); setErr('');
    const q = sb.from('community').select('id,status,created_at,card,owner,project').order('created_at', { ascending: false }).limit(60);
    (tab === 'approved' ? rows(q.eq('status', 'aprobado')) : tab === 'mine' ? rows(q.eq('owner', uid), true) : Promise.resolve([]))
      .then(setItems).catch(e => { setItems([]); setErr((e as Error).message); }); };
  useEffect(() => { if (tab !== 'review') load(); }, [tab, uid]);

  if (sending || resend) return <Submit projects={projects} resubmit={resend ?? undefined} onDone={() => { setSending(false); setResend(null); setTab('mine'); load(); }} />;
  if (open) return <Detail item={open} mine={open.owner === uid} onBack={() => setOpen(null)} />;
  return <section className="page"><h1>{t('m.cm.title')}</h1>
    <div className="seg" role="tablist">
      {(['approved', 'mine', ...(role === 'admin' ? ['review'] : [])] as const).map(x => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? 'on' : ''}
        onClick={() => setTab(x as typeof tab)}>{t(`m.cm.tab.${x}`)}</button>)}
    </div>
    {tab === 'review' ? <Review /> : <>
      {tab === 'mine' && <button className="primary" onClick={() => setSending(true)}>{t('m.cm.send')}</button>}
      {err && <p className="error">{err}</p>}
      {items === null ? <p className="muted">{t('m.common.loading')}</p> : !items.length ? <p className="muted">{tab === 'approved' ? t('m.cm.noneApproved') : t('m.cm.noneMine')}</p> : null}
      {items?.map(it => <div key={it.id} className="cm-mine">
        <button className="cm-card" onClick={() => setOpen(it)}>
          <Head it={it} />
          <span className="cm-info"><b>{it.card?.name}</b><small>{gameLine(it.card)} · {t('m.cm.mods', { count: it.card?.mods ?? 0 })}</small>
            {tab === 'mine' && <span className={`chip-s ${it.status}`}>{t(`m.cm.st.${it.status}`, it.status)}</span>}</span>
        </button>
        {tab === 'mine' && <ReviewHistory reviews={it.reviews} title={t('m.cm.adminNotes')} pending={it.status === 'en_revision'} />}
        {tab === 'mine' && (it.status === 'rechazado' || it.status === 'oculto') &&
          <button className="primary" onClick={() => setResend(it)}>{t('m.cm.fixResend')}</button>}
      </div>)}
    </>}
  </section>;
}

function Detail({ item, mine, onBack }: { item: Item; mine: boolean; onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const c = item.card ?? {}; const [why, setWhy] = useState(''); const [reporting, setReporting] = useState(false); const [msg, setMsg] = useState('');
  const report = async () => { const r = await sb.from('reports').insert({ launcher: item.id, reason: why.trim().slice(0, 1000) });
    setMsg(r.error ? r.error.message : t('m.cm.reported')); if (!r.error) { setReporting(false); setWhy(''); } };
  const photos = item.photos.filter(Boolean).filter(u => u !== item.cover);
  const java = isMinecraftJava(c.game);
  const gb = c.ramMb ? `${(c.ramMb / 1024).toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB` : '';
  const facts = [c.packVersion ? `v${c.packVersion}` : '', t('m.cm.mods', { count: c.mods ?? 0 }), java ? t('m.cm.rp', { count: c.resourcePacks ?? 0 }) : '',
    java ? t('m.cm.shaders', { count: c.shaders ?? 0 }) : '', gb].filter(Boolean).join(' · ');
  return <section className="page"><button className="back" onClick={onBack}>‹ {t('m.cm.title')}</button>
    {/* La misma portada e icono de la tarjeta, arriba de la ficha. */}
    <div className="cm-card static"><Head it={item} big /></div>
    <h1>{c.name}</h1>
    {photos.length > 0 && <div className="cm-photos">{photos.map((u, i) => <img key={i} src={u!} alt="" />)}</div>}
    {c.description && <p className="cm-desc">{c.description}</p>}
    {!!c.tags?.length && <div className="chips">{(c.tags as string[]).map(tag => <span key={tag} className="tag">{tag}</span>)}</div>}
    <div className="row-card static"><span className="grow"><b>{gameLine(c)}{java && c.loader ? ` · ${loaderName(c.loader)}` : ''}</b><small>{facts}</small></span></div>
    <div className="pc-only"><b>{t('m.cm.getTitle')}</b><small>{t('m.cm.getText')}</small></div>
    {!mine && (reporting ? <>
      <label>{t('m.cm.reportWhy')}<textarea rows={3} maxLength={1000} value={why} onChange={e => setWhy(e.target.value)} /></label>
      <div className="row-btns"><button className="primary" disabled={!why.trim()} onClick={report}>{t('m.cm.sendReport')}</button><button onClick={() => setReporting(false)}>{t('m.common.cancel')}</button></div>
    </> : <button className="link" onClick={() => setReporting(true)}>{t('m.cm.report')}</button>)}
    {msg && <p className="muted">{msg}</p>}
  </section>;
}

/** Enviar a revisión. Con `resubmit`: «Corregir y reenviar» un envío rechazado u oculto (misma ficha, vuelve a revisión;
 *  fotos nuevas reemplazan a las de antes, sin fotos nuevas se quedan). Las reglas de la base solo dejan al dueño. */
function Submit({ projects, resubmit, onDone }: { projects: Project[]; resubmit?: Item; onDone: () => void }) {
  const { t } = useTranslation();
  const list = projects.filter(editable);
  const start = resubmit?.project && list.some(p => p.id === resubmit.project) ? resubmit.project : list[0]?.id ?? '';
  const [pid, setPid] = useState(start); const [desc, setDesc] = useState<string>(resubmit?.card?.description ?? '');
  const [tags, setTags] = useState<string>((resubmit?.card?.tags ?? []).join(', ')); const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const pick = (fs: FileList | null) => {
    const all = [...photos, ...[...(fs ?? [])]];
    const bad = all.find(f => !PHOTO.test(f.type) || f.size > MAX_PHOTO);
    if (bad) return setErr(t('m.cm.badPhoto', { name: bad.name }));
    if (all.length > 5) return setErr(t('m.cm.maxPhotos')); setErr(''); setPhotos(all);
  };
  const send = async () => {
    const p = list.find(x => x.id === pid); if (!p) return; setBusy(true); setErr('');
    try {
      const c = card({ ...loadDraft(p), game: p.game || 'minecraft' }, desc, tags.split(','));
      const upload = async (id: string, tag = '') => { const names: string[] = [];
        for (const [i, f] of photos.entries()) {
          const ext = f.type === 'image/png' ? '.png' : f.type === 'image/webp' ? '.webp' : '.jpg'; const name = `${id}/foto-${tag ? `${tag}-` : ''}${i + 1}${ext}`;
          ok(await sb.storage.from('community').upload(name, await f.arrayBuffer(), { contentType: f.type, upsert: false })); names.push(name);
        }
        return names; };
      if (resubmit) {
        const old: string[] = Array.isArray(resubmit.card?.photos) ? resubmit.card.photos : [];
        // Primero vuelve a revisión: a una ficha aprobada su dueño no puede subirle fotos (migración 0007).
        ok(await sb.from('community').update({ status: 'en_revision' }).eq('id', resubmit.id));
        const names = photos.length ? await upload(resubmit.id, Date.now().toString(36)) : [];
        // El icono y la portada (puestos desde la PC) se conservan.
        const art = { ...(resubmit.card?.icon ? { icon: resubmit.card.icon } : {}), ...(resubmit.card?.cover ? { cover: resubmit.card.cover } : {}) };
        ok(await sb.from('community').update({ project: p.id, card: { ...c, ...art, photos: photos.length ? names : old }, status: 'en_revision' }).eq('id', resubmit.id));
        if (photos.length && old.length) await sb.storage.from('community').remove(old).catch(() => {});
      } else {
        const row = ok(await sb.from('community').insert({ project: p.id, card: c, status: 'en_revision' }).select('id').single()) as { id: string };
        const names = await upload(row.id);
        if (names.length) ok(await sb.from('community').update({ card: { ...c, photos: names }, status: 'en_revision' }).eq('id', row.id));
      }
      onDone();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const last = resubmit?.reviews?.[0];
  return <section className="page"><button className="back" onClick={onDone}>‹ {t('m.cm.title')}</button><h1>{resubmit ? t('m.cm.fixResend') : t('m.cm.sendTitle')}</h1>
    {resubmit && <p className="muted">{t('m.cm.resendHint')}</p>}
    {last?.note && <div className="cm-history"><b>{t('m.cm.adminSaid')}</b><p>{last.note}</p>
      <small className="muted">{t(`m.cm.st.${last.status}`, last.status)} · {dateTime(last.created_at)}</small></div>}
    {!list.length ? <p className="muted">{t('m.cm.openOnPc')}</p> : <>
      <label>Launcher<select value={pid} onChange={e => setPid(e.target.value)}>{list.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>{t('m.cm.description')}<textarea rows={4} maxLength={2000} value={desc} onChange={e => setDesc(e.target.value)} placeholder={t('m.cm.descPh')} /></label>
      <label>{t('m.cm.tags')}<input value={tags} onChange={e => setTags(e.target.value)} placeholder="survival, rpg, mods" /></label>
      <label className="file-btn">{t('m.cm.addPhotos', { n: photos.length })}<input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => { pick(e.target.files); e.target.value = ''; }} /></label>
      {photos.map((f, i) => <div key={i} className="row-card static"><span className="grow"><b>{f.name}</b></span>
        <button className="link" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>{t('m.common.remove')}</button></div>)}
      {resubmit && <p className="muted">{photos.length ? t('m.cm.photosReplace') : t('m.cm.photosKeep', { count: resubmit.card?.photos?.length ?? 0 })}</p>}
      <p className="muted">{t('m.cm.reviewNote')}</p>
      {err && <p className="error">{err}</p>}
      <button className="primary" disabled={busy || !desc.trim() || !pid} onClick={send}>{busy ? t('m.cm.sending') : resubmit ? t('m.cm.resendBtn') : t('m.cm.sendTitle')}</button>
    </>}
  </section>;
}

/** Solo administradores (la base lo comprueba con is_admin()). */
function Review() {
  const { t } = useTranslation();
  const [status, setStatus] = useState('en_revision'); const [items, setItems] = useState<Item[] | null>(null); const [reports, setReports] = useState<any[]>([]);
  // Nota para el creador al aprobar (opcional), rechazar (obligatoria) u ocultar (opcional).
  const [note, setNote] = useState<{ id: string; action: 'approve' | 'reject' | 'hide'; text: string } | null>(null); const [err, setErr] = useState('');
  const load = () => { setItems(null);
    rows(sb.from('community').select('id,status,created_at,sent_at,card,owner').eq('status', status).order('sent_at', { ascending: true }).limit(100), true).then(setItems).catch(e => setErr(e.message));
    sb.from('reports').select('id,reason,created_at,launcher,community(card)').eq('resolved', false).order('created_at', { ascending: false }).limit(100)
      .then(r => setReports(r.data ?? [])); };
  useEffect(load, [status]);
  const act = async (it: Item, action: 'approve' | 'reject' | 'hide' | 'delete', text = '') => {
    setErr('');
    try {
      if (action === 'delete') { if (!confirm(t('m.cm.confirmDelete', { name: it.card?.name }))) return;
        const files = ownCardFiles(it.id, it.card); if (files.length) ok(await sb.storage.from('community').remove(files)); ok(await sb.from('community').delete().eq('id', it.id)); }
      else { const st = action === 'approve' ? 'aprobado' : action === 'reject' ? 'rechazado' : 'oculto'; const n = text.trim().slice(0, 1000);
        if (action === 'reject' && !n) return setErr(t('m.cm.needNote'));
        // Estado y nota juntos (función moderate_launcher de la migración 0006).
        ok(await sb.rpc('moderate_launcher', { launcher: it.id, new_status: st, note: n })); }
      setNote(null); load();
    } catch (e) { setErr((e as Error).message); }
  };
  return <>
    <label>{t('m.cm.show')}<select value={status} onChange={e => setStatus(e.target.value)}>{STATUSES.map(k => <option key={k} value={k}>{t(`m.cm.st.${k}`)}</option>)}</select></label>
    {err && <p className="error">{err}</p>}
    {items === null ? <p className="muted">{t('m.common.loading')}</p> : !items.length && <p className="muted">{t('m.cm.nothing')}</p>}
    {items?.map(it => <div key={it.id} className="cm-review">
      {it.photos.filter(Boolean).length > 0 && <div className="cm-photos">{it.photos.filter(Boolean).map((u, i) => <img key={i} src={u!} alt="" />)}</div>}
      <b>{it.card?.name}{it.status === 'en_revision' && !!it.reviews?.length && <span className="chip-s en_revision cm-resent">{t('m.cm.resent')}</span>}</b>
      <small>{[gameLine(it.card), loaderName(it.card?.loader), t('m.cm.mods', { count: it.card?.mods ?? 0 }),
        t(it.reviews?.length ? 'm.cm.resentOn' : 'm.cm.sentOn', { date: dateTime(it.sent_at ?? it.created_at) })].filter(Boolean).join(' · ')}</small>
      <p>{it.card?.description}</p>
      <ReviewHistory reviews={it.reviews} title={t('m.cm.prevReviews')} />
      {note && note.id === it.id ? <>
        <label>{note.action === 'reject' ? t('m.cm.noteRequired') : t('m.cm.noteOptional')}
          <textarea rows={3} maxLength={1000} value={note.text} placeholder={t('m.cm.notePh')} onChange={e => setNote({ ...note, text: e.target.value })} /></label>
        <div className="row-btns"><button className={note.action === 'approve' ? 'primary' : note.action === 'reject' ? 'danger' : ''} disabled={note.action === 'reject' && !note.text.trim()}
          onClick={() => act(it, note.action, note.text)}>{t(`m.cm.act.${note.action}`)}</button><button onClick={() => setNote(null)}>{t('m.common.cancel')}</button></div>
      </> : <div className="row-btns">
        {status !== 'aprobado' && <button className="primary" onClick={() => setNote({ id: it.id, action: 'approve', text: '' })}>{t('m.cm.act.approve')}</button>}
        {status !== 'rechazado' && <button onClick={() => setNote({ id: it.id, action: 'reject', text: '' })}>{t('m.cm.act.reject')}</button>}
        {status !== 'oculto' && <button onClick={() => setNote({ id: it.id, action: 'hide', text: '' })}>{t('m.cm.act.hide')}</button>}
        <button className="danger" onClick={() => act(it, 'delete')}>{t('m.cm.act.delete')}</button></div>}
    </div>)}
    <h2>{t('m.cm.reports', { n: reports.length })}</h2>
    {!reports.length && <p className="muted">{t('m.cm.noReports')}</p>}
    {reports.map(r => <div key={r.id} className="row-card static"><span className="grow"><b>{r.community?.card?.name ?? '—'}</b><small>{r.reason}</small></span>
      <button onClick={async () => { await sb.from('reports').update({ resolved: true }).eq('id', r.id); load(); }}>{t('m.cm.resolved')}</button></div>)}
  </>;
}
