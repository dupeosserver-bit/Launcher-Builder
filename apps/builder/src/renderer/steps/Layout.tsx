import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutCanvas, LayoutToolbar, WinButtons, makeBackground, seriesAttrs } from '@lp/ui';
import { DEFAULT_LAYOUT, DEFAULT_LOGIN_LAYOUT, WIDGETS, normalizeLayout, normalizeLoginLayout, type Layout, type LayoutItem } from '@lp/core/src/layout/layout';
import { b, type StepProps } from '../api';
import { RequirementsEditor, SocialsEditor, mediaUrlFor, useBlockRender, type Img } from '../components/blocks';
import { YoutubeBgField } from '../components/YoutubeFields';
import { MenuEditor } from '../components/MenuEditor';

type Screen = 'main' | 'login';
const LOGIN_WIDGETS = WIDGETS.filter(w => w !== 'progress');

// "Diseño del Menú": la pantalla principal y la de entrada del launcher del jugador, armadas con bloques.
// Se guardan en pack.json (launcherUi.layout y launcherUi.loginLayout).
export function Layout({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const ui = draft.launcherUi;
  const [screen, setScreen] = useState<Screen>('main');
  const [layouts, setLocal] = useState<Record<Screen, Layout>>(() => ({ main: normalizeLayout(ui.layout), login: normalizeLoginLayout(ui.loginLayout) }));
  const layout = layouts[screen];
  // Varios seleccionados (Shift/Ctrl + clic) para alinear; el último es el que se edita en la barra.
  const [sel, setSel] = useState<string[]>([]);
  const selected = sel[sel.length - 1] ?? null;
  const setSelected = (id: string | null) => setSel(id ? [id] : []);
  const [img, setImg] = useState<Img>({});
  useEffect(() => { b.branding(id).then(setImg); }, [id]);
  // Los sliders cambian mucho: se guarda como mucho cada 300 ms (y al salir del paso).
  const timer = useRef<number>(); const latest = useRef({ draft, layouts, touchedLogin: false });
  latest.current = { ...latest.current, draft, layouts };
  const flush = () => {
    clearTimeout(timer.current); const { draft: d, layouts: l, touchedLogin } = latest.current;
    // Editar la entrada la deja «armada con bloques» (si no, el launcher seguiría usando la clásica o la barra).
    set({ ...d, launcherUi: { ...d.launcherUi, layout: l.main, loginLayout: l.login,
      ...(touchedLogin ? { login: { ...d.launcherUi.login, style: 'blocks' as const } } : {}) } });
  };
  useEffect(() => () => { if (timer.current) flush(); }, []);
  const change = (l: Layout) => {
    const next = { ...latest.current.layouts, [screen]: l }; setLocal(next); latest.current.layouts = next;
    if (screen === 'login') latest.current.touchedLogin = true;
    clearTimeout(timer.current); timer.current = window.setTimeout(flush, 300);
  };
  const patchItem = (itemId: string, p: Partial<LayoutItem>) => change({ ...layout, items: layout.items.map(i => i.id === itemId ? { ...i, ...p } : i) });
  const move = (itemId: string, x: number, y: number) => patchItem(itemId, { x, y });
  const moveMany = (pos: Record<string, { x: number; y: number }>) => change({ ...layout, items: layout.items.map(i => pos[i.id] ? { ...i, ...pos[i.id] } : i) });
  const render = useBlockRender(id, draft, img, [layouts.main, layouts.login]);
  const bg = makeBackground(img.background, img.background, ui);
  const has = (k: string) => layout.items.some(i => i.kind === k);
  const sa = seriesAttrs(ui.style, ui.accentColor);
  // Editor visual (0.2.25) a pantalla completa. Si el proyecto ya lo usa, el menú principal del launcher sale de ahí.
  const [visual, setVisual] = useState(false);
  const usesVisual = !!ui.menuLayout;
  // Escala del lienzo: el ancho disponible entre los 1100 px reales de la ventana del launcher.
  const stage = useRef<HTMLDivElement>(null); const [scale, setScale] = useState(0.6);
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1100)); ro.observe(el); return () => ro.disconnect();
  }, []);

  return <div>
    {visual && <MenuEditor id={id} draft={draft} set={set} onClose={() => setVisual(false)} />}
    <div className={`mle-launch ${usesVisual ? 'on' : ''}`}>
      <div><b>{t(usesVisual ? 'mle.inUse' : 'mle.intro')}</b><small>{t(usesVisual ? 'mle.inUseHelp' : 'mle.introHelp')}</small></div>
      <button className="primary" onClick={() => { flush(); setVisual(true); }}>{t('mle.open')}</button>
    </div>
    <div className="lay-tabs" role="tablist">
      {(['main', 'login'] as const).map(s => <button key={s} role="tab" aria-selected={screen === s} className={screen === s ? 'on' : ''}
        onClick={() => { flush(); setScreen(s); setSelected(null); }}>{t(`layoutStep.${s}`)}</button>)}
    </div>
    <p className="muted lay-intro">{screen === 'main' ? t('layoutStep.intro') : t(ui.login?.style === 'blocks' ? 'layoutStep.loginOn' : 'layoutStep.loginOff')}</p>
    {/* Lienzo con la proporción real de la ventana del launcher (1100×680), escalado para caber; la barra de edición va al lado. */}
    <div className="lay-edit">
      <div ref={stage} className={`pv-frame lay-stage ${sa.className}`} style={sa.style}>
        <div className="pv-real" style={{ transform: `scale(${scale})` }}>
          <LayoutCanvas layout={layout} editing selected={selected} onSelect={setSelected} selectedIds={sel} onSelectIds={setSel} onMove={move} onMoveMany={moveMany}
            onPatch={patchItem} render={render} background={bg}
            mediaUrl={mediaUrlFor(id)} playerName="Steve" winControls={<WinButtons />}>
            {!bg && <span className="lay-nobg">{t('layoutStep.noBg')}</span>}
          </LayoutCanvas>
        </div>
      </div>
      <LayoutToolbar docked layout={layout} selected={selected} selectedIds={sel} defaultServer={ui.server} onSelect={setSelected} onChange={change} widgets={screen === 'login' ? LOGIN_WIDGETS : WIDGETS}
        onPickMedia={async kind => { const r = await b.pickLayoutMedia(id, kind); return r && !r.error ? r.src : null; }}
        onReset={() => { change(screen === 'main' ? DEFAULT_LAYOUT : DEFAULT_LOGIN_LAYOUT); setSelected(null); }} />
    </div>
    <small className="muted">{t('layoutStep.bgHint')}</small>
    <YoutubeBgField draft={draft} set={set} hasFallback={!!img.background} />
    {has('requirements') && <RequirementsEditor draft={draft} set={set} />}
    {has('socials') && <SocialsEditor draft={draft} set={set} />}
  </div>;
}
