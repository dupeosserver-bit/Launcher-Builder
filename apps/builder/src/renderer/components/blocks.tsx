// Dibujo de los elementos del diseño en el Builder (vista previa y editor): botones integrados del menú y de la
// pantalla de entrada, y los bloques con datos de muestra. También los editores de «Requisitos» y «Redes».
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { youtubeThumb } from '@lp/core/src/pack/youtube';
import { AudioPreview, DiscordBlock, GalleryBlock, MascotBlock, NewsBlock, ProgressBlock, REQ_OS, RequirementsBlock, ServerBlock, SocialsBlock, TextBlock, useMenuItem } from '@lp/ui';
import { ICONS, serverAddresses, serverOf, type IconId, type LayoutItem } from '@lp/core/src/layout/layout';
import { b } from '../api';
import { REQ_ROWS } from '@lp/core/src/pack/schema';
import type { Draft } from '../../shared/draft';

export type Img = { logo?: string; background?: string; mascot?: string };
export const mediaUrlFor = (id: string) => (src: string) => src.startsWith('pack:') ? `lp-asset://${id}/${src.slice(5)}` : '';

// Estado real de los servidores del diseño (como en Inicio): se vuelve a preguntar cada 30 s, como en el launcher.
const srvCache = new Map<string, { at: number; v: { online: boolean; players?: number; max?: number } }>();
function useServerStatus(addresses: string[]) {
  const [, tick] = useState(0);
  const key = addresses.join('|');
  useEffect(() => {
    let live = true;
    const ask = () => { for (const a of addresses) {
      const c = srvCache.get(a); if (c && Date.now() - c.at < 29_000) continue;
      srvCache.set(a, { at: Date.now(), v: c?.v ?? (null as any) });
      b.serverStatus(a).then((r: any) => { srvCache.set(a, { at: Date.now(), v: r?.error ? { online: false } : r }); if (live) tick(n => n + 1); });
    } };
    ask(); const iv = setInterval(ask, 30_000);
    return () => { live = false; clearInterval(iv); };
  }, [key]);
  return (a: string | undefined) => a ? srvCache.get(a)?.v ?? null : null;
}

// ¿Hay Client ID de Microsoft? Sin él, el launcher no muestra «Iniciar sesión con Microsoft» (y el diseño tampoco).
let msCache: boolean | null = null;
function usePremiumOn() {
  const [on, setOn] = useState<boolean>(msCache ?? true);
  useEffect(() => { b.getSettings().then((r: any) => { msCache = !!r?.msClientId; setOn(msCache); }).catch(() => {}); }, []);
  return on;
}

/** render() del lienzo: los integrados con el MISMO dibujo que el launcher (MenuItem de @lp/ui), con «Steve»; los bloques
 *  con datos de muestra; el servidor, con su estado real. */
export function useBlockRender(id: string, draft: Draft, img: Img, extraLayouts: { items: LayoutItem[] }[] = []) {
  const { i18n } = useTranslation();
  const ui = draft.launcherUi; const f = ui.features; const media = mediaUrlFor(id);
  const status = useServerStatus(serverAddresses([ui.layout, ui.loginLayout, ...(extraLayouts as any[])], ui.server));
  const premiumOn = usePremiumOn();
  // Sin bloque «Descarga» visible en el menú, la descarga sale dentro de JUGAR: se marca con una raya de muestra.
  const main = (extraLayouts[0] ?? ui.layout) as { items: LayoutItem[] } | undefined;
  const progressBlock = !!main?.items.some(i => i.kind === 'progress' && !i.hidden);
  const builtin = useMenuItem({ logoUrl: img.logo, title: ui.title || draft.name, playerName: 'Steve', features: f,
    tier: { canChoose: draft.performance.playerCanChoose, value: draft.performance.defaultTier ?? 'medium' },
    play: { hint: !progressBlock },
    login: { premiumOn, languages: ui.login?.languages !== false, lang: i18n.resolvedLanguage ?? i18n.language, keep: true } });
  return (it: LayoutItem) => {
    const own = builtin(it); if (own !== undefined) return own;
    switch (it.kind) {
      // Bloques con datos
      case 'news': return <NewsBlock items={draft.news.filter(n => !n.hidden)} />;
      case 'server': { const a = serverOf(it, ui.server); return <ServerBlock address={a} status={status(a)} />; }
      case 'requirements': return <RequirementsBlock req={ui.requirements ?? {}} />;
      case 'socials': return <SocialsBlock links={ui.socials ?? []} vertical={it.vertical} />;
      case 'discord': return <DiscordBlock members={ui.login?.discordInvite ? 30057 : null} />;
      case 'progress': return <ProgressBlock done={42} total={100} />;
      case 'mascot': return <MascotBlock url={img.mascot} />;
      case 'text': return <TextBlock body={it.body} />;
      case 'gallery': return <GalleryBlock urls={(it.srcs ?? []).map(media).filter(Boolean)} />;
      // Música / Reproductor y bocina sola: lo mismo que verá el jugador.
      case 'music': case 'volume': return <AudioPreview kind={it.kind} ui={ui} layouts={extraLayouts} thumb={youtubeThumb} />;
      default: return null;
    }
  };
}

