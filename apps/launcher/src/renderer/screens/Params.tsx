// Parámetros del jugador (Fase 3, referencia aprobada por Yahir): ventana flotante con menú a la izquierda.
// Juego (memoria en bloques, ventana, opciones, avanzado), Teclas, Launcher, Cuenta (skin 3D), Sonido y Diagnóstico.
// Todo se guarda al momento («Guardado automático»): player.json y options.txt, como antes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountForm, GameOptionsEditor, LANGS, PerfPanel, VariablesEditor, type OptionsPatch } from '@lp/ui';
import { SkinViewer, IdleAnimation } from 'skinview3d';
import { SkinSection } from './Settings';
import { SoundSettings, type SoundState } from './Sound';
declare const window: any;

export type ParamsTab = 'game' | 'keys' | 'launcher' | 'account' | 'sound' | 'diag';
type Feat = { keybinds: boolean; skin: boolean; ram: boolean; options: boolean; variables: boolean };
type Props = { initial?: ParamsTab; onClose: () => void; user: { name: string; premium?: boolean }; features: Feat; version: string;
  sound: SoundState | null; onSound: (s: SoundState) => void; audible: boolean; onLogout: () => void };

const ICON: Record<ParamsTab, string> = {
  game: 'M6 11h4M8 9v4M15 12h.01M18 10h.01M7 6h10a5 5 0 0 1 5 5v2a5 5 0 0 1-9.5 2h-1A5 5 0 0 1 2 13v-2a5 5 0 0 1 5-5z',
  keys: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M7 14h10',
  launcher: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c.7-4 4-6 8-6s7.3 2 8 6',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7',
  diag: 'M3 12h4l3-7 4 14 3-7h4',
};

export function Params({ initial = 'game', onClose, user, features, version, sound, onSound, audible, onLogout }: Props) {
  const { t } = useTranslation();
  const tabs = (['game', features.keybinds && 'keys', 'launcher', 'account', audible && 'sound', 'diag'] as (ParamsTab | false)[]).filter(Boolean) as ParamsTab[];
  const [tab, setTab] = useState<ParamsTab>(tabs.includes(initial) ? initial : 'game');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return <div className="pm-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} tabIndex={-1} className="pm" role="dialog" aria-modal="true" aria-labelledby="pm-title">
      <nav className="pm-nav" aria-label={t('params.title')}>
        <b className="pm-brand">{t('params.title')}</b>
        {tabs.map(x => <button key={x} className={tab === x ? 'on' : ''} aria-current={tab === x ? 'page' : undefined} onClick={() => setTab(x)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[x]} /></svg>
          {t(`params.tab.${x}`)}</button>)}
        <div className="pm-foot"><span>✓ {t('params.autosave')}</span><small>v{version}</small></div>
      </nav>
      <section className="pm-body">
        <button className="pm-x" aria-label={t('params.close')} title={t('params.close')} onClick={onClose}>×</button>
        <h1 id="pm-title">{t(`params.tab.${tab}`)}</h1><p className="pm-sub">{t(`params.sub.${tab}`)}</p>
        {tab === 'game' && <GameTab features={features} />}
        {tab === 'keys' && <KeysTab />}
        {tab === 'launcher' && <LauncherTab />}
        {tab === 'account' && <AccountTab user={user} skin={features.skin} onLogout={onLogout} />}
        {tab === 'sound' && sound && <SoundSettings sound={sound} onChange={onSound} />}
        {tab === 'diag' && <DiagTab version={version} />}
      </section>
    </div>
  </div>;
}

/** Opciones del juego (options.txt): se leen una vez y cada cambio se guarda al momento. */
function useGameOptions() {
  const [data, setData] = useState<{ mc: string; values: Record<string, any> } | null>(null);
  const [modKeys, setModKeys] = useState<any[]>([]); const [error, setError] = useState<string | null>(null);
  useEffect(() => { window.lp.getGameOptions().then(setData); window.lp.getModKeys().then(setModKeys); }, []);
  const change = async (p: OptionsPatch) => {
    if (!data) return; const values = { ...data.values }; for (const [k, v] of Object.entries(p)) if (v === undefined) delete values[k]; else values[k] = v;
    setData({ ...data, values }); setError(null);
    try { await window.lp.setGameOptions(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? null]))); } catch (e) { setError((e as Error).message); }
  };
  return { data, modKeys, error, change };
}

const Card = ({ title, hint, right, children }: { title?: string; hint?: string; right?: ReactNode; children?: ReactNode }) =>
  <div className="pm-card">{(title || hint || right) && <div className="pm-card-head"><div>{title && <b>{title}</b>}{hint && <small>{hint}</small>}</div>{right}</div>}{children}</div>;

