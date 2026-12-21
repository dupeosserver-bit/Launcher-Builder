// Exportar (diseño Concept): a la izquierda Guardar/Probar, el formato y los avisos con «Ir al paso N»;
// a la derecha Publicar actualización. Exportar, Probar y Publicar se bloquean mientras haya avisos.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { b, type StepProps } from '../api';
import { Help } from '@lp/ui';
import { CommunitySubmit } from '../components/CommunitySubmit';
import { visibleSteps, validateStep, type StepId } from '../../shared/wizard';
import { bumpPatch, defaultUpdateUrl } from '../../shared/draft';

type Format = 'exportExe' | 'mrpack' | 'curseforge';
const FORMATS: { id: Format; ext: string; text: string }[] = [
  { id: 'exportExe', ext: '.exe', text: 'export.fmtExe' }, { id: 'mrpack', ext: '.mrpack', text: 'export.fmtMrpack' },
  { id: 'curseforge', ext: '.zip', text: 'export.fmtZip' }];

export function Export({ id, draft, set, goTo, save: saveState }: StepProps) {
  const [sending, setSending] = useState(false);   // «Enviar a la Comunidad»
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null); const [res, setRes] = useState<any>(null); const [p, setP] = useState<any>(null);
  const [pub, setPub] = useState<any>(null); const [fmt, setFmt] = useState<Format>('exportExe');
  useEffect(() => { b.onProgress(setP); }, []);
  // Sin Client ID de Azure o sin Supabase, el jugador no puede iniciar sesión así: el detalle técnico se dice aquí, no en el launcher.
  const [auth, setAuth] = useState<{ ms: boolean; sb: boolean } | null>(null);
  // Mi servidor (VPS) de Ajustes → Conexiones: si está, «Publicar» puede subir ahí en vez de dejar una carpeta para GitHub.
  const [vps, setVps] = useState<{ url: string; set: boolean } | null>(null);
  useEffect(() => { b.getSettings().then((s: any) => { setVps(s?.vps ?? null); if (s?.edition?.id !== 'amigos') setAuth({ ms: !!s?.msClientId, sb: !!(s?.supabaseUrl && s?.supabaseAnonKey) }); }); }, []);
  const vpsUrl = vps?.url ? `${vps.url.replace(/\/+$/, '')}/${draft.id}/manifest.json` : null;
  const onVps = !!vpsUrl && draft.updateUrl === vpsUrl;
  const [target, setTarget] = useState<'vps' | 'other' | null>(null);
  // Un .exe sin URL nunca se actualiza: con VPS y sin URL, se pone la del VPS antes de exportar.
  useEffect(() => { const d = target === null ? defaultUpdateUrl(draft, vpsUrl) : null; if (d) set(d); }, [vpsUrl]);
  const dest = target ?? (onVps ? 'vps' : 'other');
  const pickTarget = (x: 'vps' | 'other') => {
    setTarget(x);
    if (x === 'vps' && vpsUrl) set({ ...draft, updateUrl: vpsUrl });
    if (x === 'other' && onVps) set({ ...draft, updateUrl: null });
  };
  const errText = (e: string) => { const k = e.split(':')[0]; return i18n.exists(k) ? t(k) : e; };
  const steps = visibleSteps(draft);
  const problems: { step: StepId; n: number; text: string }[] = steps.flatMap((s, n) =>
    validateStep(s, draft).map(e => ({ step: s, n: n + 1, text: t(e, { count: draft.mods.length }) })));
  const run = async (what: Format | 'test') => {
    setBusy(what); setRes(null);
    const r = what === 'mrpack' || what === 'curseforge' ? await b.exportPack(id, what) : await b[what](id);
    setBusy(null); setP(null); if (r) setRes(r);
  };
  const publish = async () => {
    setBusy('publish'); setRes(null); setPub(null); const r = await b.publish(id); setBusy(null);
    if (!r) return; if (r.error) return setRes(r); set(r.draft); setPub(r);
  };
  const off = !!busy || problems.length > 0;
  // 0.2.37: «Abrir en Mexicanland Launcher» (solo si está instalado): exporta un .mrpack y se lo pasa al launcher.
  const [mxl, setMxl] = useState<{ found: boolean; version?: string } | null>(null);
  const [mxlMsg, setMxlMsg] = useState<{ ok?: boolean; text: string } | null>(null); const [mxlBusy, setMxlBusy] = useState(false);
  useEffect(() => { b.mxlStatus().then((r: any) => !r?.error && setMxl(r)); }, []);
  const openMxl = async () => {
    setMxlBusy(true); setMxlMsg(null); const r = await b.mxlOpen(id); setMxlBusy(false); setP(null);
    setMxlMsg(r?.error ? { text: i18n.exists(r.error) ? t(r.error) : r.error } : { ok: true, text: t('mxl.opened') + (r?.warnings?.length ? ` ${t('mxl.someWarnings', { count: r.warnings.length })}` : '') });
  };
  // Mismo estado de guardado que la columna de pasos (se guarda solo; el botón lo hace al momento).
  const dirty = saveState?.dirty ?? true;
  const save = async () => { setBusy('save'); await saveState?.now(); setBusy(null); };
  const loader = draft.loader.type === 'vanilla' ? 'Vanilla' : `${draft.loader.type} ${'version' in draft.loader ? draft.loader.version : ''}`;
  const cur = FORMATS.find(f => f.id === fmt)!;

  return <div className="exp">
    <p className="muted exp-sum">{draft.name} v{draft.packVersion} · {loader} · Minecraft {draft.minecraft || '—'} · {t('export.mods', { count: draft.mods.length })}</p>
    {/* Inicio con Microsoft limitado: el .exe salió sin el botón de Microsoft porque este creador no tiene permiso. */}
    {((res as any)?.msBlocked || (pub as any)?.msBlocked) && <p className="notice warn">{t('export.msBlocked')}</p>}
    {auth && (!auth.ms || !auth.sb) && <p className="notice warn">{t(!auth.ms && !auth.sb ? 'txt.authBoth' : !auth.ms ? 'txt.authMs' : 'txt.authSb')}</p>}
    <section className="card exp-community"><div><b>{t('community.fromExport')}</b><small>{t(dirty ? 'community.saveFirst' : 'community.fromExportHint')}</small></div>
      <button disabled={dirty} onClick={() => setSending(true)}>{t('publish.toCommunity')}</button></section>
    {sending && <CommunitySubmit initial={id} onClose={() => setSending(false)} />}
    <div className="exp-cols">
      <div className="exp-col">
        <section className="card exp-save">
          <div><b>{saveState?.saving ? t('flujo.saving') : dirty ? t('export.unsavedTitle') : t('export.allSaved')}</b>
            <small>{saveState?.error ?? t('flujo.autoSaveHint')}</small></div>
          <button disabled={off} onClick={() => run('test')}>{busy === 'test' ? t('export.playing') : t('export.testShort')}</button>
          <button className="primary" disabled={!!busy || !dirty || !!saveState?.saving} onClick={save}>{busy === 'save' || saveState?.saving ? t('export.saving') : t('export.save')}</button>
        </section>

        <section className="card">
          <h2>{t('export.formatTitle')}</h2>
          <div className="exp-fmts" role="radiogroup" aria-label={t('export.formatTitle')}>
            {FORMATS.map(f => <button key={f.id} role="radio" aria-checked={fmt === f.id} className={`exp-fmt${fmt === f.id ? ' on' : ''}`} onClick={() => setFmt(f.id)}>
              {f.id === 'exportExe' && <span className="chip published"><i />{t('export.recommended')}</span>}
              <b>{f.ext}</b><small>{t(f.text)}</small>
            </button>)}
          </div>
          <button className="primary exp-go" disabled={off} onClick={() => run(fmt)}>
            {busy === fmt ? t('export.exporting') : t('export.exportAs', { ext: cur.ext })}</button>
          {fmt !== 'exportExe' && <small className="muted">{t('export.overridesNote')}</small>}
          {fmt === 'exportExe' && !draft.updateUrl && <small className="errors">{t('export.noUpdateUrl')}</small>}
        </section>

        {mxl?.found && <section className="card exp-mxl">
          <div><b>{t('mxl.openTitle')}</b><small>{t('mxl.openHint')}</small></div>
          <button disabled={off || mxlBusy} onClick={openMxl}>{mxlBusy ? t('mxl.opening') : t('mxl.open')}</button>
          {mxlMsg && <p className={mxlMsg.ok ? 'notice' : 'errors'} role="status">{mxlMsg.text}</p>}
        </section>}

        {problems.length > 0 && <section className="card">
          <h2>{t('export.checkTitle')}<span className="chip unpublished">{t('export.warnCount', { count: problems.length })}</span></h2>
          {problems.map(pr => <div key={pr.step + pr.text} className="exp-prob"><i aria-hidden />
            <span><b>{t(`steps.${pr.step}`)}:</b> {pr.text}</span>
            {goTo && <button className="link" onClick={() => goTo(pr.step)}>{t('export.goStep', { n: pr.n })}</button>}
          </div>)}
        </section>}
      </div>

      <section className="card exp-pub">
        <h2>{t('export.publishTitle')}</h2>
        <small>{t('export.publishText')}</small>
        <div className="exp-ver"><span>v{draft.packVersion}</span><small>→</small><span className="next">v{bumpPatch(draft.packVersion)}</span></div>
        <div className="lp-seg exp-dest" role="radiogroup" aria-label={t('vps.dest')}>
          <button role="radio" aria-checked={dest === 'vps'} className={dest === 'vps' ? 'on' : ''} disabled={!vpsUrl} title={vpsUrl ? undefined : t('vps.notSet')} onClick={() => pickTarget('vps')}>{t('vps.destVps')}</button>
          <button role="radio" aria-checked={dest === 'other'} className={dest === 'other' ? 'on' : ''} onClick={() => pickTarget('other')}>{t('vps.destOther')}</button>
        </div>
        {!vpsUrl && <small className="muted">{t('vps.notSet')} <button className="link" onClick={() => window.dispatchEvent(new Event('lp:open-settings'))}>{t('explore.goSettings')}</button></small>}
        {dest === 'vps' && vpsUrl ? <>
          <label>{t('export.whereUpload')}<input value={vpsUrl} readOnly /></label>
          {!vps?.set && <small className="errors">{t('vps.err.noToken')}</small>}
        </> : <label>{t('export.whereUpload')}<input value={draft.updateUrl ?? ''}
          placeholder="https://github.com/usuario/mi-serie/releases/latest/download/manifest.json"
          onChange={e => set({ ...draft, updateUrl: e.target.value.trim() || null })} /></label>}
        <small className="muted">{t('export.updateHintShort')}</small>
        {/* 0.2.28: solo para la versión que se va a publicar (se apaga sola al publicar). */}
        <label className="check"><input type="checkbox" checked={!!draft.cleanInstall}
          onChange={e => set({ ...draft, cleanInstall: e.target.checked || undefined })} /> {t('export.cleanInstall')}</label>
        <Help text={t('export.cleanInstallHelp')} />
        <button className="exp-pub-btn" disabled={off || !draft.updateUrl} onClick={publish}>
          {busy === 'publish' ? t('export.publishing') : t('export.publishBig')}</button>
      </section>
    </div>

    {p && <p className="exp-progress">{t(`stages.${p.stage}`)} {p.label ?? ''} <progress value={p.done} max={Math.max(p.total, 1)} /></p>}
    {pub && <div className="notice">
      {pub.upload ? <p>{t('vps.done', { v: pub.draft.packVersion, uploaded: pub.upload.uploaded, skipped: pub.upload.skipped, dir: pub.dir })}</p>
        : <><p>{t('export.pubReady', { v: pub.draft.packVersion, dir: pub.dir, files: pub.files })}</p>
          <p>{t('export.pubHelp')}</p>
          {/* Ya había una carpeta «update» del creador: se usó <packId>-update para no borrarla. */}
          {pub.updateDir && !/[\\/]update$/.test(pub.updateDir) && <p>{t('export.pubOtherDir', { dir: pub.updateDir })}</p>}</>}
      <button onClick={() => b.resetPublishDir(id)}>{t('export.resetDir')}</button></div>}
    {res?.ok && <p className="notice">{res.path ? t('export.done', { path: res.path }) : t('export.closedOk')}</p>}
    {res?.warnings?.length > 0 && <div className="confirm">{res.warnings.map((w: string) => <p key={w}>{w}</p>)}</div>}
    {res?.error && <div className="errors"><p>{errText(res.error)}</p>{res.tail && <pre>{res.tail.join('\n')}</pre>}</div>}
  </div>;
}
