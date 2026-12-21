// Editor del proyecto completo en el celular: lo mismo que los pasos del Builder que no necesitan la PC.
// Mods/packs se agregan como referencias de Modrinth (la PC los descarga al probar o exportar); los subidos como archivo
// en la PC se ven y se pueden quitar, no agregar. Probar, sacar el .exe y Publicar siguen siendo «Solo en PC».
// Proyectos de otros juegos (Bedrock, ARK, 7 Days…): sus mods guardados se ven y se quitan aquí; se agregan en Explorar.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { applyTemplate, TEMPLATES, FONTS } from '../../../packages/core/src/pack/style';
import type { PackFile } from '../../../packages/core/src/pack/schema';
import { addedMap, alreadyAdded } from '../../../packages/core/src/mods/alreadyAdded';
import { readGameMods, refKey, removeGameMod } from '../../../packages/core/src/cloud/gameModRefs';
import { recommendRamMb, type Draft } from '../../builder/src/shared/draft';
import { fileUrl, filesOf, loadDraft, saveGameMods, saveProject, sb, uploadBranding, type Project } from './cloud';
import { loaderTooOld } from '../../../packages/core/src/versions/recommend';
import { useLoadMore } from '@lp/ui';
import { loaderVersions, mcReleases, modrinthEntry, searchModrinth, type Hit, type Kind } from './sources';
import { MenuEditor, measureMedia } from './MenuEditor';
import { gameName, gameOf, isMinecraftJava, SOURCE_NAME } from './games';
import { GameNote } from './Explore';
import { useModrinthLinks } from './installed';
import { errText } from './i18n';