const SIZES = ['854x480', '1280x720', '1600x900', '1920x1080', 'fullscreen'];
function GameTab({ features }: { features: Feat }) {
  const { t } = useTranslation();
  const [ram, setRam] = useState<{ locked: boolean; total: number; min: number; max: number; rec: number; value: number } | null>(null);
  const [size, setSize] = useState<string>('');
  const [vars, setVars] = useState<{ javaArgs: string[]; env: Record<string, string> } | null>(null);
  const [perf, setPerf] = useState<{ mod: any; opts: any } | null>(null);
  const opt = useGameOptions();
  useEffect(() => { window.lp.getRam().then(setRam); window.lp.getWindowSize().then((s: string | null) => setSize(s ?? '')); window.lp.getVariables().then(setVars); window.lp.getPerf().then(setPerf); }, []);
  const gbTxt = (mb: number) => String(Math.round((mb / 1024) * 10) / 10);
  return <>
    <h3 className="pm-h">{t('params.performance')}</h3>
    {/* El jugador la sube (hasta lo que da su PC) o la baja hasta la mínima del creador; bloqueada solo si el creador lo quiso. */}
    {ram && <Card title={t('params.ram')} hint={ram.locked ? t('params.ramLocked')
      : t('params.ramRange', { rec: gbTxt(ram.rec), min: gbTxt(ram.min), max: gbTxt(ram.max), total: gbTxt(ram.total) })} right={<strong className="pm-big">{gbTxt(ram.value)} GB</strong>}>
      <RamBlocks min={Math.ceil(ram.min / 1024)} max={Math.max(1, Math.floor(ram.max / 1024))} value={Math.round(ram.value / 1024)} rec={Math.round(ram.rec / 1024)} locked={ram.locked}
        onChange={v => { const mb = Math.min(ram.max, Math.max(ram.min, v * 1024)); setRam({ ...ram, value: mb }); window.lp.setRam(mb); }} />
    </Card>}
    <Card title={t('params.window')} hint={t('params.windowHint')} right={<select value={size} aria-label={t('params.window')}
      onChange={e => { setSize(e.target.value); window.lp.setWindowSize(e.target.value || null); }}>
      <option value="">{t('params.windowAuto')}</option>
      {SIZES.map(s => <option key={s} value={s}>{s === 'fullscreen' ? t('params.fullscreen') : s.replace('x', ' × ')}</option>)}</select>} />
    {perf && <PerfPanel mod={perf.mod} opts={perf.opts} onChange={p => { const opts = { ...perf.opts, ...p }; setPerf({ ...perf, opts }); window.lp.setPerf(opts); }} />}
    {features.options && opt.data && <details className="pm-more"><summary>{t('params.gameOptions')}</summary>
      {opt.error && <div className="error">{opt.error}</div>}
      <GameOptionsEditor mc={opt.data.mc} values={opt.data.values} onChange={opt.change} only="game" modKeys={opt.modKeys} /></details>}
    {features.variables && vars && <details className="pm-more"><summary>{t('params.advanced')}</summary>
      <Card title={t('params.jvm')} hint={t('params.jvmHint')}>
        <VariablesEditor javaArgs={vars.javaArgs} env={vars.env} hint="" onChange={(javaArgs, env) => { setVars({ javaArgs, env }); window.lp.setVariables(javaArgs, env); }} />
      </Card></details>}
  </>;
}

/** Memoria en bloques de 1 GB (como la referencia): los encendidos van del color de la serie. */
function RamBlocks({ min, max, rec, value, onChange, locked }: { min: number; max: number; rec: number; value: number; onChange: (gb: number) => void; locked?: boolean }) {
  const { t } = useTranslation();
  const n = Math.max(1, max); const lo = Math.min(Math.max(1, min), n);
  return <div className="pm-ram">
    <div className={`pm-blocks${locked ? ' locked' : ''}`} role="slider" aria-disabled={locked} aria-label={t('params.ram')} aria-valuemin={lo} aria-valuemax={n} aria-valuenow={value} tabIndex={0}
      onKeyDown={e => { if (locked) return; if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(n, value + 1)); if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(lo, value - 1)); }}>
      {/* Los bloques por debajo de la mínima del creador no se pueden quitar; el de la recomendada lleva marca. */}
      {Array.from({ length: n }, (_, i) => <button key={i} tabIndex={-1} aria-label={`${i + 1} GB`} title={i + 1 === rec ? t('params.ramRec') : i + 1 < lo ? t('params.ramMin') : undefined}
        className={`${i < value ? 'on' : ''}${i === value - 1 ? ' cur' : ''}${i + 1 < lo ? ' base' : ''}${i + 1 === rec ? ' rec' : ''}`} disabled={locked || i + 1 < lo} onClick={() => onChange(i + 1)} />)}
    </div>
    <div className="pm-ram-scale"><small>{lo} GB</small><small>{value} GB</small><small>{n} GB</small></div>
  </div>;
}

