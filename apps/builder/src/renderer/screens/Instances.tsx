// Mis proyectos (diseño Concept): buscador, filtros por estado y tarjetas con el arte del proyecto.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alertDialog, confirmDialog } from '@lp/ui';
import { b } from '../api';
import { MxlSection } from '../components/Mexicanland';
import { ago, isOtherGame, projectLine, StatusChip, useGameArt, withArt, type Summary } from './Home';

type Filter = 'all' | Summary['status'];
const FILTERS: Filter[] = ['all', 'published', 'unpublished', 'draft'];

export function Instances({ onOpen, autoImport = false, onImportDone, onNew }: {
  onOpen: (id: string) => void;
  /** App lo sigue pasando, pero esta pantalla ya no lo usa (Ajustes está en el menú lateral). */
  onSettings?: () => void;
  /** «Importar modpack» del menú lateral: abre el selector al entrar y, si se cancela, vuelve a Mis proyectos. */
  autoImport?: boolean; onImportDone?: () => void;
  /** «+ Nuevo proyecto»: si se da, abre la elección de plantilla en vez de crear directo. */
  onNew?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [list, setList] = useState<Summary[]>([]);
  const [q, setQ] = useState(''); const [filter, setFilter] = useState<Filter>('all');
  const refresh = () => b.list().then(setList);
  useEffect(() => { refresh(); b.cloudSync().then((r: any) => { if (r && (r.pulled || r.created || r.deleted)) refresh(); }); }, []);
  const [imp, setImp] = useState<any>(null);
  // Abrir copia la instancia (puede pesar GB): un segundo clic mientras tanto no hace nada.
  const [opening, setOpening] = useState<string | null>(null);
  const openCard = async (id: string) => {
    if (opening) return; setOpening(id);
    const r = await b.open(id); setOpening(null);
    if (r?.error) return alertDialog(r.error); onOpen(id);
  };
  const importPack = async () => {
    b.onProgress(setImp); setImp({ label: t('instances.choose'), done: 0, total: 1 });
    const r = await b.importModpack(); setImp(null);
    if (!r) return; if (r.error) return alertDialog(r.error);
    if (r.warnings.length) await alertDialog(`${t('instances.warnings')}\n\n${r.warnings.slice(0, 25).join('\n')}${r.warnings.length > 25 ? `\n${t('instances.more', { count: r.warnings.length - 25 })}` : ''}`);
    onOpen(r.id);
  };
  useEffect(() => { if (autoImport) importPack().finally(() => onImportDone?.()); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = async (s: Summary) => {
    if (await confirmDialog(t('instances.confirmDelete', { name: s.name }))) { await b.remove(s.id); refresh(); }
  };

  const count = (f: Filter) => f === 'all' ? list.length : list.filter(s => s.status === f).length;
  const shown = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    return list.filter(s => (filter === 'all' || s.status === filter) && (!needle || s.name.toLocaleLowerCase().includes(needle)));
  }, [list, q, filter]);
  const lang = i18n.language; const art = useGameArt();

  return <div className="projects">
    <header className="home-top">
      <h1>{t('nav.projects')}</h1>
      <button disabled={!!imp} onClick={importPack}>{t('nav.import')}</button>
      <button className="primary" onClick={async () => onNew ? onNew() : onOpen(await b.create(t('instances.defaultName')))}>+ {t('home.new')}</button>
    </header>
    {imp && <p className="muted">{imp.label} <progress value={imp.done} max={Math.max(imp.total, 1)} /></p>}

    {!!list.length && <div className="proj-tools">
      <label className="search-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('projects.search')} aria-label={t('projects.search')} /></label>
      <div className="lp-seg" role="radiogroup" aria-label={t('projects.filter')}>
        {FILTERS.map(f => <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
          {t(f === 'draft' || f === 'unpublished' ? `flujo.f.${f}` : `projects.f.${f}`)} <span className="seg-n">{count(f)}</span></button>)}
      </div>
    </div>}

    <MxlSection onImported={id => { refresh(); onOpen(id); }} />
    {!list.length && <section className="card home-empty"><h2>{t('home.emptyTitle')}</h2><p className="muted">{t('home.emptyText')}</p></section>}
    {!!list.length && !shown.length && <p className="muted">{t('projects.none')}</p>}

    <div className="proj-grid">
      {shown.map(x => withArt(x, art)).map(s => <article key={s.id} className={`proj${opening ? ' busy' : ''}`} aria-busy={opening === s.id}>
        <div className="proj-art" style={{ background: s.logoUrl ? '#1a0d24' : s.accent }}>
          <StatusChip s={s} />
          {s.logoUrl ? <img src={s.logoUrl} alt="" /> : <span>{initials(s.name)}</span>}
        </div>
        <div className="proj-inf">
          <h3>{s.name}</h3>
          <small>{isOtherGame(s) ? `${s.gameName ?? s.game} · ${ago(s.updatedAt, lang)}` : `${projectLine(s, t)} · ${ago(s.updatedAt, lang)}`}</small>
          {isOtherGame(s) ? <p className="proj-nums">
            <span><b>{s.mods}</b> {t('home.nums.mods')}</span>
            <span><b>{s.inGame ?? 0}</b> {t('juegos.inGame')}</span>
          </p> : <p className="proj-nums">
            <span><b>{s.mods}</b> {t('home.nums.mods')}</span>
            <span><b>{(s.ramMb / 1024).toLocaleString(lang, { maximumFractionDigits: 1 })} GB</b> {t('home.nums.ram')}</span>
            <span><b>{s.tier ? t(`home.tier.${s.tier}`) : '—'}</b> {t('home.nums.tier')}</span>
          </p>}
          <div className="row">
            <button className="primary grow" disabled={!!opening} onClick={() => openCard(s.id)}>{opening === s.id ? t('instances.opening') : t('projects.edit')}</button>
            {/* «Más»: duplicar, abrir la carpeta del proyecto o borrarlo. */}
            <details className="more">
              <summary aria-label={t('projects.more')}>{t('projects.more')}</summary>
              <div className="more-menu" role="menu">
                <button role="menuitem" onClick={async () => {
                  const r = await b.duplicate(s.id, t('projects.copySuffix'));
                  if (r?.error) alertDialog(r.error); else refresh();
                }}>{t('projects.duplicate')}</button>
                <button role="menuitem" onClick={() => b.openProjectDir(s.id)}>{t('projects.openFolder')}</button>
                <button role="menuitem" className="danger" disabled={!!opening} onClick={() => remove(s)}>{t('instances.delete')}</button>
              </div>
            </details>
          </div>
        </div>
      </article>)}
    </div>
  </div>;
}

function initials(name: string) {
  const words = name.split(/\s+/).filter(w => /^\p{L}/u.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
}