/** Requisitos del sistema por sistema operativo: mínimos (30 FPS) y recomendados (60 FPS). */
export function RequirementsEditor({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const ui = draft.launcherUi; const req = ui.requirements ?? {};
  const put = (r: typeof req) => set({ ...draft, launcherUi: { ...ui, requirements: r } });
  return <section className="blk-editor">
    <h3>{t('w.requirements')}</h3>
    <div className="row wrap">{REQ_OS.map(o => <label key={o} className="check"><input type="checkbox" checked={!!req[o]}
      onChange={() => { const n = { ...req }; if (n[o]) delete n[o]; else n[o] = { min: {}, rec: {} }; put(n); }} /> {t(`w.os.${o}`)}</label>)}</div>
    {REQ_OS.filter(o => req[o]).map(o => <table key={o} className="blk-req"><caption>{t(`w.os.${o}`)}</caption>
      <thead><tr><th /><th>{t('w.min')}</th><th>{t('w.rec')}</th></tr></thead>
      <tbody>{REQ_ROWS.map(r => <tr key={r}><th scope="row">{t(`w.row.${r}`)}</th>
        {(['min', 'rec'] as const).map(side => <td key={side}><input maxLength={160} value={req[o]![side][r] ?? ''} aria-label={`${t(`w.row.${r}`)} · ${t(`w.${side}`)}`}
          onChange={e => put({ ...req, [o]: { ...req[o]!, [side]: { ...req[o]![side], [r]: e.target.value || undefined } } })} /></td>)}</tr>)}</tbody>
    </table>)}
  </section>;
}

/** Redes de la serie: ícono + enlace https (máximo 10). */
export function SocialsEditor({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const ui = draft.launcherUi; const list = ui.socials ?? [];
  const put = (l: typeof list) => set({ ...draft, launcherUi: { ...ui, socials: l } });
  return <section className="blk-editor">
    <h3>{t('w.socials')}</h3>
    {list.map((s, i) => <div key={i} className="row blk-social">
      <select value={s.icon} aria-label={t('w.socials')} onChange={e => put(list.map((x, j) => j === i ? { ...x, icon: e.target.value as IconId } : x))}>
        {ICONS.filter(k => k !== 'folder').map(k => <option key={k} value={k}>{k}</option>)}</select>
      <input value={s.url} maxLength={500} placeholder="https://" aria-invalid={!/^https:\/\/\S+$/.test(s.url)}
        onChange={e => put(list.map((x, j) => j === i ? { ...x, url: e.target.value.trim() } : x))} />
      <button aria-label={t('common.remove')} onClick={() => put(list.filter((_, j) => j !== i))}>×</button></div>)}
    <button disabled={list.length >= 10} onClick={() => put([...list, { icon: 'web', url: 'https://' }])}>+ {t('layout.addButton')}</button>
  </section>;
}
