// Novedades (diseño Concept): publicaciones por proyecto. Se guardan dentro del pack (sin abrir el proyecto); con
// «Mi servidor (VPS)» además suben al momento como news.json, si no llegan con la siguiente actualización publicada.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alertDialog, confirmDialog } from '@lp/ui';
import { b } from '../api';
import type { Summary } from './Home';

type Post = { id: string; title: string; text: string; at: number; hidden: boolean; until: number | null };
type Until = 'always' | 'week' | 'date';
const DAY = 86400000;

export function News() {
  const { t, i18n } = useTranslation(); const lang = i18n.language;
  const [list, setList] = useState<Summary[] | null>(null); const [pid, setPid] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [title, setTitle] = useState(''); const [text, setText] = useState('');
  const [until, setUntil] = useState<Until>('always'); const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { b.list().then((l: Summary[]) => { setList(l); setPid(l[0]?.id ?? null); }); }, []);
  useEffect(() => { if (pid) b.news(pid).then((r: any) => setPosts(Array.isArray(r) ? r : [])); }, [pid]);

  // Con «Mi servidor (VPS)» news.json sube al momento; si no, llegan con la siguiente actualización publicada.
  const [sent, setSent] = useState<{ kind: 'vps' | 'local' | 'error'; why?: string } | null>(null);
  useEffect(() => setSent(null), [pid]);
  const save = async (next: Post[]) => {
    if (!pid) return false; setBusy(true); const r = await b.setNews(pid, next); setBusy(false);
    if (r?.error) { alertDialog(r.error); return false; } setPosts(r.news);
    const why = r.sendError ? String(r.sendError).split(':')[0] : '';
    setSent({ kind: r.sent ?? 'local', why: why && i18n.exists(why) ? t(why) : r.sendError });
    return true;
  };
  const add = async (hidden: boolean) => {
    const end = until === 'week' ? Date.now() + 7 * DAY : until === 'date' && date ? new Date(`${date}T23:59:59`).getTime() : null;
    const post: Post = { id: Date.now().toString(36), title: title.trim(), text: text.trim(), at: Date.now(), hidden, until: end };
    if (await save([post, ...posts].slice(0, 50))) { setTitle(''); setText(''); setUntil('always'); setDate(''); }
  };
  const toggle = (p: Post) => save(posts.map(x => x.id === p.id ? { ...x, hidden: !x.hidden } : x));
  const remove = async (p: Post) => { if (await confirmDialog(t('news.confirmDelete', { title: p.title }))) save(posts.filter(x => x.id !== p.id)); };
  const state = (p: Post) => p.hidden ? 'hidden' : p.until && p.until < Date.now() ? 'expired' : 'visible';
  const day = (ms: number) => new Date(ms).toLocaleDateString(lang, { day: '2-digit' });
  const mon = (ms: number) => new Date(ms).toLocaleDateString(lang, { month: 'short' });

  if (!list) return <div className="page" />;
  return <div className="page extra">
    <header className="home-top"><h1>{t('nav.news')}<small>{t('news.sub')}</small></h1>
      {list.length > 1 && <div className="lp-seg" role="radiogroup" aria-label={t('news.project')}>
        {list.map(s => <button key={s.id} role="radio" aria-checked={pid === s.id} className={pid === s.id ? 'on' : ''} onClick={() => setPid(s.id)}>{s.name}</button>)}
      </div>}
    </header>
    {!list.length ? <section className="card home-empty"><h2>{t('home.emptyTitle')}</h2><p className="muted">{t('home.emptyText')}</p></section>
    : <div className="news-cols">
      <section className="card">
        <h2>{t('news.published')}<span className="chip draft">{posts.length}</span></h2>
        {!posts.length && <p className="muted">{t('news.empty')}</p>}
        {posts.map(p => { const st = state(p);
          return <article key={p.id} className="news-item">
            <div className="news-date"><b>{day(p.at)}</b><span>{mon(p.at)}</span></div>
            <div className="news-tx"><b>{p.title}</b>{p.text && <p>{p.text}</p>}
              <div className="news-meta">
                <span className={`chip ${st === 'visible' ? 'published' : st === 'expired' ? 'unpublished' : 'draft'}`}><i />{t(`news.state.${st}`)}</span>
                {p.until && st === 'visible' && <span className="chip unpublished"><i />{t('news.hidesOn', { date: new Date(p.until).toLocaleDateString(lang, { day: 'numeric', month: 'short' }) })}</span>}
                <button className="link" disabled={busy} onClick={() => toggle(p)}>{p.hidden ? t('news.show') : t('news.hide')}</button>
                <button className="link danger-link" disabled={busy} onClick={() => remove(p)}>{t('news.delete')}</button>
              </div></div>
          </article>; })}
      </section>
      <section className="card news-ed">
        <h2>{t('news.write')}</h2>
        <label>{t('news.title')}<input value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder={t('news.titlePh')} /></label>
        <label>{t('news.text')}<textarea rows={4} value={text} maxLength={2000} onChange={e => setText(e.target.value)} placeholder={t('news.textPh')} /></label>
        <label>{t('news.showUntil')}<span className="lp-seg" role="radiogroup">
          {(['always', 'week', 'date'] as Until[]).map(u => <button key={u} type="button" role="radio" aria-checked={until === u} className={until === u ? 'on' : ''} onClick={() => setUntil(u)}>{t(`news.until.${u}`)}</button>)}
        </span></label>
        {until === 'date' && <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label={t('news.until.date')} />}
        {(title || text) && <div className="news-prev" aria-label={t('news.preview')}><span>{t('news.today')}</span><b>{title || '—'}</b><p>{text}</p></div>}
        <div className="row news-btns">
          <button className="grow" disabled={!title.trim() || busy} onClick={() => add(true)}>{t('news.saveDraft')}</button>
          <button className="primary grow" disabled={!title.trim() || busy} onClick={() => add(false)}>{t('news.publish')}</button>
        </div>
        {sent && <p role="status" className={sent.kind === 'error' ? 'errors' : 'muted'}>
          {sent.kind === 'vps' ? t('news.sentVps') : sent.kind === 'local' ? t('news.sentLocal') : t('news.sendFail', { why: sent.why ?? '' })}</p>}
        <small className="muted">{t('news.reach')}</small>
      </section>
    </div>}
  </div>;
}
