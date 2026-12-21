import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmDialog } from '@lp/ui';
import { b, type StepProps, type SaveState } from '../api';
import type { Draft } from '../../shared/draft';
import { visibleSteps, validateStep, progressPct, initialVisited, type StepId } from '../../shared/wizard';
import { loaderName } from './Home';
import { Brand } from '../steps/Brand'; import { GameBrand } from '../steps/GameBrand'; import { Software } from '../steps/Software'; import { Version } from '../steps/Version';
import { Mods } from '../steps/Files'; import { GameModsStep } from '../components/GameMods'; import { Packs } from '../steps/Packs'; import { Game } from '../steps/Game';
import { Ram } from '../steps/Ram'; import { Configs } from '../steps/Configs'; import { Layout } from '../steps/Layout'; import { Menu } from '../steps/Menu'; import { Style } from '../steps/Style'; import { Export } from '../steps/Export';

const isMc = (d: Draft) => (d.game ?? 'minecraft') === 'minecraft';
const VIEWS: Record<StepId, (p: StepProps) => JSX.Element> = {
  // Otros juegos: sus propios «Datos del proyecto» (sin nada del launcher de Minecraft).
  brand: p => isMc(p.draft) ? <Brand {...p} /> : <GameBrand {...p} />, style: Style, layout: Layout, software: Software, version: Version,
  // Otros juegos: su propio paso Mods (bajar, poner en el juego, quitar, jugar).
  mods: p => !isMc(p.draft) ? <GameModsStep {...p} /> : p.draft.loader.type === 'vanilla' ? <VanillaMods {...p} /> : <Mods {...p} />, packs: Packs, configs: Configs, game: Game, ram: Ram, menu: Menu, export: Export };

/** Vanilla no lleva mods: el paso sigue en la lista (el total no cambia) y lleva a Software. */
function VanillaMods({ goTo }: StepProps) {
  const { t } = useTranslation();
  return <p className="notice row wrap">{t('flujo.vanillaNoMods')} {goTo && <button onClick={() => goTo('software')}>{t('flujo.goSoftware')}</button>}</p>;
}

/** Pausa tras el último cambio antes de guardar solo. */
const AUTOSAVE_MS = 3000;

