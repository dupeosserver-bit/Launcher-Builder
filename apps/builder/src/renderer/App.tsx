import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { b } from './api';
import type { Tab } from './screens/Settings';
import { Home } from './screens/Home';
import { askImport, mxlError } from './components/Mexicanland';
// 0.2.36: cada pantalla es su propio archivo de JavaScript; al abrir la app solo se carga Inicio
// y las demás se bajan en segundo plano cuando la ventana está quieta (abrirlas sigue siendo instantáneo).
const screens = {
  instances: () => import('./screens/Instances'), wizard: () => import('./screens/Wizard'), settings: () => import('./screens/Settings'),
  extras: () => import('./screens/Extras'), publish: () => import('./screens/Publish'), explore: () => import('./screens/Explore'),
  news: () => import('./screens/News'), help: () => import('./screens/Help'),
};
const Instances = lazy(() => screens.instances().then(m => ({ default: m.Instances })));
const Wizard = lazy(() => screens.wizard().then(m => ({ default: m.Wizard })));
const Settings = lazy(() => screens.settings().then(m => ({ default: m.Settings })));
const Community = lazy(() => screens.extras().then(m => ({ default: m.Community })));
const Games = lazy(() => screens.extras().then(m => ({ default: m.Games })));
const Publish = lazy(() => screens.publish().then(m => ({ default: m.Publish })));
const Explore = lazy(() => screens.explore().then(m => ({ default: m.Explore })));
const News = lazy(() => screens.news().then(m => ({ default: m.News })));
const Help = lazy(() => screens.help().then(m => ({ default: m.Help })));
const Wait = () => <div className="lazy-wait" aria-busy="true" />;
import { alertDialog } from '@lp/ui';
import { GamePicker } from './components/GamePicker';
import { Shell, Soon, type Section } from './components/Shell';
import { Tour, useTour, type TourStep } from './components/Tour';

/** Tutorial de la app (0.2.34): qué hace cada sección del menú. Sale la primera vez; Ayuda lo vuelve a abrir. */
const APP_TOUR: Section[] = ['home', 'projects', 'games', 'import', 'search', 'news', 'publish', 'settings', 'help'];
const appTour = (t: (k: string, o?: any) => string): TourStep[] => [
  { title: t('tour.app.welcomeT'), text: t('tour.app.welcome') },
  ...APP_TOUR.map(s => ({ title: t(`nav.${s}`), text: t(`tour.app.${s}`), target: `nav-${s}` })),
  { title: t('tour.app.doneT'), text: t('tour.app.done') },
];

