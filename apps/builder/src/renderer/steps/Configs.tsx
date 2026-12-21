import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Help } from '@lp/ui';
import { b, type StepProps } from '../api';

type Base = 'config' | '';
type Pending = { paths: string[]; base: Base; conflicts: string[]; count: number };

// Archivos y carpetas de configuración de los mods → overrides/ del pack (van en el .exe, el .mrpack y el .zip).
export function Configs({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const [base, setBase] = useState<Base>('config'); const [over, setOver] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [files, setFiles] = useState<string[]>([]); const [file, setFile] = useState(''); const [text, setText] = useState('');
  const refreshFiles = () => b.configFiles(id).then(setFiles);
  useEffect(() => { refreshFiles(); }, [id]);

  const add = async (paths: string[], overwrite: boolean, b0: Base = base) => {
    const r = await b.addConfigs(id, paths, b0, overwrite); setPending(null);
    if (r.error) return setMsg({ text: r.error, error: true });
    set(r.draft); refreshFiles();
    setMsg({ text: t('configs.added', { count: r.count }) + (r.skipped.length ? ' ' + t('configs.skipped', { list: r.skipped.slice(0, 8).join(', ') }) : '') });
  };
  // Primero se planifica: si alguna ruta ya está en el pack se pregunta antes de sobrescribir.
  const start = async (paths: string[]) => {
    if (!paths.length) return; setMsg(null);
    const r = await b.planConfigs(id, paths, base);
    if (r.error) return setMsg({ text: r.error, error: true });
    if (!r.count) return setMsg({ text: t('configs.nothing'), error: true });
    if (r.conflicts.length) setPending({ paths, base, conflicts: r.conflicts, count: r.count }); else add(paths, false);
  };
  const drop = (e: React.DragEvent) => { e.preventDefault(); setOver(false); start(Array.from(e.dataTransfer.files).map(f => b.pathForFile(f))); };
  const importCfg = async (from: 'pick' | 'test') => {
    const r = await b.importConfig(id, from); if (!r) return;
    if (r.error) return setMsg({ text: r.error, error: true });
    set(r.draft); refreshFiles(); setMsg({ text: t('configs.added', { count: r.count }) });
  };
  const open = async (rel: string) => { setFile(rel); setText(rel ? await b.readConfig(id, rel) : ''); };
  const remove = async (rel: string) => { const d = await b.removeOverride(id, rel); if (!d.error) { set(d); refreshFiles(); } };

  return <div>
    <p className="muted">{t('configs.intro')}</p>
    <div className="row wrap">
      <span>{t('configs.dest')}</span>
      <div className="lp-seg">{(['config', ''] as Base[]).map(x => <button key={x || 'root'} className={base === x ? 'on' : ''} onClick={() => setBase(x)}>
        {x ? 'config/' : t('configs.root')}</button>)}</div>
    </div>
    <div className={`drop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      {t('configs.drop')}
      <div className="row center">
        <button onClick={async () => start(await b.pickConfigPaths('files'))}>{t('configs.pickFiles')}</button>
        <button onClick={async () => start(await b.pickConfigPaths('folders'))}>{t('configs.pickFolders')}</button>
      </div>
    </div>
    {pending && <div className="confirm">
      <p><b>{t('configs.conflictTitle', { count: pending.conflicts.length })}</b></p>
      <ul className="mini">{pending.conflicts.slice(0, 12).map(c => <li key={c}><code>{c}</code></li>)}
        {pending.conflicts.length > 12 && <li>{t('configs.andMore', { count: pending.conflicts.length - 12 })}</li>}</ul>
      <div className="row">
        <button className="primary" onClick={() => add(pending.paths, true, pending.base)}>{t('configs.overwrite')}</button>
        <button onClick={() => add(pending.paths, false, pending.base)}>{t('configs.keepExisting')}</button>
        <button onClick={() => setPending(null)}>{t('common.cancel')}</button>
      </div>
    </div>}
    {msg && <p className={msg.error ? 'errors' : 'notice'}>{msg.text}</p>}

    <h3>{t('configs.quick')}</h3><Help text={t('help.configsQuick')} />
    <div className="row wrap">
      <button onClick={() => importCfg('pick')}>{t('configs.replaceFolder')}</button>
      <button onClick={() => importCfg('test')}>{t('configs.fromTest')}</button>
      {draft.overrides.some(o => o.path.startsWith('config/')) &&
        <button className="danger" onClick={async () => { const d = await b.removeConfig(id); if (!d.error) { set(d); refreshFiles(); } }}>{t('configs.removeAll')}</button>}
    </div>
    <p className="muted">{t(draft.optionsPolicy === 'everyUpdate' ? 'configs.policyEvery' : 'configs.policyFirst')}</p>

    <details open={draft.overrides.length <= 30}>
      <summary>{t('configs.inPack', { count: draft.overrides.length })}</summary>
      <ul className="list">{draft.overrides.map(o => <li key={o.path}><code>{o.path}</code>
        <button onClick={() => remove(o.path)}>{t('common.remove')}</button></li>)}</ul>
    </details>

    <h3>{t('configs.editTitle')}</h3><Help text={t('help.configsEdit')} />
    {!files.length ? <p className="muted">{t('configs.editEmpty')}</p> :
      <select value={file} onChange={e => open(e.target.value)}><option value="">{t('configs.pickFile')}</option>{files.map(f => <option key={f}>{f}</option>)}</select>}
    {file && <><textarea className="code" rows={16} style={{ width: '100%' }} value={text} onChange={e => setText(e.target.value)} />
      <div className="row"><button onClick={() => set({ ...draft, modConfigs: { ...draft.modConfigs, [file]: text } })}>{t('configs.saveEdit')}</button>
        {file in draft.modConfigs && <button onClick={() => { const n = { ...draft.modConfigs }; delete n[file]; set({ ...draft, modConfigs: n }); }}>{t('configs.dropEdit')}</button>}</div></>}
  </div>;
}
