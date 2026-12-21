import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { b, type StepProps } from '../api';

type Summary = { from: { packVersion: string; minecraft: string; loader: string }; to: { packVersion: string; minecraft: string; loader: string };
  added: string[]; removed: string[]; updated: { from: string; to: string }[]; unchanged: number;
  configs: { added: string[]; changed: string[]; onlyMine: string[] }; options: string[] };
type Plan = { token: string; file: string; summary: Summary; warnings: string[] };

/** Lista plegable del resumen (solo si tiene algo). */
function Group({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <details><summary>{title}</summary><ul className="list">{items.map(i => <li key={i}><span>{i}</span></li>)}</ul></details>;
}

/** Botón «Actualizar desde modpack…» y su ventanita: resumen de cambios → confirmar → (Deshacer). */
export function ModpackUpdate({ id, set }: StepProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false); const [p, setP] = useState<any>(null);
  const [plan, setPlan] = useState<Plan | null>(null); const [opts, setOpts] = useState({ useModpackOptions: false, dropOldConfigs: false });
  const [msg, setMsg] = useState<{ text: string; error?: boolean; undo?: string } | null>(null);
  // Si se sale del paso con la ventanita abierta, la carpeta temporal del plan no se queda en %TEMP%.
  const pending = useRef<string | null>(null);
  useEffect(() => { pending.current = plan?.token ?? null; }, [plan]);
  useEffect(() => () => { if (pending.current) void b.modpackUpdateCancel(pending.current); }, []);

  const pick = async () => {
    setMsg(null); setBusy(true); b.onProgress(setP);
    const r = await b.modpackUpdatePlan(id, t('mpu.pickTitle')); setBusy(false); setP(null);
    if (!r) return; if (r.error) return setMsg({ text: r.error, error: true });
    setOpts({ useModpackOptions: false, dropOldConfigs: false }); setPlan(r);
  };
  const cancel = () => { if (plan) void b.modpackUpdateCancel(plan.token); setPlan(null); };
  const apply = async () => {
    if (!plan) return; setBusy(true); pending.current = null;   // ya lo usa «aplicar» (que borra la carpeta al acabar)
    const r = await b.modpackUpdateApply(id, plan.token, opts); setBusy(false);
    const warnings = plan.warnings; setPlan(null);
    if (r?.error) return setMsg({ text: r.error, error: true });
    set(r.draft);
    setMsg({ text: [t('mpu.done', { version: r.draft.packVersion }), ...warnings.slice(0, 10)].join('\n'), undo: r.backup });
  };
  const undo = async (stamp: string) => {
    setBusy(true); const r = await b.modpackUpdateUndo(id, stamp); setBusy(false);
    if (r?.error) return setMsg({ text: r.error, error: true });
    set(r.draft); setMsg({ text: t('mpu.undone') });
  };

  const s = plan?.summary;
  return <>
    <div className="row wrap">
      <button disabled={busy} onClick={pick} title={t('mpu.tip')}>{t('mpu.button')}</button>
      {busy && !plan && <span className="muted">{p ? `${p.label ?? ''} ` : t('mpu.working')} {p && <progress value={p.done} max={Math.max(p.total, 1)} />}</span>}
    </div>
    {msg && <p className={msg.error ? 'errors' : 'notice'} style={{ whiteSpace: 'pre-line' }}>{msg.text}
      {msg.undo && <> <button disabled={busy} onClick={() => undo(msg.undo!)}>{t('mpu.undo')}</button></>}</p>}
    {s && plan && <div className="lp-modal" onKeyDown={e => { if (e.key === 'Escape' && !busy) cancel(); }}>
      <div className="lp-modal-box" role="dialog" aria-modal style={{ width: 'min(620px, 92vw)', maxHeight: '86vh', overflow: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>{t('mpu.title', { file: plan.file })}</h3>
        <p className="muted">{t('mpu.keeps')}</p>
        <ul>
          <li>{t('mpu.version', { from: s.from.packVersion, to: s.to.packVersion })}</li>
          {(s.from.minecraft !== s.to.minecraft || s.from.loader !== s.to.loader) &&
            <li>{t('mpu.game', { from: `${s.from.minecraft} · ${s.from.loader}`, to: `${s.to.minecraft} · ${s.to.loader}` })}</li>}
          <li>{t('mpu.counts', { added: s.added.length, removed: s.removed.length, updated: s.updated.length, same: s.unchanged })}</li>
          <li>{t('mpu.configCounts', { added: s.configs.added.length, changed: s.configs.changed.length })}</li>
        </ul>
        <Group title={t('mpu.added', { count: s.added.length })} items={s.added} />
        <Group title={t('mpu.removed', { count: s.removed.length })} items={s.removed} />
        <Group title={t('mpu.updated', { count: s.updated.length })} items={s.updated.map(u => `${u.from} → ${u.to}`)} />
        <Group title={t('mpu.configsChanged', { count: s.configs.changed.length + s.configs.added.length })} items={[...s.configs.changed, ...s.configs.added]} />
        {s.options.length > 0 && <label className="row"><input type="checkbox" checked={opts.useModpackOptions}
          onChange={e => setOpts(o => ({ ...o, useModpackOptions: e.target.checked }))} /> {t('mpu.useOptions', { count: s.options.length })}</label>}
        {s.configs.onlyMine.length > 0 && <label className="row"><input type="checkbox" checked={opts.dropOldConfigs}
          onChange={e => setOpts(o => ({ ...o, dropOldConfigs: e.target.checked }))} /> {t('mpu.dropOld', { count: s.configs.onlyMine.length })}</label>}
        {plan.warnings.length > 0 && <p className="muted" style={{ whiteSpace: 'pre-line' }}>{plan.warnings.slice(0, 10).join('\n')}</p>}
        <p className="muted">{t('mpu.backup')}</p>
        <div className="lp-row lp-end">
          <button disabled={busy} onClick={cancel}>{t('mpu.cancel')}</button>
          <button className="primary" disabled={busy} autoFocus onClick={apply}>{busy ? t('mpu.applying') : t('mpu.apply')}</button>
        </div>
      </div>
    </div>}
  </>;
}