const FIELD = { mods: 'mods', resourcepacks: 'resourcePacks', shaderpacks: 'shaderPacks' } as const;
type Loader = 'vanilla' | 'fabric' | 'forge' | 'neoforge';
const LOADER_NAME: Record<Loader, string> = { vanilla: 'Vanilla', fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge' };

function Section({ title, hint, open, onToggle, children }: { title: string; hint?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return <section className={`sec${open ? ' open' : ''}`}>
    <button className="sec-head" aria-expanded={open} onClick={onToggle}><span><b>{title}</b>{hint && <small>{hint}</small>}</span><i aria-hidden>{open ? '−' : '+'}</i></button>
    {open && <div className="sec-body">{children}</div>}
  </section>;
}
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return <label className="sw"><span>{label}</span><input type="checkbox" role="switch" checked={on} onChange={e => onChange(e.target.checked)} /></label>;
}

/**
 * Proyecto que la PC todavía no subió completo (formato viejo): editarlo «todo» desde un borrador vacío borraría sus mods
 * al sincronizar. Hasta que el Builder de la PC lo suba, solo se cambian nombre, versión y color, como antes.
 */
function LegacyEditor({ p, onDone }: { p: Project; onDone: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(p.name); const [ver, setVer] = useState(p.pack_version);
  const [color, setColor] = useState<string>(p.data?.launcherUi?.accentColor ?? '#e11d48'); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const save = async () => {
    setBusy(true); const data = { ...p.data, name, packVersion: ver, launcherUi: { ...(p.data?.launcherUi ?? {}), accentColor: color } };
    const r = await sb.from('projects').update({ name, pack_version: ver, data, device: 'celular', updated_at: new Date().toISOString() }).eq('id', p.id);
    setBusy(false); if (r.error) setMsg(r.error.message); else onDone();
  };
  return <section className="page"><button className="back" onClick={onDone}>‹ {t('m.home.title')}</button><h1>{p.name}</h1>
    <div className="pc-only"><b>{t('m.editor.legacyTitle')}</b><small>{t('m.editor.legacyText')}</small></div>
    <label>{t('m.editor.name')}<input value={name} onChange={e => setName(e.target.value)} /></label>
    <label>{t('m.editor.packVersion')}<input value={ver} inputMode="decimal" onChange={e => setVer(e.target.value)} /></label>
    <label>{t('m.editor.accent')}<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
    {msg && <p className="error">{msg}</p>}
    <button className="primary" disabled={busy || !name.trim()} onClick={save}>{busy ? t('m.editor.saving') : t('m.editor.save')}</button>
  </section>;
}

export function Editor({ p, onDone }: { p: Project; onDone: () => void }) {
  // Creado en el celular (aún sin PC) o ya subido completo por la PC: editor completo.
  const full = (p.data?.v >= 2 && p.data?.draft) || p.device === 'celular' && !p.data?.mods;
  return full ? <FullEditor p={p} onDone={onDone} /> : <LegacyEditor p={p} onDone={onDone} />;
}

function FullEditor({ p: initial, onDone }: { p: Project; onDone: () => void }) {
  const { t } = useTranslation();
  const [p, setP] = useState(initial);
  const [d, setD] = useState<Draft>(() => loadDraft(initial));
  const [files, setFiles] = useState(() => filesOf(initial));
  const [open, setOpen] = useState<string>('data'); const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (next: Draft) => { setD(next); setDirty(true); setMsg(null); };
  const ui = d.launcherUi; const setUi = (patch: Partial<Draft['launcherUi']>) => set({ ...d, launcherUi: { ...ui, ...patch } });
  const toggle = (id: string) => setOpen(o => o === id ? '' : id);
  const game = p.game || (d as { game?: string }).game; const java = isMinecraftJava(game);

  const save = async () => {
    setBusy('save');
    try { const np = await saveProject(p, d, files); setP(np); setDirty(false); setMsg({ ok: true, text: t('m.editor.saved') }); }
    catch (e) { setMsg({ ok: false, text: errText(e) }); }
    setBusy('');
  };
  const back = () => { if (!dirty || confirm(t('m.editor.leave'))) onDone(); };

  // Sube un archivo y lo pone en su lugar (logo, fondo, música…).
  const uploadRel = async (file: File, folder: string): Promise<string | null> => {
    setBusy('upload');
    try { const { rel, entry } = await uploadBranding(p, file, folder); setFiles(f => ({ ...f, [rel]: entry })); return rel; }
    catch (e) { setMsg({ ok: false, text: errText(e) }); return null; }
    finally { setBusy(''); }
  };
  const upload = async (file: File | undefined, folder: string, apply: (rel: string) => void) => {
    if (!file) return; const rel = await uploadRel(file, folder); if (rel) apply(rel);
  };
  // Fondo nuevo: se mide antes de subir («Automático» elige Llenar o Completa según su forma).
  const pickBackground = async (file: File | undefined) => {
    if (!file) return;
    const local = URL.createObjectURL(file); const size = await measureMedia(local, file.type.startsWith('video/')); URL.revokeObjectURL(local);
    const rel = await uploadRel(file, ''); if (rel) setUi({ background: rel, ...(size ? { bgSize: size } : {}) } as Partial<Draft['launcherUi']>);
  };
  const MEDIA = { logo: t('m.editor.logo'), background: t('m.editor.background'), icon: t('m.editor.icon'), mascot: t('m.editor.mascot') };

  return <section className="page editor">
    {/* Barra fija arriba: guardar sin tapar el lienzo ni la barra de abajo. */}
    <div className="ed-bar">
      <button className="back" onClick={back}>‹ {t('m.editor.back')}</button>
      {dirty || busy === 'save' ? <button className="primary" disabled={!!busy || !d.name.trim()} onClick={save}>{busy === 'save' ? t('m.editor.saving') : t('m.editor.save')}</button>
        : <span className="ed-saved" role="status">✓ {t('m.editor.allSaved')}</span>}
    </div>
    <h1>{d.name || 'Launcher'}</h1>
    <p className="muted">v{d.packVersion} · {java ? `${d.minecraft ? `Minecraft ${d.minecraft}` : t('m.explore.noVersion')} · ${LOADER_NAME[d.loader.type as Loader]}` : gameName(game)}</p>
    {msg && <p className={msg.ok ? 'ok' : 'error'} role="status">{msg.text}</p>}

    <Section title={t('m.editor.data')} hint={t('m.editor.dataHint')} open={open === 'data'} onToggle={() => toggle('data')}>
      <label>{t('m.editor.name')}<input value={d.name} maxLength={80} onChange={e => set({ ...d, name: e.target.value })} /></label>
      <label>{t('m.editor.packVersion')}<input value={d.packVersion} inputMode="decimal" onChange={e => set({ ...d, packVersion: e.target.value })} /></label>
      <label>{t('m.editor.windowTitle')}<input value={ui.title ?? ''} placeholder={d.name} onChange={e => setUi({ title: e.target.value || undefined })} /></label>
      {java && <label>{t('m.editor.server')}<input value={ui.server ?? ''} placeholder="play.miserie.com" autoCapitalize="none" onChange={e => setUi({ server: e.target.value.trim() || undefined })} /></label>}
      <label>{t('m.editor.discord')}<input value={ui.login?.discordInvite ?? ''} placeholder={t('m.editor.discordPh')} autoCapitalize="none"
        onChange={e => setUi({ login: { ...ui.login, discordInvite: e.target.value.trim() || undefined } as Draft['launcherUi']['login'] })} /></label>
    </Section>

    {java ? <>
      <Section title={t('m.editor.version')} hint={t('m.editor.versionHint')} open={open === 'version'} onToggle={() => toggle('version')}>
        <VersionPicker d={d} set={set} />
      </Section>
      <Section title="RAM" hint={`${(d.memory.maxMb / 1024).toFixed(1)} GB`} open={open === 'ram'} onToggle={() => toggle('ram')}>
        <RamPicker d={d} set={set} />
      </Section>
      {(['mods', 'resourcepacks', 'shaderpacks'] as Kind[]).map(k => <Section key={k} title={t(`m.kinds.${k}`)} hint={`${(d[FIELD[k]] as PackFile[]).length}`}
        open={open === k} onToggle={() => toggle(k)}>
        <FileList kind={k} d={d} set={set} />
      </Section>)}
    </> : <Section title={t('m.kinds.mods')} hint={`${readGameMods(p.data).length}`} open={open === 'gamemods'} onToggle={() => toggle('gamemods')}>
      <GameModList p={p} onSaved={setP} />
    </Section>}

    <Section title={t('m.editor.media')} hint={t('m.editor.mediaHint')} open={open === 'media'} onToggle={() => toggle('media')}>
      {(['logo', 'background', 'icon', 'mascot'] as const).map(k => <MediaRow key={k} p={p} label={MEDIA[k]}
        rel={ui[k]} accept={k === 'background' ? 'image/*,video/mp4,video/webm' : 'image/*'} busy={!!busy}
        onPick={f => k === 'background' ? pickBackground(f) : upload(f, '', rel => setUi({ [k]: rel } as Partial<Draft['launcherUi']>))}
        onClear={() => setUi({ [k]: undefined } as Partial<Draft['launcherUi']>)} />)}
      <h3>{t('m.editor.music', { n: ui.music.tracks.length })}</h3>
      {ui.music.tracks.map(tr => <div key={tr} className="row-card static"><span className="grow"><b>{tr.split('/').pop()}</b></span>
        <button className="link" onClick={() => setUi({ music: { ...ui.music, tracks: ui.music.tracks.filter(x => x !== tr) } })}>{t('m.common.remove')}</button></div>)}
      {ui.music.tracks.length < 10 && <label className="file-btn">{t('m.editor.addSong')}<input type="file" accept="audio/mpeg,audio/ogg,.mp3,.ogg" disabled={!!busy}
        onChange={e => upload(e.target.files?.[0], 'music', rel => setUi({ music: { ...ui.music, tracks: [...ui.music.tracks, rel] } }))} /></label>}
      <label>{t('m.editor.volume', { n: ui.music.volume })}<input type="range" min={0} max={100} value={ui.music.volume} onChange={e => setUi({ music: { ...ui.music, volume: Number(e.target.value) } })} /></label>
      <Switch label={t('m.editor.autoplay')} on={ui.music.autoplay} onChange={v => setUi({ music: { ...ui.music, autoplay: v } })} />
      <Switch label={t('m.editor.shuffle')} on={ui.music.shuffle} onChange={v => setUi({ music: { ...ui.music, shuffle: v } })} />
      <Switch label={t('m.editor.bgSound')} on={!!ui.bgSound} onChange={v => setUi({ bgSound: v })} />
    </Section>

    <Section title={t('m.editor.style')} hint={t('m.editor.styleHint')} open={open === 'style'} onToggle={() => toggle('style')}>
      <StyleEditor d={d} setUi={setUi} />
    </Section>

    <Section title={t('m.editor.menu')} hint={t('m.editor.menuHint')} open={open === 'menu'} onToggle={() => toggle('menu')}>
      <MenuEditor p={p} d={d} set={set} upload={uploadRel} />
    </Section>

    <Section title={t('m.editor.features')} hint={t('m.editor.featuresHint')} open={open === 'features'} onToggle={() => toggle('features')}>
      {(['keybinds', 'skin', 'ram', 'options', 'variables'] as const).map(k =>
        <Switch key={k} label={t(`m.editor.feat.${k}`)} on={ui.features[k]} onChange={v => setUi({ features: { ...ui.features, [k]: v } })} />)}
      <Switch label={t('m.editor.playerQuality')} on={d.performance.playerCanChoose} onChange={v => set({ ...d, performance: { ...d.performance, playerCanChoose: v } })} />
      <label>{t('m.editor.defaultQuality')}<select value={d.performance.defaultTier ?? ''} onChange={e => set({ ...d, performance: { ...d.performance, defaultTier: (e.target.value || null) as Draft['performance']['defaultTier'] } })}>
        {(['', 'low', 'medium', 'high'] as const).map(v => <option key={v} value={v}>{t(`m.editor.tier.${v || 'auto'}`)}</option>)}</select></label>
      <label>{t('m.editor.afterLaunch')}<select value={ui.afterLaunch} onChange={e => setUi({ afterLaunch: e.target.value as Draft['launcherUi']['afterLaunch'] })}>
        {(['keep', 'minimize', 'close'] as const).map(v => <option key={v} value={v}>{t(`m.editor.after.${v}`)}</option>)}</select></label>
    </Section>

    <div className="pc-only"><b>{t('m.games.pcOnlyTitle')}</b><small>{java ? t('m.editor.pcOnly') : t('m.editor.pcOnlyGame')}</small></div>
  </section>;
}

function VersionPicker({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const [mcs, setMcs] = useState<string[]>([]); const [lv, setLv] = useState<{ version: string; recommended: boolean }[]>([]); const [err, setErr] = useState('');
  useEffect(() => { mcReleases().then(setMcs).catch(() => setErr(t('m.editor.noVersions'))); }, []);
  const type = d.loader.type as Loader;
  useEffect(() => { setLv([]); if (type === 'vanilla' || !d.minecraft) return;
    loaderVersions(type, d.minecraft).then(list => { setLv(list);
      // Si la versión del loader no sirve para esta versión de Minecraft, se pone la recomendada.
      if (!list.some(v => v.version === (d.loader as { version?: string }).version)) { const rec = list.find(v => v.recommended) ?? list[0]; set({ ...d, loader: { type, version: rec?.version ?? '' } }); }
    }).catch(() => setErr(t('m.editor.noLoaderVersions'))); }, [type, d.minecraft]);
  const lver = (d.loader as { version?: string }).version ?? '';
  return <>
    <label>Minecraft<select value={d.minecraft} onChange={e => set({ ...d, minecraft: e.target.value })}>
      <option value="">{t('m.editor.pickVersion')}</option>{(mcs.length ? mcs : d.minecraft ? [d.minecraft] : []).map(v => <option key={v}>{v}</option>)}</select></label>
    <div className="seg" role="radiogroup" aria-label="Loader">
      {(['vanilla', 'fabric', 'forge', 'neoforge'] as Loader[]).map(l => <button key={l} role="radio" aria-checked={type === l} className={type === l ? 'on' : ''}
        onClick={() => set({ ...d, loader: l === 'vanilla' ? { type: 'vanilla' } : { type: l, version: '' } })}>{LOADER_NAME[l]}</button>)}
    </div>
    {type !== 'vanilla' && <label>{t('m.editor.loaderVersion', { loader: LOADER_NAME[type] })}<select value={lver} onChange={e => set({ ...d, loader: { type, version: e.target.value } })}>
      {lv.length ? lv.map(v => <option key={v.version} value={v.version}>{v.version}{v.recommended ? ` (${t('m.editor.recommended')})` : ''}</option>) : <option value={lver}>{lver || t('m.common.loading')}</option>}
    </select></label>}
    {type !== 'vanilla' && d.minecraft && loaderTooOld(type, d.minecraft) && <p className="error" role="status">
      {type === 'neoforge' ? t('m.editor.neoforgeOld') : t('m.editor.fabricOld')}</p>}
    {err && <p className="error">{err}</p>}
    <small className="muted">{t('m.editor.versionWarn')}</small>
  </>;
}

function RamPicker({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  const { t, i18n } = useTranslation();
  const rec = recommendRamMb(d.mods.length);
  const gb = (mb: number) => `${(mb / 1024).toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`;
  return <>
    <label>{t('m.editor.ramMax', { gb: gb(d.memory.maxMb) })}<input type="range" min={1024} max={16384} step={512} value={d.memory.maxMb}
      onChange={e => { const max = Number(e.target.value); set({ ...d, memory: { maxMb: max, minMb: Math.min(d.memory.minMb, max) } }); }} /></label>
    <label>{t('m.editor.ramMin', { gb: gb(d.memory.minMb) })}<input type="range" min={512} max={d.memory.maxMb} step={512} value={d.memory.minMb}
      onChange={e => set({ ...d, memory: { ...d.memory, minMb: Number(e.target.value) } })} /></label>
    <button onClick={() => set({ ...d, memory: { minMb: Math.min(2048, rec), maxMb: rec } })}>{t('m.editor.ramRec', { gb: gb(rec), count: d.mods.length })}</button>
  </>;
}

/** Mods / resource packs / shaders: lista (con quitar) y búsqueda en Modrinth para agregar como referencia. */
function FileList({ kind, d, set }: { kind: Kind; d: Draft; set: (d: Draft) => void }) {
  const { t } = useTranslation();
  const field = FIELD[kind]; const list = d[field] as PackFile[];
  const [q, setQ] = useState(''); const [hits, setHits] = useState<Hit[]>([]); const [adding, setAdding] = useState(''); const [err, setErr] = useState('');
  const [searching, setSearching] = useState(false);
  // También cuenta como «Ya está» el mismo mod bajado de CurseForge (ids enlazados, sha1 en Modrinth o el mismo nombre).
  const linked = useModrinthLinks(list);
  const have = useMemo(() => addedMap(linked), [linked]);
  const isIn = (h: Hit) => alreadyAdded(linked, { source: 'modrinth', id: h.id, slug: h.slug, title: h.title }, have);
  const [page, setPage] = useState(0); const [more, setMore] = useState(false); const [loading, setLoading] = useState(false); const seq = useRef(0);
  const load = (p: number) => { const n = ++seq.current; setLoading(true); setErr('');
    searchModrinth(kind, q, { mc: d.minecraft || undefined, loader: d.loader.type }, p * 20).then(r => { if (n !== seq.current) return;
      setHits(prev => { if (!p) return r.hits; const seen = new Set(prev.map(h => h.id)); return [...prev, ...r.hits.filter(h => !seen.has(h.id))]; });
      setPage(p); setMore((p + 1) * 20 < r.total && r.hits.length === 20); })
      .catch(() => { if (n === seq.current) { setErr(t('m.err.modrinth')); setMore(false); } }).finally(() => { if (n === seq.current) setLoading(false); });
  };
  const key = `${q}|${searching}|${d.minecraft}|${d.loader.type}`;
  // Búsqueda nueva: fuera los resultados viejos y «Buscando…» mientras llegan los nuevos.
  useEffect(() => { ++seq.current; setHits([]); setMore(false); setLoading(false); if (!searching) return; setLoading(true);
    const tm = setTimeout(() => load(0), q ? 350 : 0); return () => clearTimeout(tm); }, [key]);
  const sentinel = useLoadMore({ page, more, loading, onLoad: load, resetKey: key });
  const add = async (h: Hit) => {
    setAdding(h.id); setErr('');
    try { const e = await modrinthEntry(kind, h.id, d.minecraft, d.loader.type);
      if (!list.some(f => f.file === e.file) && !isIn(h)) set({ ...d, [field]: [...list, e] }); }
    catch (e) { setErr(`${h.title}: ${errText(e)}`); }
    setAdding('');
  };
  const name = (f: PackFile) => f.file.split('/').pop()!.replace(/\.(jar|zip)$/i, '');
  const kindName = t(`m.kinds.${kind}`);
  const from = (s: PackFile['source']) => s === 'embedded' ? t('m.explore.ownFile') : SOURCE_NAME[s];
  return <>
    {!list.length && <p className="muted">{t('m.editor.noneYet', { kind: kindName })}</p>}
    {list.map(f => <div key={f.file} className="row-card static">
      <span className="grow"><b>{name(f)}</b><small>{from(f.source)}</small></span>
      <button className="link" onClick={() => set({ ...d, [field]: list.filter(x => x.file !== f.file) })}>{t('m.common.remove')}</button></div>)}
    {!searching ? <button onClick={() => setSearching(true)}>{t('m.editor.addFromModrinth')}</button> : <>
      <input className="search" type="search" enterKeyHint="search" value={q} onChange={e => setQ(e.target.value)}
        placeholder={d.minecraft ? t('m.editor.searchFor', { kind: kindName, mc: d.minecraft }) : t('m.editor.search', { kind: kindName })} />
      {!d.minecraft && <small className="muted">{t('m.editor.pickVersionFirst')}</small>}
      {hits.map(h => { const inn = isIn(h);
        return <div key={h.id} className="row-card static">
          {h.icon ? <img className="mini" src={h.icon} alt="" loading="lazy" /> : <span className="mini">{h.title.slice(0, 2)}</span>}
          <span className="grow"><b>{h.title}</b>{inn && inn !== 'modrinth' && <small className="ok">{t('m.explore.isInFrom', { source: from(inn) })}</small>}<small>{h.description}</small></span>
          <button disabled={!!inn || adding === h.id} onClick={() => add(h)}>{inn ? t('m.explore.already') : adding === h.id ? '…' : t('m.explore.add')}</button></div>; })}
      {more && !loading && <div ref={sentinel} aria-hidden className="sentinel" />}
      <p className="muted" role="status" aria-live="polite">{loading ? (hits.length ? t('m.explore.loadingMore') : t('m.explore.searching')) : !more && hits.length > 0 ? t('m.explore.noMore') : ''}</p>
      <button onClick={() => { setSearching(false); setQ(''); }}>{t('m.editor.closeSearch')}</button>
    </>}
    {err && <p className="error">{err}</p>}
  </>;
}

/** Mods guardados de otro juego: ver, abrir su página y quitar. Se agregan en Explorar; la PC los baja y los pone en el juego. */
function GameModList({ p, onSaved }: { p: Project; onSaved: (p: Project) => void }) {
  const { t } = useTranslation(); const list = readGameMods(p.data); const g = gameOf(p.game);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const remove = async (k: string) => { setBusy(k); setErr('');
    try { onSaved(await saveGameMods(p, removeGameMod(list, k))); } catch (e) { setErr(errText(e)); } setBusy(''); };
  return <>
    {g && <GameNote g={g} />}
    {!list.length && <p className="muted">{t('m.editor.noGameMods')}</p>}
    {list.map(r => <div key={refKey(r)} className="row-card static">
      <span className="grow"><b>{r.title}</b><small>{SOURCE_NAME[r.source]}</small></span>
      {r.pageUrl && <a className="btn" href={r.pageUrl} target="_blank" rel="noreferrer">{t('m.editor.page')}</a>}
      <button className="link" disabled={!!busy} onClick={() => remove(refKey(r))}>{busy === refKey(r) ? '…' : t('m.common.remove')}</button></div>)}
    <small className="muted">{t('m.editor.addInExplore')}</small>
    {err && <p className="error">{err}</p>}
  </>;
}

function MediaRow({ p, label, rel, accept, busy, onPick, onClear }: { p: Project; label: string; rel?: string; accept: string; busy: boolean;
  onPick: (f: File | undefined) => void; onClear: () => void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string>(); useEffect(() => { setUrl(undefined); fileUrl(p, rel).then(setUrl); }, [rel]);
  const input = useRef<HTMLInputElement>(null);
  return <div className="media-row">
    {url ? (/\.(mp4|webm)$/i.test(rel ?? '') ? <video className="thumb" src={url} muted /> : <img className="thumb" src={url} alt="" />)
      : <span className="thumb empty">{rel ? t('m.editor.onPc') : '—'}</span>}
    <span className="grow"><b>{label}</b>{rel && <small>{rel.split('/').pop()}</small>}</span>
    <button disabled={busy} onClick={() => input.current?.click()}>{rel ? t('m.editor.change') : t('m.editor.pick')}</button>
    {rel && <button className="link" onClick={onClear}>{t('m.common.remove')}</button>}
    <input ref={input} type="file" accept={accept} hidden onChange={e => { onPick(e.target.files?.[0]); e.target.value = ''; }} />
  </div>;
}

function StyleEditor({ d, setUi }: { d: Draft; setUi: (p: Partial<Draft['launcherUi']>) => void }) {
  const { t } = useTranslation();
  const ui = d.launcherUi; const st = ui.style;
  const setSt = (patch: Partial<typeof st>) => setUi({ style: { ...st, ...patch } });
  return <>
    <h3>{t('m.editor.template')}</h3>
    <div className="chips">{TEMPLATES.map(tp => <button key={tp} onClick={() => { if (confirm(t('m.editor.useTemplate', { name: t(`m.tpl.${tp}`) }))) setUi(applyTemplate(ui as never, tp) as never); }}>{t(`m.tpl.${tp}`)}</button>)}</div>
    <div className="colors">
      <label>{t('m.editor.colMain')}<input type="color" value={ui.accentColor} onChange={e => setUi({ accentColor: e.target.value })} /></label>
      <label>{t('m.editor.colBg')}<input type="color" value={st.bg} onChange={e => setSt({ bg: e.target.value })} /></label>
      <label>{t('m.editor.colCards')}<input type="color" value={st.surface} onChange={e => setSt({ surface: e.target.value })} /></label>
      <label>{t('m.editor.colText')}<input type="color" value={st.text} onChange={e => setSt({ text: e.target.value })} /></label>
    </div>
    <label>{t('m.editor.font')}<select value={st.font} onChange={e => setSt({ font: e.target.value as typeof st.font })}>{FONTS.map(f => <option key={f}>{f}</option>)}</select></label>
    <label>{t('m.editor.titleFont')}<select value={st.titleFont} onChange={e => setSt({ titleFont: e.target.value as typeof st.titleFont })}>{FONTS.map(f => <option key={f}>{f}</option>)}</select></label>
    <label>{t('m.editor.corners')}<select value={st.radius} onChange={e => setSt({ radius: e.target.value as typeof st.radius })}>
      {(['square', 'soft', 'round'] as const).map(r => <option key={r} value={r}>{t(`m.editor.radius.${r}`)}</option>)}</select></label>
    <label>{t('m.editor.blur', { n: st.bgBlur })}<input type="range" min={0} max={24} value={st.bgBlur} onChange={e => setSt({ bgBlur: Number(e.target.value) })} /></label>
    <label>{t('m.editor.dim', { n: st.bgDim })}<input type="range" min={0} max={85} value={st.bgDim} onChange={e => setSt({ bgDim: Number(e.target.value) })} /></label>
    <label>{t('m.editor.cardOpacity', { n: st.cardOpacity })}<input type="range" min={30} max={100} value={st.cardOpacity} onChange={e => setSt({ cardOpacity: Number(e.target.value) })} /></label>
    {(['glow', 'upper', 'animations', 'vignette', 'neon', 'glass'] as const).map(k =>
      <Switch key={k} label={t(`m.editor.fx.${k}`)} on={!!st[k]} onChange={v => setSt({ [k]: v } as Partial<typeof st>)} />)}
  </>;
}
