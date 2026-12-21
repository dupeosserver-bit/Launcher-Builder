// Novedades en el celular: lista por launcher con escribir, editar, ocultar/mostrar, «hasta» (fecha en que deja de verse) y borrar.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sb, type Project } from './cloud';
import { date } from './i18n';

type Item = { id: string; title: string; body: string; created_at: string; hidden: boolean; until: string | null };
const day = (iso: string | null) => iso ? iso.slice(0, 10) : '';

export function News({ list }: { list: Project[] }) {
  const { t } = useTranslation();
  const [pid, setPid] = useState(list[0]?.id ?? ''); const [items, setItems] = useState<Item[] | null>(null);
  const [edit, setEdit] = useState<Partial<Item> | null>(null); const [err, setErr] = useState('');
  useEffect(() => { if (!pid && list[0]) setPid(list[0].id); }, [list]);
  const load = () => { if (!pid) return; setItems(null);
    sb.from('news').select('id,title,body,created_at,hidden,until').eq('project', pid).order('created_at', { ascending: false }).then(r => setItems((r.data as Item[]) ?? [])); };
  useEffect(load, [pid]);
  const chk = (r: { error: any }) => { if (r.error) throw new Error(r.error.message); };
  const save = async () => {
    if (!edit) return; setErr('');
    const row = { title: String(edit.title ?? '').trim().slice(0, 120), body: String(edit.body ?? '').trim().slice(0, 2000), until: edit.until ? new Date(`${day(edit.until)}T23:59:59`).toISOString() : null };
    try { chk(edit.id ? await sb.from('news').update(row).eq('id', edit.id) : await sb.from('news').insert({ ...row, project: pid })); setEdit(null); load(); }
    catch (e) { setErr((e as Error).message); }
  };
  const hide = async (it: Item) => { chk(await sb.from('news').update({ hidden: !it.hidden }).eq('id', it.id)); load(); };
  const remove = async (it: Item) => { if (confirm(t('m.news.confirmDelete', { title: it.title }))) { chk(await sb.from('news').delete().eq('id', it.id)); load(); } };
  const expired = (it: Item) => !!it.until && new Date(it.until) < new Date();

  return <section className="page"><h1>{t('m.news.title')}</h1>
    {!list.length ? <p className="muted">{t('m.news.noLaunchers')}</p> : <>
      <select aria-label="Launcher" value={pid} onChange={e => { setPid(e.target.value); setEdit(null); }}>{list.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {edit ? <div className="sec-body card-box">
        <label>{t('m.news.titleField')}<input value={edit.title ?? ''} maxLength={120} onChange={e => setEdit({ ...edit, title: e.target.value })} /></label>
        <label>{t('m.news.body')}<textarea rows={4} maxLength={2000} value={edit.body ?? ''} onChange={e => setEdit({ ...edit, body: e.target.value })} /></label>
        <label>{t('m.news.until')}<input type="date" value={day(edit.until ?? null)} onChange={e => setEdit({ ...edit, until: e.target.value || null })} /></label>
        {err && <p className="error">{err}</p>}
        <div className="row-btns"><button className="primary" disabled={!String(edit.title ?? '').trim()} onClick={save}>{edit.id ? t('m.editor.save') : t('m.news.publish')}</button>
          <button onClick={() => setEdit(null)}>{t('m.common.cancel')}</button></div>
      </div> : <button className="primary" onClick={() => setEdit({})}>{t('m.news.write')}</button>}
      {items === null ? <p className="muted">{t('m.common.loading')}</p> : !items.length && <p className="muted">{t('m.news.none')}</p>}
      {items?.map(it => <div key={it.id} className={`news-item${it.hidden || expired(it) ? ' off' : ''}`}>
        <b>{it.title}</b><small>{date(it.created_at)}{it.hidden ? ` · ${t('m.news.hiddenTag')}` : ''}{it.until ? ` · ${t(expired(it) ? 'm.news.ended' : 'm.news.untilDate', { date: date(it.until) })}` : ''}</small>
        {it.body && <p>{it.body}</p>}
        <div className="row-btns"><button onClick={() => setEdit(it)}>{t('m.news.edit')}</button><button onClick={() => hide(it)}>{it.hidden ? t('m.news.show') : t('m.news.hide')}</button>
          <button className="danger" onClick={() => remove(it)}>{t('m.news.delete')}</button></div>
      </div>)}
    </>}
  </section>;
}
