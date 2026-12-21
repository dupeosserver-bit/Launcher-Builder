// App de celular del Launcher Builder (diseño aprobado «movil»): Inicio, Explorar, «+», Comunidad, Novedades y Cuenta.
// En el celular se diseña y se edita; no se descarga ni se juega. Probar, sacar el .exe y Publicar son «Solo en PC».
import './i18n';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import type { Session } from '@supabase/supabase-js';
import '@lp/ui/src/theme.css';
import '@lp/ui/src/series.css';
import './styles.css';
import { cloudPayload } from '../../../packages/core/src/cloud/cloudDraft';
import { readGameMods } from '../../../packages/core/src/cloud/gameModRefs';
import { applyTemplate, TEMPLATES, TEMPLATE_DATA, type TemplateId } from '../../../packages/core/src/pack/style';
import { newDraft } from '../../builder/src/shared/draft';
import { sb, type Project } from './cloud';
import { Editor } from './Editor';
import { Explore, gameLabel, GameNote } from './Explore';
import { Community } from './Community';
import { News } from './News';
import { Account, touchPhone } from './Account';
import { gameName, gameOf, isMinecraftJava, MORE_GAMES, TOP_GAMES } from './games';
import { ago } from './i18n';

type Tab = 'inicio' | 'explorar' | 'nuevo' | 'comunidad' | 'novedades' | 'cuenta';
const TABS: [Tab, string][] = [['inicio', 'M4 11 12 4l8 7v9h-5v-6H9v6H4z'], ['explorar', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4'],
  ['nuevo', 'M12 5v14M5 12h14'], ['comunidad', 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7 0a3 3 0 1 0 0-6M3 20c.6-3 3-5 6-5s5.4 2 6 5m1-5c2.6 0 4.4 2 5 5'],
  ['novedades', 'M4 5h16v11H9l-5 4z'], ['cuenta', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9c.7-4 3.6-6 7-6s6.3 2 7 6']];

function App() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('inicio');
  const [session, setSession] = useState<Session | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [edit, setEdit] = useState<Project | null>(null);
  const load = () => sb.from('projects').select('*').order('updated_at', { ascending: false }).then(r => setProjects((r.data as Project[]) ?? []));
  useEffect(() => { sb.auth.getSession().then(r => setSession(r.data.session)); const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s)); return () => data.subscription.unsubscribe(); }, []);
  useEffect(() => { if (session) { load(); touchPhone().catch(() => {}); } }, [session?.user.id]);
  const go = (x: Tab) => { setEdit(null); setTab(x); };
  // Sin cuenta solo se puede Explorar; lo demás muestra «Entrar» (y la barra marca Cuenta, no Inicio).
  const signIn = !session && tab !== 'explorar';
  const active: Tab = signIn ? 'cuenta' : tab;
  const body = signIn ? <Account session={null} /> : edit ? <Editor p={edit} onDone={() => { setEdit(null); load(); }} />
    : tab === 'inicio' ? <Home list={projects} onOpen={setEdit} /> : tab === 'explorar' ? <Explore projects={projects} onChanged={load} />
    : tab === 'nuevo' ? <NewProject onCreated={p => { load(); setEdit(p); }} /> : tab === 'comunidad' ? <Community projects={projects} />
    : tab === 'novedades' ? <News list={projects} /> : <Account session={session} />;
  return <div className="app">
    <main>{body}</main>
    <nav className="tabbar" aria-label={t('m.tab.menu')}>
      {TABS.map(([id, d]) =>
        <button key={id} className={`${active === id ? 'on' : ''}${id === 'nuevo' ? ' plus' : ''}`} aria-current={active === id ? 'page' : undefined}
          aria-label={id === 'nuevo' ? t('m.tab.nuevo') : undefined} onClick={() => go(id)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
          {id !== 'nuevo' && <span>{t(`m.tab.${id}`)}</span>}</button>)}
    </nav>
  </div>;
}

function Home({ list, onOpen }: { list: Project[]; onOpen: (p: Project) => void }) {
  const { t } = useTranslation();
  return <section className="page"><h1>{t('m.home.title')}</h1>
    <div className="sync"><i />{t('m.home.synced')}</div>
    {!list.length && <p className="muted">{t('m.home.empty')}</p>}
    {list.map(p => { const java = isMinecraftJava(p.game);
      const mods = java ? p.data?.mods ?? 0 : readGameMods(p.data).length;
      const what = java ? `Minecraft${p.data?.minecraft ? ` ${p.data.minecraft}` : ''}` : gameName(p.game);
      return <button key={p.id} className="row-card" onClick={() => onOpen(p)}>
        <span className="mini" style={{ background: p.data?.launcherUi?.accentColor ?? '#6b4fe0' }}>{p.name.slice(0, 2).toUpperCase()}</span>
        <span className="grow"><b>{p.name}</b><small>{what} · v{p.pack_version} · {t('m.cm.mods', { count: mods })} · {t(p.device === 'celular' ? 'm.home.editedPhone' : 'm.home.editedPc', { when: ago(p.updated_at) })}</small></span>
      </button>; })}
  </section>;
}

/** Nuevo launcher: juego (Minecraft Java, Bedrock y los demás) y plantilla (estilo + diseño del menú), como el primer paso del Builder. */
function NewProject({ onCreated }: { onCreated: (p: Project) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(''); const [tpl, setTpl] = useState<TemplateId>('classic'); const [game, setGame] = useState('minecraft');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const g = gameOf(game)!;
  const create = async () => {
    setBusy(true); setMsg(''); const d = newDraft(name.trim());
    const draft = { ...d, game, launcherUi: applyTemplate(d.launcherUi as never, tpl) as typeof d.launcherUi };
    // Proyecto completo desde el principio (la PC lo crea igual al sincronizar).
    const r = await sb.from('projects').insert({ name: name.trim(), game, data: cloudPayload(draft), device: 'celular' }).select().single();
    setBusy(false); if (r.error) setMsg(r.error.message); else onCreated(r.data as Project);
  };
  return <section className="page"><h1>{t('m.new.title')}</h1>
    <label>{t('m.new.name')}<input value={name} placeholder={t('m.new.namePh')} onChange={e => setName(e.target.value)} /></label>
    <h2>{t('m.new.game')}</h2>
    <div className="game-chips wrap" role="radiogroup" aria-label={t('m.new.game')}>
      {TOP_GAMES.map(x => <button key={x.id} role="radio" aria-checked={game === x.id} className={game === x.id ? 'on' : ''} onClick={() => setGame(x.id)}>{gameLabel(x, t)}</button>)}
      {!TOP_GAMES.some(x => x.id === game) && <button role="radio" aria-checked className="on">{g.name}</button>}
    </div>
    <select aria-label={t('m.explore.moreGames')} value="" onChange={e => e.target.value && setGame(e.target.value)}>
      <option value="">{t('m.explore.moreGames')}</option>{MORE_GAMES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
    {!isMinecraftJava(game) && <GameNote g={g} />}
    <h2>{t('m.new.template')}</h2>
    <div className="tpl-grid" role="radiogroup" aria-label={t('m.new.template')}>
      {TEMPLATES.map(x => { const s = TEMPLATE_DATA[x].style as { bg?: string; text?: string; surface?: string }; const acc = TEMPLATE_DATA[x].accent ?? '#e11d48';
        return <button key={x} role="radio" aria-checked={tpl === x} className={`tpl${tpl === x ? ' on' : ''}`} onClick={() => setTpl(x)}
          style={{ background: s.bg ?? '#0B0B0F', color: s.text ?? '#ECECF1' }}>
          <i style={{ background: acc }} /><span style={{ background: s.surface ?? '#282038' }} />{t(`m.tpl.${x}`)}</button>; })}
    </div>
    <p className="muted">{t('m.new.hint')}</p>
    {msg && <p className="error">{msg}</p>}
    <button className="primary" disabled={!name.trim() || busy} onClick={create}>{busy ? t('m.new.creating') : t('m.new.create')}</button>
  </section>;
}

// Solo en desarrollo (npm run dev, «?demo», «?demo=explorar», «?demo=nuevo»): pantallas con un proyecto de ejemplo, sin cuenta. No va en el APK.
const demo = import.meta.env.DEV ? new URLSearchParams(location.search).get('demo') : null;
const DEMO: Project = { id: 'demo', name: 'Mexicanland', game: 'minecraft', pack_version: '1.0.0', device: 'pc', updated_at: new Date().toISOString(),
  data: cloudPayload({ ...newDraft('Mexicanland'), minecraft: '1.21.8', loader: { type: 'fabric', version: '0.17.2' } }) };
const demoView = demo === 'explorar' ? <Explore projects={[DEMO]} onChanged={() => {}} /> : demo === 'nuevo' ? <NewProject onCreated={() => {}} /> : <Editor p={DEMO} onDone={() => {}} />;
createRoot(document.getElementById('root')!).render(<StrictMode>{demo !== null ? <div className="app"><main>{demoView}</main></div> : <App />}</StrictMode>);
