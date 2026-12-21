import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DiscordBlock, GalleryBlock, LayoutCanvas, MascotBlock, MenuLayoutView, NewsBlock, ProgressBlock, RequirementsBlock, ServerBlock, SocialsBlock, TextBlock, WinButtons,
  seriesAttrs, useMenuItem, youtubeBg, type MenuWidget, type PlayProgress } from '@lp/ui';
import { bgSettings } from '@lp/core/src/pack/bgFit';
import { serverAddresses, serverOf, type Layout, type LayoutItem } from '@lp/core/src/layout/layout';
import { normalizeMenuLayout, type MenuElement } from '@lp/core/src/layout/menuLayout';
import { Params, type ParamsTab } from './screens/Params';
import { MusicElement, SoundButton, useMusicPlayer, type SoundState } from './screens/Sound';
import { BarLogin, BlocksLogin, Login, WinControls } from './screens/Account';
import { UpdateToast, type UpdateState } from './screens/Update';
declare const window: any;

type Screen = 'home' | 'keys' | 'options' | 'account';
// Los botones del menú (Teclas, Opciones) abren Parámetros en su pestaña.
const TAB_OF: Record<Exclude<Screen, 'home'>, ParamsTab> = { keys: 'keys', options: 'game', account: 'account' };

export function App() {
  const { t, i18n } = useTranslation();
  // Estado del servidor de la serie (si el creador puso su dirección): se vuelve a preguntar cada 30 s.
  const [srv, setSrv] = useState<any>(null);
  useEffect(() => { const ask = () => window.lp.serverStatus().then(setSrv).catch(() => {}); ask(); const iv = setInterval(ask, 30_000); return () => clearInterval(iv); }, []);
  const [data, setData] = useState<any>(null); const [user, setUser] = useState<{ name: string; premium?: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false); const [progress, setProgress] = useState<any>(null);
  const [error, setError] = useState<any>(null); const [screen, setScreen] = useState<Screen>('home');
  const [tier, setTier] = useState<{ canChoose: boolean; tier: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Botón «Noticias» del editor visual: abre las novedades en una ventanita.
  const [showNews, setShowNews] = useState(false);
  // Actualizaciones: se revisan al abrir (y el main otra vez al pulsar JUGAR); el aviso dice en qué va o por qué falló.
  const [upd, setUpd] = useState<UpdateState | null>(null);
  const refresh = () => {
    window.lp.getPack().then(setData); window.lp.getLayout().then(setLay); window.lp.getTier().then(setTier); window.lp.getNews().then(setAllNews);
  };
  useEffect(() => {
    // Actualizado: marca, diseño del menú y de la entrada, gama y novedades nuevos sin reiniciar el launcher.
    window.lp.onUpdate((s: UpdateState) => { setUpd(s); if (s.state === 'done') refresh(); });
    window.lp.checkUpdate().catch(() => {});
  }, []);
  // Ventana maximizada (doble clic en la franja de arriba): sale «Restaurar» junto a minimizar/cerrar.
  const [maxed, setMaxed] = useState(false);
  useEffect(() => { window.lp.isMaximized?.().then(setMaxed).catch(() => {}); window.lp.onMaximized?.(setMaxed); }, []);
  // Novedades: las del servidor (news.json, al momento) o las del pack; se vuelve a filtrar cada minuto por «Mostrar hasta».
  const [allNews, setAllNews] = useState<any[]>([]); const [now, setNow] = useState(Date.now());
  useEffect(() => {
    window.lp.getNews().then(setAllNews).catch(() => {}); window.lp.onNews((n: any[]) => setAllNews(n));
    const iv = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(iv);
  }, []);
  // El diseño del menú es siempre el que definió el creador en el Builder (el jugador no lo edita).
  const [lay, setLay] = useState<{ layout: Layout; loginLayout: Layout } | null>(null);
  // Miembros del Discord de la serie (bloque «Discord»): se piden una vez; null = sin invitación o sin red.
  const [dc, setDc] = useState<number | null>(null);
  useEffect(() => { window.lp.discord().then((r: any) => setDc(r?.members ?? null)).catch(() => {}); }, []);
  // Bocina del jugador (silencio y volumen): se guarda en player.json.
  const [sound, setSoundState] = useState<SoundState | null>(null);
  useEffect(() => { window.lp.getSound().then(setSoundState).catch(() => setSoundState({ muted: false, volume: 40 })); }, []);
  const setSound = (s: SoundState) => { setSoundState(s); window.lp.setSound(s.muted, s.volume); };
  // Música del creador: suena en la entrada y/o en el menú (según lo que eligió) y se detiene al pulsar JUGAR.
  const [stopped, setStopped] = useState(false);
  const music = data?.pack?.launcherUi?.music;
  const musicOn = !stopped && (user ? music?.main !== false : music?.login !== false);
  const ytMusic: string[] = music?.youtube ?? [];
  const player = useMusicPlayer({ files: music?.tracks ?? [], youtube: ytMusic, active: musicOn, sound, shuffle: !!music?.shuffle, onResume: () => setStopped(false) });
  // Estado de cada servidor de los bloques «Servidor» (el general ya está en srv).
  const [srvs, setSrvs] = useState<Record<string, any>>({});
  useEffect(() => {
    if (!lay || !data?.pack) return;
    const ask = () => { for (const a of serverAddresses([lay.layout, lay.loginLayout])) if (a !== data.pack.launcherUi.server)
      window.lp.serverStatus(a).then((r: any) => setSrvs(s => ({ ...s, [a]: r }))).catch(() => {}); };
    ask(); const iv = setInterval(ask, 30_000); return () => clearInterval(iv);
  }, [lay, data?.pack?.launcherUi?.server]);
  useEffect(() => {
    window.lp.getPack().then(setData); window.lp.currentUser().then(setUser, () => setUser(null)); window.lp.onProgress(setProgress);
    window.lp.getTier().then(setTier); window.lp.getLayout().then(setLay);
    window.lp.markUi?.();   // Diagnóstico: el launcher ya se ve
    window.lp.onNotice?.((k: string) => setNotice(k));   // p. ej. «usamos el modo Baja» mientras se prepara el juego
  }, []);
  const pack = data?.pack; const ui = pack?.launcherUi; const f = ui?.features ?? {};
  // Integrados (logo, saludo, JUGAR…): el mismo dibujo que el lienzo del Builder.
  const pct = (done: number, total: number) => (done / Math.max(total, 1)) * 100;
  const progressBlock = !!lay?.layout.items.some(i => i.kind === 'progress' && !i.hidden);
  const playProgress: PlayProgress | null = !busy || progressBlock ? null
    : upd?.state === 'updating' ? { pct: pct(upd.done, upd.total), label: t('update.updating', { v: upd.to }) }
    : upd?.state === 'checking' ? { pct: 0, label: t('update.checking') }
    : progress ? { pct: pct(progress.done, progress.total), label: `${t(`stages.${progress.stage}`)}${progress.label ? ` ${progress.label}` : ''}` }
    : { pct: 0, label: t('home.preparing') };
  const play = async () => {
    setStopped(true);
    setBusy(true); setError(null); setNotice(null); const r = await window.lp.play(); setBusy(false); setProgress(null);
    refresh();   // versión, marca y diseño nuevos si al pulsar JUGAR se actualizó
    if (r.notice) setNotice(r.notice); if (r.error) setError(r);
  };
  const skin = async () => { const r = await window.lp.pickAndUploadSkin('classic'); if (r.error && r.error !== 'cancelled') setError(r); };
  const logout = async () => { await window.lp.logout(); setUser(null); setScreen('home'); };
  const builtin = useMenuItem({ logoUrl: data?.logoUrl, title: ui?.title ?? pack?.name ?? '', playerName: user?.name ?? '', features: f, premium: !!user?.premium,
    tier: tier ? { canChoose: tier.canChoose, value: tier.tier, onChange: async v => { setTier({ ...tier, tier: v }); await window.lp.setTier(v); } } : undefined,
    play: { busy, progress: playProgress, onPlay: play }, onKeys: () => setScreen('keys'), onOptions: () => setScreen('options'), onSkin: skin, onLogout: logout });

  if (data?.error) return <div className="center"><div className="error"><h2>{data.error}</h2></div></div>;
  if (!data || !lay || user === undefined) return null;

  // Los mensajes del main son claves de traducción o texto ya legible (errores técnicos).
  const tr = (m: string) => i18n.exists(m) ? t(m) : m;
  const { logoUrl } = data;
  // Fondo adaptable y video de YouTube encima (sin internet se ve el fondo normal).
  const yt = youtubeBg(ui);
  const background = data.background || yt ? { ...(data.background ?? { type: 'image' as const, url: '' }), ...bgSettings(ui), ...(yt ? { youtube: yt } : {}) } : null;
  const custom = (it: LayoutItem) => {
    if (it.action?.type === 'url') window.open(it.action.url);   // el main lo abre en el navegador del sistema
    else if (it.action?.type === 'folder') window.lp.openGameFolder(it.action.folder);
  };
  const home = () => setScreen('home');

  // Novedades del creador (sección Novedades del Builder): las visibles y no vencidas, la más nueva primero.
  const news = allNews.filter((n: any) => !n.hidden && (!n.until || n.until > now)).sort((a: any, b: any) => b.at - a.at) as { id: string; title: string; text: string; at: number }[];
  const media = (src: string) => `lp-asset://pack/${src.replace(/^pack:/, '')}`;
  const invite: string | undefined = ui.login?.discordInvite;
  // Bloques con datos: lo que el creador puso en el diseño sale igual que en el Builder (sin datos, con su aviso de vacío).
  const widget = (it: LayoutItem) => {
    switch (it.kind) {
      case 'news': return <NewsBlock items={news} />;
      case 'server': { const a = serverOf(it, ui.server);
        return <ServerBlock address={a} status={!a ? null : a === ui.server ? srv : srvs[a] ?? null} />; }
      case 'requirements': return <RequirementsBlock req={ui.requirements ?? {}} />;
      case 'socials': return <SocialsBlock links={ui.socials ?? []} vertical={it.vertical} onOpen={(u: string) => window.open(u)} />;
      case 'discord': return <DiscordBlock members={invite ? dc : null} onOpen={invite ? () => window.open(`https://discord.gg/${invite}`) : undefined} />;
      // La descarga solo existe mientras se prepara el juego.
      case 'progress': return progress || busy ? <ProgressBlock done={progress?.done ?? 0} total={Math.max(progress?.total ?? 1, 1)} label={progress ? t(`stages.${progress.stage}`) : t('home.preparing')} /> : null;
      case 'mascot': return <MascotBlock url={data.mascotUrl} />;
      case 'text': return <TextBlock body={it.body} />;
      case 'gallery': return <GalleryBlock urls={(it.srcs ?? []).map(media)} />;
      // Música / Reproductor (mini barra) y bocina sola: elementos del diseño, en la entrada y en el menú.
      case 'music': return <MusicElement ctl={player.ctl} sound={sound} audible={audible} onSound={setSound} />;
      case 'volume': return audible && sound ? <SoundButton sound={sound} onChange={setSound} /> : null;
      default: return null;
    }
  };

  // Minimizar/cerrar: dentro del lienzo (como en el Builder) en las pantallas con diseño; fijos en las demás.
  const winBtns = <WinButtons onMinimize={() => window.lp.minimize()} onClose={() => window.lp.closeWindow()} maximized={maxed} onRestore={() => window.lp.toggleMaximize()} />;
  const chrome = <WinControls maximized={maxed} />;
  // ¿Hay algo que suene? (música, video de fondo con sonido o videos de los diseños con sonido). Si no, no hay bocina.
  const audible = !!music?.tracks?.length || ytMusic.length > 0 || (!!ui.bgSound && background?.type === 'video') || !!yt?.sound
    || [...lay.layout.items, ...lay.loginLayout.items].some(i => i.sound);
  // bg = el creador dejó sonar el video de fondo; los videos de los bloques con sonido usan la misma bocina.
  const live = sound ? { ...sound, bg: !!ui.bgSound || !!yt?.sound } : null;
  // Reproductor de YouTube oculto: siempre en la posición 0 de lo que se devuelve, así no se corta al pasar de la entrada al menú.
  const mus = <span key="music" hidden={!player.frame}>{player.frame}</span>;
  const bgSound = live?.bg ? live : null;
  const toast = <UpdateToast state={upd} version={pack.packVersion} onRetry={() => window.lp.checkUpdate()} onClose={() => setUpd(null)} />;
  // Entradas sin diseño por bloques (barra y clásica): la misma mini barra fija abajo a la izquierda (un solo control).
  const soundCtl = <MusicElement ctl={player.ctl} sound={sound} audible={audible} onSound={setSound} className="mus-fixed" />;
  const sa = seriesAttrs(ui.style, ui.accentColor);
  // Sin sesión: elegir premium (Microsoft) o la cuenta del launcher (sin premium).
  if (!user && ui.login?.style === 'blocks') return <>{mus}<div {...sa}><div className="drag-strip" aria-hidden />{toast}
    <BlocksLogin pack={pack} logoUrl={logoUrl} background={background} sound={live} layout={lay.loginLayout} widget={widget} winControls={winBtns}
      onLogged={u => { setUser(u); home(); }} /></div></>;
  if (!user) return <>{mus}{ui.login?.style === 'bar'
    ? <div {...sa}>{chrome}{toast}{soundCtl}<BarLogin pack={pack} logoUrl={logoUrl} mascotUrl={data.mascotUrl} background={background} sound={bgSound} onLogged={u => { setUser(u); home(); }} /></div>
    : <div {...sa}>{chrome}{toast}{soundCtl}<Login logoUrl={logoUrl} title={ui.title ?? pack.name} background={background} sound={bgSound} onLogged={u => { setUser(u); home(); }} /></div>}</>;

  const render = (it: LayoutItem) => { const own = builtin(it); return own !== undefined ? own : widget(it); };
  // Avisos que solo salen si algo pasó al jugar (se cierran solos al volver a jugar).
  const statusBox = (notice || error) && <div className="status">
    {notice && <p className="notice">{tr(notice)}</p>}
    {error && <div className="error">
      <button className="status-x" aria-label={t('update.close')} onClick={() => setError(null)}>×</button>
      <p>{tr(error.error)}</p>
      {error.manual && <><ul>{error.manual.map((m: any) => <li key={m.file}><a href={m.pageUrl} target="_blank">{m.file}</a></li>)}</ul>
        {[...new Set<string>(error.manual.map((m: any) => m.folder))].map(fd => <button key={fd} onClick={() => window.lp.openGameFolder(fd)}>{t('home.openFolder', { folder: fd })}</button>)}</>}
      {error.tail && <><pre>{error.tail.join('\n')}</pre><button onClick={() => window.lp.openLogs()}>{t('home.openLogs')}</button></>}
    </div>}
  </div>;
  // Editor visual del menú (0.2.25): si el creador lo usó, la pantalla principal sale con él; si no, como antes.
  const menuLayout = normalizeMenuLayout(ui.menuLayout);
  const mlProgress = !!menuLayout?.items.some(e => e.type === 'progress' && e.visible);
  const menuWidget = (k: MenuWidget) => k === 'skin' ? null : k === 'news' ? <NewsBlock items={news} full /> : widget({ id: `mle-${k}`, kind: k === 'servers' ? 'server' : k, x: 0, y: 0, scale: 1, opacity: 1 });
  const act = (el: MenuElement) => {
    switch (el.action?.type) {
      case 'play': if (!busy) void play(); break;
      case 'settings': setScreen('options'); break;
      case 'mods': window.lp.openGameFolder('mods'); break;
      case 'news': setShowNews(true); break;
      case 'url': if (el.action.url) window.open(el.action.url); break;   // el main lo abre en el navegador del sistema
    }
  };
  return <>{mus}<div className={`root frameless ${sa.className}`} style={sa.style}>
    {screen === 'home' ? <div className="drag-strip" aria-hidden /> : chrome}
    {toast}
    {menuLayout ? <MenuLayoutView layout={menuLayout} lang={i18n.resolvedLanguage ?? i18n.language} background={background} renderBlock={render}
      renderWidget={menuWidget} onAction={act} onCustom={custom} mediaUrl={media} playerName={user.name} sound={live} playBusy={busy} winControls={winBtns}>
      {statusBox}
      {busy && !mlProgress && <div className="mle-progress-fallback">{widget({ id: 'mle-progress', kind: 'progress', x: 0, y: 0, scale: 1, opacity: 1 })}</div>}
    </MenuLayoutView>
    : <LayoutCanvas layout={lay.layout} editing={false} selected={null} onSelect={() => {}} onMove={() => {}} onPatch={() => {}}
      render={render} onCustom={custom} background={background} playerName={user.name} sound={live} winControls={winBtns}
      mediaUrl={media}>{statusBox}</LayoutCanvas>}
    {showNews && <div className="lp-modal" onClick={() => setShowNews(false)}>
      <div className="lp-modal-box mle-news-modal" role="dialog" aria-modal onClick={e => e.stopPropagation()}>
        <NewsBlock items={news} full />
        <div className="lp-row lp-end"><button className="primary" autoFocus onClick={() => setShowNews(false)}>{t('update.close')}</button></div>
      </div></div>}
    {/* Parámetros: ventana flotante encima del menú (Juego, Teclas, Launcher, Cuenta, Sonido, Diagnóstico). */}
    {screen !== 'home' && <Params initial={TAB_OF[screen]} onClose={home} user={user} features={f} version={pack.packVersion}
      sound={sound} onSound={setSound} audible={audible} onLogout={logout} />}
  </div></>;
}
