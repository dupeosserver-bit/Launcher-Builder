// Publicar (diseño Concept): estado de publicación de cada proyecto y el historial de versiones publicadas.
// La publicación en sí se hace en el paso Exportar (necesita la copia de trabajo abierta): el botón lleva allí.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alertDialog } from '@lp/ui';
import { b } from '../api';
import { ago, Mini, type Summary } from './Home';
import { CommunitySubmit } from '../components/CommunitySubmit';

export function Publish({ onOpenAt }: { onOpenAt: (id: string) => Promise<void> }) {
  // Proyecto que se está enviando a la Comunidad (abre el formulario de envío).
  const [sending, setSending] = useState<string | null>(null);
  const { t, i18n } = useTranslation(); const lang = i18n.language;
  const [list, setList] = useState<Summary[] | null>(null); const [sel, setSel] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null); const [others, setOthers] = useState(0);
  // Solo Minecraft se publica (el .exe todavía es solo para Minecraft); los proyectos de otros juegos no salen aquí.
  useEffect(() => { b.list().then((all: Summary[]) => { const l = all.filter(s => (s.game ?? 'minecraft') === 'minecraft'); setList(l); setOthers(all.length - l.length); setSel(l.find(s => s.history?.length)?.id ?? l[0]?.id ?? null); }); }, []);
  const go = async (id: string) => {
    if (opening) return; setOpening(id);
    try { await onOpenAt(id); } catch (e: any) { alertDialog(String(e?.message ?? e)); } finally { setOpening(null); }
  };
  if (!list) return <div className="page" />;
  const sendBox = sending && <CommunitySubmit initial={sending} onClose={() => setSending(null)} />;
  const cur = list.find(s => s.id === sel);
  const line = (s: Summary) => !s.hasUpdateUrl ? t('publish.noUrl')
    : s.status === 'published' ? t('publish.upToDate', { v: s.publishedVersion, when: ago(s.publishedAt ?? s.updatedAt, lang) })
    : s.status === 'unpublished' ? `${t('publish.pending', { from: s.publishedVersion, to: s.packVersion })}${s.changes ? ` · ${t('publish.changes', { added: s.changes.added, removed: s.changes.removed })}` : ''}`
    : t('publish.never');
  const action = (s: Summary) => !s.hasUpdateUrl ? t('publish.setup') : s.status === 'published' ? t('publish.view') : t('publish.publish');

  return <div className="page extra">
    <header className="home-top"><h1>{t('nav.publish')}<small>{t('publish.sub')}</small></h1></header>
    {!list.length && (others ? <section className="card home-empty"><h2>{t('publish.onlyMcTitle')}</h2><p className="muted">{t('publish.onlyMcText', { count: others })}</p></section>
      : <section className="card home-empty"><h2>{t('home.emptyTitle')}</h2><p className="muted">{t('home.emptyText')}</p></section>)}
    {!!list.length && <section className="card pub-list">
      <h2>{t('publish.yours')}</h2>
      {list.map(s => <div key={s.id} className={`pub-row${s.id === sel ? ' on' : ''}`}>
        <button className="pub-pick" onClick={() => setSel(s.id)} aria-pressed={s.id === sel}>
          <Mini s={s} /><span className="fila-txt"><b>{s.name}</b><small>{line(s)}</small></span></button>
        <span className={`chip ${s.status === 'published' ? 'published' : s.status === 'unpublished' ? 'unpublished' : 'draft'}`}><i />
          {s.status === 'published' ? t('publish.chipOk') : t(`home.status.${s.status}`)}</span>
        <button onClick={() => setSending(s.id)}>{t('publish.toCommunity')}</button>
        <button className={s.status === 'unpublished' && s.hasUpdateUrl ? 'pub-red' : ''} disabled={!!opening} onClick={() => go(s.id)}>
          {opening === s.id ? t('instances.opening') : action(s)}</button>
      </div>)}
    </section>}
    {sendBox}
    {cur && <section className="card">
      <h2>{t('publish.history', { name: cur.name })}</h2>
      {!cur.history?.length ? <p className="muted">{t('publish.noHistory')}</p>
        : <ol className="pub-hist">{[...cur.history].reverse().map((h, i) => <li key={h.at} className={i === 0 ? 'last' : ''}>
          <b>v{h.version}</b><small> · {new Date(h.at).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })}</small></li>)}</ol>}
    </section>}
  </div>;
}