export function App() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('home');
  const [settingsTab, setSettingsTab] = useState<Tab>('look');
  const [pickingGame, setPickingGame] = useState(false);   // antes: elegir el juego
  // Otras pantallas (p. ej. el buscador sin key de CurseForge) piden abrir Ajustes con este evento.
  useEffect(() => {
    const h = () => { setOpen(null); setSettingsTab('connections'); setSection('settings'); };   // p. ej. falta la key de CurseForge
    window.addEventListener('lp:open-settings', h); return () => window.removeEventListener('lp:open-settings', h);
  }, []);
  // Lo que quedó sin guardar al cerrar (o si la app se cayó) se guardó al arrancar: se avisa una vez.
  useEffect(() => {
    b.recovered().then((names: unknown) => { if (Array.isArray(names) && names.length) alertDialog(t('flujo.recovered', { names: names.join(', ') })); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [tourOpen, showTour, closeTour] = useTour('app', !open);
  // 0.2.36: las demás pantallas se cargan en segundo plano cuando la ventana ya se ve y está quieta.
  useEffect(() => { const go = () => { for (const f of Object.values(screens)) void f().catch(() => {}); };
    const w = window as any; const h = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 1500);
    return () => { if (w.cancelIdleCallback) w.cancelIdleCallback(h); else clearTimeout(h); }; }, []);
  // 0.2.37: enlace launcherbuilder:// del Mexicanland Launcher (ya validado en el proceso principal): se pregunta antes de importar.
  useEffect(() => {
    let busy = false;
    const handle = async (ev: any) => {
      if (!ev || busy) return; busy = true; void b.mxlPending();   // ya se atendió: que no vuelva a salir al recargar
      try {
        if (ev.error) { await alertDialog(mxlError(t, String(ev.error))); return; }
        if (ev.ask) { setOpen(null); setSection('projects');
          const id = await askImport(t, ev.ask); if (id) setOpen(id); }
      } finally { busy = false; }
    };
    b.onMxl(handle); b.mxlPending().then(handle);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 0.2.35: «Abrir el proyecto» tras instalar un modpack de otro juego.
  useEffect(() => { const h = async (e: Event) => { const id = String((e as CustomEvent).detail ?? ''); if (!id) return;
    const r = await b.open(id); if (r?.error) return alertDialog(r.error); setOpen(id); };
    window.addEventListener('lp:open-project', h); return () => window.removeEventListener('lp:open-project', h); }, []);
  useEffect(() => { const h = () => { setOpen(null); showTour(); }; window.addEventListener('lp:tour-app', h); return () => window.removeEventListener('lp:tour-app', h); }, []);
  // El asistente ocupa toda la ventana (tiene su propia columna de pasos).
  if (open) return <Suspense fallback={<Wait />}><Wizard id={open} onClose={() => setOpen(null)} /></Suspense>;
  /** Abrir copia la instancia (puede pesar GB); si falla, el error sube a quien llamó. */
  const openProject = async (id: string) => { const r = await b.open(id); if (r?.error) throw new Error(r.error); setOpen(id); };
  /** Abrir directo en el paso Exportar (donde se publica). */
  const openAtExport = async (id: string) => {
    const r = await b.open(id); if (r?.error) throw new Error(r.error);
    const l = await b.load(id); await b.save(id, l.draft, 'export'); setOpen(id);
  };
  /** Explorar → «Añadir a…»: abre el proyecto, añade el contenido (con sus dependencias) y entra al paso donde quedó. */
  const addTo = async (id: string, kind: string, source: string, contentId: string) => {
    const o = await b.open(id); if (o?.error) throw new Error(o.error);
    // Si falla, la copia de trabajo se queda (puede traer cambios sin guardar recuperados): no se descarta.
    const r = await b.addRemote(id, kind, source, contentId); if (r?.error) throw new Error(r.error);
    await b.save(id, r.draft, kind === 'mods' ? 'mods' : 'packs');
    if (r.warnings?.length) await alertDialog(r.warnings.join(String.fromCharCode(10)));
    setOpen(id);
  };
  const newProject = () => setPickingGame(true);
  // Proyecto nuevo: abre en el paso 1 (nombre, logo y fondo); el paso 1 tiene un atajo a Software.
  // La plantilla se elige una sola vez, en el paso Estilo.
  const create = async (game?: string) => {
    const r = await b.create(t('instances.defaultName'), undefined, game);
    if (typeof r !== 'string') { if (r?.error) alertDialog(r.error); return; }
    setOpen(r);
  };
  const pickGame = (game: string) => { setPickingGame(false); void create(game); };
  const body = (() => {
    switch (section) {
      case 'home': return <Home onOpen={openProject} onNew={newProject} onImport={() => setSection('import')} onAll={() => setSection('projects')} onNews={() => setSection('news')} />;
      case 'projects': case 'import':
        return <Instances key={section} onOpen={setOpen} onSettings={() => setSection('settings')} autoImport={section === 'import'} onImportDone={() => setSection('projects')} onNew={newProject} />;
      case 'community': return <Community />;
      case 'games': return <Games onNew={g => g ? pickGame(g) : newProject()} />;
      case 'search': return <Explore onAdd={addTo} />;
      case 'news': return <News />;
      case 'publish': return <Publish onOpenAt={openAtExport} />;
      case 'settings': return <Settings key={settingsTab} initialTab={settingsTab} />;
      case 'help': return <Help />;
      default: return <Soon section={section} />;
    }
  })();
  return <>{pickingGame && <GamePicker onPick={pickGame} onCancel={() => setPickingGame(false)} />}<Shell active={section} onGo={s => { if (s === 'settings') setSettingsTab('look'); setSection(s); }} onAccount={() => { setSettingsTab('account'); setSection('settings'); }}><Suspense fallback={<Wait />}>{body}</Suspense></Shell>
    {tourOpen && <Tour steps={appTour(t)} onClose={closeTour} />}</>;
}