function KeysTab() {
  const opt = useGameOptions();
  if (!opt.data) return null;
  return <>{opt.error && <div className="error">{opt.error}</div>}<GameOptionsEditor mc={opt.data.mc} values={opt.data.values} onChange={opt.change} only="keys" modKeys={opt.modKeys} /></>;
}

function LauncherTab() {
  const { t, i18n } = useTranslation();
  const [after, setAfter] = useState<{ creator: string; player: string | null } | null>(null);
  const [keep, setKeep] = useState<boolean | null>(null);
  useEffect(() => { window.lp.getAfterLaunch().then(setAfter); window.lp.getKeep().then(setKeep); }, []);
  return <>
    <Card title={t('settings.language')} right={<select value={i18n.resolvedLanguage ?? i18n.language} aria-label={t('settings.language')}
      onChange={e => { i18n.changeLanguage(e.target.value); window.lp.setLang(e.target.value); }}>{LANGS.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select>} />
    {after && <Card title={t('settings.afterLaunch')} right={<select value={after.player ?? ''} aria-label={t('settings.afterLaunch')}
      onChange={e => { const v = e.target.value || null; setAfter({ ...after, player: v }); window.lp.setAfterLaunch(v); }}>
      <option value="">{t('settings.afterDefault', { what: t(`settings.after.${after.creator}`) })}</option>
      {['minimize', 'close', 'keep'].map(k => <option key={k} value={k}>{t(`settings.after.${k}`)}</option>)}</select>} />}
    {keep !== null && <Card title={t('login.keep')} hint={t('params.keepHint')} right={<input type="checkbox" className="pm-switch" checked={keep} aria-label={t('login.keep')}
      onChange={() => { setKeep(!keep); window.lp.setKeep(!keep); }} />} />}
  </>;
}

/** Skin en 3D que se gira arrastrando (skinview3d, empaquetado dentro). Sin internet o sin skin: Steve. */
function Skin3D({ name }: { name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const v = new SkinViewer({ canvas: ref.current, width: 220, height: 300 });
    v.controls.enableZoom = false; v.animation = new IdleAnimation(); v.zoom = 0.85; v.fov = 50;
    v.loadSkin(`https://mc-heads.net/skin/${encodeURIComponent(name)}`).catch(() => v.loadSkin('https://mc-heads.net/skin/MHF_Steve').catch(() => {}));
    return () => v.dispose();
  }, [name]);
  return <canvas ref={ref} className="pm-skin3d" />;
}

function AccountTab({ user, skin, onLogout }: { user: { name: string; premium?: boolean }; skin: boolean; onLogout: () => void }) {
  const { t } = useTranslation();
  return <>
    <div className="pm-profile">
      <figure className="pm-skinbox"><Skin3D name={user.name} /><figcaption>{t('params.drag')}</figcaption></figure>
      <div className="pm-who"><h2>{user.name}</h2>
        <span className={`pm-badge${user.premium ? ' on' : ''}`}>{t(user.premium ? 'params.premium' : 'params.offline')}</span>
        <button className="pm-danger" onClick={onLogout}>{t('home.logout')}</button></div>
    </div>
    {user.premium ? (skin && <SkinSection premium />) : <Card title={t('params.offline')} hint={t('settings.accountHint')}><AccountForm api={window.lp.account} /></Card>}
  </>;
}

/** Cronología del arranque (en este equipo) e informe para copiar: sin nombre, correo ni archivos. */
function DiagTab({ version }: { version: string }) {
  const { t } = useTranslation();
  const [tl, setTl] = useState<{ steps: { id: string; ms: number }[]; total: number; sys: Record<string, string | number> } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { window.lp.getTimeline().then(setTl); }, []);
  if (!tl) return null;
  const max = Math.max(1, ...tl.steps.map(s => s.ms));
  const report = [`Launcher v${version}`, ...Object.entries(tl.sys).map(([k, v]) => `${k}: ${v}`), ...tl.steps.map(s => `${s.id}: ${s.ms} ms`), `total: ${tl.total} ms`].join('\n');
  return <>
    <div className="pm-card-head pm-h"><b>{t('params.timeline')}</b><small>{t('params.total', { ms: tl.total })}</small></div>
    <div className="pm-card pm-timeline">{tl.steps.map(s => <div key={s.id} className="pm-step"><span>{t(`params.step.${s.id}`)}</span>
      <i><b style={{ width: `${Math.max(2, (s.ms / max) * 100)}%` }} /></i><output>{s.ms} ms</output></div>)}</div>
    <Card title={t('params.system')}><dl className="pm-sys">{Object.entries(tl.sys).map(([k, v]) => <div key={k}><dt>{t(`params.sys.${k}`)}</dt><dd>{v}</dd></div>)}</dl></Card>
    <Card hint={t('params.reportHint')} right={<button onClick={() => { navigator.clipboard.writeText(report).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>
      {copied ? `✓ ${t('params.copied')}` : t('params.copy')}</button>} />
  </>;
}
