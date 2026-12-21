import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Help, confirmDialog } from '@lp/ui';
import { b, type StepProps } from '../api';
import { KIND_FIELD, unusedDeps, type FileKind } from '../../shared/draft';
import { Browser } from '../components/Browser';
import { ModpackUpdate } from '../components/ModpackUpdate';
import { loaderName } from '../screens/Home';

/** Contenido de un tipo: soltar/seleccionar archivos propios, buscador de Modrinth/CurseForge y lista de lo añadido. */
export function Files({ id, draft, set, kind }: StepProps & { kind: FileKind }) {
  const { t } = useTranslation();
  const source = (s: string) => s === 'embedded' ? t('files.embedded') : s === 'modrinth' ? 'Modrinth' : 'CurseForge';
  const [over, setOver] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const items = draft[KIND_FIELD[kind]];
  const apply = (r: any) => {
    if (!r) return; if (r.error) return setMsg(r.error);
    set(r.draft);
    const lines = [r.rejected.length ? t('files.rejected', { list: r.rejected.join(', ') }) : '',
      ...(r.incompatible ?? []).map((i: any) => t(`files.incompat.${i.reason}`, { file: i.file, loader: loaderName(draft.loader.type), mc: draft.minecraft, range: i.minecraft ?? '?' }))];
    setMsg(lines.filter(Boolean).join('\n') || null);
  };
  // Quitar: se confirma y, si deja dependencias que ya nadie usa (las trajo solo ese mod), se ofrece quitarlas también.
  const remove = async (file: string) => {
    const name = (f: string) => f.split('/').pop();
    if (!(await confirmDialog(t('flujo.removeConfirm', { name: name(file) })))) return;
    let d = await b.removeFile(id, kind, file); if (d?.error) return setMsg(d.error);
    const unused = kind === 'mods' ? unusedDeps(draft.mods, [file]) : [];
    if (unused.length && await confirmDialog(t('flujo.removeDeps', { count: unused.length, name: name(file), list: unused.map(f => `• ${name(f)}`).join('\n') }),
      { ok: t('flujo.depRemove', { count: unused.length }), cancel: t('flujo.depKeep', { count: unused.length }) }))
      for (const u of unused) { const r = await b.removeFile(id, kind, u); if (!r?.error) d = r; }
    set(d);
  };
  const drop = async (e: React.DragEvent) => {
    e.preventDefault(); setOver(false);
    apply(await b.addFiles(id, kind, Array.from(e.dataTransfer.files).map(f => b.pathForFile(f))));
  };
  return <div>
    <div className={`drop slim ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      {t(`files.hint.${kind}`)} {t('files.or')} <button onClick={async () => apply(await b.pickFiles(id, kind, t('files.pickTitle')))}>{t('files.pick')}</button></div>
    {msg && <p className="errors" style={{ whiteSpace: 'pre-line' }}>{msg}</p>}
    <Browser id={id} draft={draft} set={set} kind={kind} />
    <details open={items.length > 0 && items.length <= 15}>
      <summary>{t('files.inPack', { count: items.length })}</summary>
      <ul className="list">{items.map(f => <li key={f.file}><span>{f.file.split('/').pop()} <small className="badge">{source(f.source)}</small>
        {f.source === 'curseforge' && !f.url && <small className="badge warn" title={t('files.manualTip')}>{t('files.manual')}</small>}</span>
        <button onClick={() => remove(f.file)}>{t('common.remove')}</button></li>)}</ul>
    </details>
  </div>;
}

/** Paso Mods: mods sueltos o un modpack completo de Modrinth/CurseForge importado en esta instancia. */
export function Mods(p: StepProps) {
  const { t } = useTranslation(); const [tab, setTab] = useState<'mods' | 'modpacks'>('mods');
  return <div className="mods-big">
    <ModpackUpdate {...p} />
    <div className="lp-seg tabs">{(['mods', 'modpacks'] as const).map(k => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(`browser.tab.${k}`)}</button>)}</div>
    {tab === 'mods' ? <Files {...p} kind="mods" /> : <><OwnModpack {...p} /><p className="muted">{t('browser.modpackIntro')}</p><Browser {...p} kind="modpacks" /></>}
  </div>;
}

/** Modpack hecho por el usuario: su .zip/.mrpack o la carpeta de su instancia (Prism, CurseForge, .minecraft). */
function OwnModpack({ id, set }: StepProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false); const [p, setP] = useState<any>(null); const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const run = async (from: 'file' | 'folder') => {
    setBusy(true); setMsg(null); b.onProgress(setP);
    const r = await b.importOwnModpack(id, from); setBusy(false); setP(null);
    if (!r) return; if (r.error) return setMsg({ text: r.error, error: true });
    set(r.draft);
    setMsg({ text: [t('own.done'), ...r.warnings.slice(0, 15)].join('\n') });
  };
  return <div className="card own-pack">
    <h3>{t('own.title')}</h3>
    <Help text={t('own.help')} />
    <div className="row wrap">
      <button className="primary" disabled={busy} onClick={() => run('file')}>{t('own.file')}</button>
      <button disabled={busy} onClick={() => run('folder')}>{t('own.folder')}</button>
    </div>
    {busy && <p>{p ? `${p.label ?? ''} ` : t('own.working')} {p && <progress value={p.done} max={Math.max(p.total, 1)} />}</p>}
    {msg && <p className={msg.error ? 'errors' : 'notice'} style={{ whiteSpace: 'pre-line' }}>{msg.text}</p>}
  </div>;
}