// Cada cambio se escribe en la copia de trabajo (drafts/) y se guarda solo: unos segundos después del último cambio,
// al cambiar de paso, al salir y al cerrar la app. «Guardar» y Ctrl+S lo hacen al momento.
export function Wizard({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation(); const title = (s: StepId) => t(`steps.${s}`);
  const [draft, setDraft] = useState<Draft | null>(null); const [step, setStep] = useState<StepId>('brand');
  const [errors, setErrors] = useState<string[]>([]); const [visited, setVisited] = useState<StepId[]>([]);
  const [logo, setLogo] = useState<string | null>(null); const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false); const [saveError, setSaveError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false); const [finishing, setFinishing] = useState(false);
  // Proyecto nuevo que aún no se guarda (sigue con el nombre de ejemplo y sin nada propio): el estado lo dice tal cual.
  const [saved, setSaved] = useState(true);
  const body = useRef<HTMLElement>(null); const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => { b.load(id).then((r: any) => { setDraft(r.draft); setStep(r.meta.lastStep); setFinished(!!r.meta.finished);
    setVisited(initialVisited(r.meta, visibleSteps(r.draft))); }); }, [id]);
  // Logo y estado de guardado de la columna: se refrescan con cada cambio (el logo se cambia en Datos y marca).
  useEffect(() => { b.branding(id).then((r: any) => setLogo(r?.logo ?? null)); b.isDirty(id).then(setDirty); b.isSaved(id).then((v: any) => setSaved(v === true)); }, [id, draft]);

  /** Guarda ya si hay algo sin guardar. false = no se pudo (los cambios siguen en la copia de trabajo).
   *  force: «Guardar» o Ctrl+S también guardan un proyecto nuevo que aún tiene el nombre de ejemplo. */
  const saveNow = async (force = false): Promise<boolean> => {
    clearTimeout(timer.current);
    if (!(await b.isDirty(id)) && !(force && !(await b.isSaved(id)))) { setDirty(false); return true; }
    setSaving(true); const r = await b.commit(id); setSaving(false);
    if (r?.error) { setSaveError(r.error); setDirty(true); return false; }
    setSaveError(null); setDirty(await b.isDirty(id)); setSaved(true); return true;
  };
  const saveRef = useRef(saveNow); saveRef.current = saveNow;
  useEffect(() => () => clearTimeout(timer.current), []);
  // Ctrl+S guarda en cualquier paso.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveRef.current(true); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  // Cada paso abre arriba.
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [step]);
  if (!draft) return null;
  const steps = visibleSteps(draft); const i = Math.max(steps.indexOf(step), 0); const cur = steps[i];
  const set = (d: Draft) => {
    setDraft(d); b.save(id, d); setDirty(true); setErrors([]);   // el aviso rojo se vuelve a revisar al pulsar Siguiente
    clearTimeout(timer.current); timer.current = setTimeout(() => void saveRef.current(), AUTOSAVE_MS);
  };
  const go = (to: StepId) => {
    setErrors([]); setStep(to); setVisited(v => [...new Set([...v, cur, to])]);
    void b.save(id, draft, to).then(() => saveRef.current());   // cambiar de paso también guarda
  };
  const next = () => { const e = validateStep(cur, draft); setErrors(e); if (!e.length && steps[i + 1]) go(steps[i + 1]); };
  const View = VIEWS[cur];
  // Salir: se guarda primero. Si no se pudo, los cambios se quedan en la copia de trabajo y se recuperan al volver.
  const leave = async () => {
    const ok = await saveNow();
    if (!ok && !(await confirmDialog(t('flujo.leaveUnsaved')))) return;
    onClose(); if (ok) void b.discard(id);
  };
  const pct = progressPct(i, steps.length, finished);
  // Finalizar: guarda, deja el proyecto al 100 % y vuelve a Inicio. Si quedan avisos, pregunta antes.
  const finish = async () => {
    const problems = steps.flatMap(s => validateStep(s, draft));
    if (problems.length && !(await confirmDialog(t('wizard.finishWithProblems', { count: problems.length })))) return;
    clearTimeout(timer.current);
    setFinishing(true); const r = await b.finish(id); setFinishing(false);
    if (r?.error) { setErrors([r.error]); return; }
    onClose(); void b.discard(id);
  };
  const save: SaveState = { dirty, saving, error: saveError, now: saveNow };
  const status = saving ? 'flujo.saving' : saveError ? 'flujo.saveError' : dirty ? 'wizard.unsaved' : !saved ? 'wizard.notSavedYet' : 'wizard.saved';
  // Dato corto junto a cada paso ya hecho (como en el diseño): loader, versión, nº de mods y de packs.
  const extra: Partial<Record<StepId, string>> = { software: loaderName(draft.loader.type), version: draft.minecraft,
    mods: isMc(draft) ? String(draft.mods.length) : undefined, packs: String(draft.resourcePacks.length + draft.shaderPacks.length) };
  return <div className="wizard" style={{ ['--accent' as any]: draft.launcherUi.accentColor }}>
    <nav className="steps" aria-label={t('wizard.stepsLabel')}>
      <button className="volver" onClick={leave}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>{t('nav.projects')}</button>
      <div className="wiz-proj">
        <div className="mini" style={{ width: 44, height: 44, background: logo ? '#1a0d24' : draft.launcherUi.accentColor }}>{logo ? <img src={logo} alt="" /> : draft.name.slice(0, 2).toUpperCase()}</div>
        <div><b>{draft.name || '—'}</b><span className={`chip ${dirty || saveError || !saved ? 'unpublished' : 'published'}`} role="status" title={saveError ?? undefined}><i />{t(status)}</span></div>
      </div>
      <div className="wiz-progress"><div><span>{t('home.stepOf', { n: i + 1, total: steps.length })}</span><span>{pct} %</span></div>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div></div>
      <ol className="wiz-steps">{steps.map((s, n) => {
        // Palomita solo en los pasos que ya se abrieron (o todos si terminó el asistente).
        const done = s !== cur && (finished || visited.includes(s)); const bad = done && validateStep(s, draft).length > 0;
        return <li key={s}><button className={s === cur ? 'now' : done ? (bad ? 'bad' : 'done') : ''} aria-current={s === cur ? 'step' : undefined} onClick={() => go(s)}>
          <b aria-hidden>{bad ? '!' : done ? '✓' : n + 1}</b><span>{title(s)}</span>{done && extra[s] && <em>{extra[s]}</em>}
        </button></li>;
      })}</ol>
    </nav>
    <main className="body" ref={body}>
      {/* Título y ayuda en su propia capa: se leen con cualquier fondo del Builder. */}
      <header className="step-head"><h2>{title(cur)}</h2>
        <p className="muted step-help">{isMc(draft) ? t(`help.step.${cur}`) : t(`juegos.stepHelp.${cur === 'mods' && draft.game === 'bedrock' ? 'bedrock' : cur}`)}</p></header>
      {/* Proyecto nuevo de Minecraft: se empieza por el nombre, con un atajo claro a Software (loader y versión). */}
      {cur === 'brand' && isMc(draft) && !saved && <p className="notice row wrap">{t('flujo.startHere')}
        <button onClick={() => go('software')}>{t('flujo.goSoftware')}</button></p>}
      <View id={id} draft={draft} set={set} goTo={go} save={save} />
      {errors.length > 0 && <div className="errors">{errors.map(e => <p key={e}>{t(e, { count: draft.mods.length })}</p>)}</div>}
      <div className="nav">
        <button className="wiz-save" disabled={saving || (!dirty && saved)} title={t('flujo.saveHint')} onClick={() => void saveNow(true)}>
          {saving ? t('flujo.saving') : t('common.save')}</button>
        {i > 0 && <button onClick={() => go(steps[i - 1])}>{t('wizard.back')}</button>}
        {i < steps.length - 1 && <button className="primary" onClick={next}>{t('wizard.nextTo', { step: title(steps[i + 1]) })}</button>}
        {i === steps.length - 1 && <button className="primary" disabled={finishing} onClick={finish}>{finishing ? t('export.saving') : t('wizard.finish')}</button>}
      </div>
    </main>
  </div>;
}
