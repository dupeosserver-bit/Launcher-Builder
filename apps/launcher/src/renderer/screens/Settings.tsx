import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGS, ThemePicker } from '@lp/ui';
declare const window: any;

/** Skin de la cuenta premium: archivo PNG o enlace (classic/slim). En offline se explica por qué no está disponible. */
export function SkinSection({ premium }: { premium: boolean }) {
  const { t, i18n } = useTranslation();
  const [variant, setVariant] = useState<'classic' | 'slim'>('classic'); const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (p: Promise<{ ok?: boolean; error?: string }>) => {
    setBusy(true); setMsg(null); const r = await p; setBusy(false);
    if (r.error === 'cancelled') return;
    setMsg(r.ok ? { ok: true, text: t('skin.done') } : { ok: false, text: i18n.exists(r.error!) ? t(r.error!) : r.error! });
  };
  return <section className="card">
    <h4>{t('skin.title')}</h4>
    {!premium ? <p className="muted">{t('skin.offline')}</p> : <>
      <p className="muted">{t('skin.hint')}</p>
      <div className="row left">
        <label><input type="radio" checked={variant === 'classic'} onChange={() => setVariant('classic')} /> {t('skin.classic')}</label>
        <label><input type="radio" checked={variant === 'slim'} onChange={() => setVariant('slim')} /> {t('skin.slim')}</label>
      </div>
      <div className="row left"><button disabled={busy} onClick={() => run(window.lp.pickAndUploadSkin(variant))}>{t('skin.file')}</button></div>
      <div className="row left">
        <input type="url" placeholder="https://…/skin.png" value={url} onChange={e => setUrl(e.target.value)} style={{ flex: 1 }} />
        <button disabled={busy || !url.trim()} onClick={() => run(window.lp.uploadSkinUrl(url.trim(), variant))}>{t('skin.fromUrl')}</button>
      </div>
      {busy && <small className="muted">{t('skin.uploading')}</small>}
      {msg && <p className={msg.ok ? 'notice' : 'error'}>{msg.text}</p>}
    </>}
  </section>;
}

/** Ajustes del jugador: idioma (persistente en player.json), cuenta, skin y lo que añadan otras secciones (children). */
export function Settings({ onBack, onAccount, user, skin, children }: { onBack: () => void; onAccount: () => void; user?: { premium?: boolean }; skin?: boolean; children?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const setLang = (l: string) => { i18n.changeLanguage(l); window.lp.setLang(l); };
  const [ram, setRam] = useState<{ allowed: boolean; total: number; limit: number; value: number } | null>(null);
  useEffect(() => { window.lp.getRam().then(setRam); }, []);
  const [after, setAfter] = useState<{ creator: string; player: string | null } | null>(null);
  useEffect(() => { window.lp.getAfterLaunch().then(setAfter); }, []);
  return <div className="screen narrow">
    <header><button onClick={onBack}>← {t('common.back')}</button><h2>{t('settings.title')}</h2></header>
    <section className="card">
      <h4>{t('settings.language')}</h4>
      <select value={i18n.resolvedLanguage ?? i18n.language} onChange={e => setLang(e.target.value)}>
        {LANGS.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
    </section>
    {after && <section className="card">
      <h4>{t('settings.afterLaunch')}</h4>
      <select value={after.player ?? ''} onChange={e => { const v = e.target.value || null; setAfter({ ...after, player: v }); window.lp.setAfterLaunch(v); }}>
        <option value="">{t('settings.afterDefault', { what: t(`settings.after.${after.creator}`) })}</option>
        {['minimize', 'close', 'keep'].map(k => <option key={k} value={k}>{t(`settings.after.${k}`)}</option>)}</select>
    </section>}
    <section className="card">
      <h4>{t('theme.title')}</h4>
      <ThemePicker />
    </section>
    <section className="card">
      <h4>{t('settings.account')}</h4>
      <p className="muted">{t('settings.accountHint')}</p>
      <button onClick={onAccount}>{t('settings.manageAccount')}</button>
    </section>
    {skin && <SkinSection premium={!!user?.premium} />}
    {ram?.allowed && <section className="card">
      <h4>{t('settings.ram')}</h4>
      <label className="ram">{(Math.min(ram.value, ram.limit) / 1024).toFixed(1)} GB
        <input type="range" min={1024} max={ram.limit} step={512} value={Math.min(ram.value, ram.limit)}
          onChange={e => setRam({ ...ram, value: Number(e.target.value) })} onPointerUp={() => window.lp.setRam(Math.min(ram.value, ram.limit))}
          onKeyUp={() => window.lp.setRam(Math.min(ram.value, ram.limit))} /></label>
      <small className="muted">{t('settings.ramHint', { gb: (ram.total / 1024).toFixed(1) })}</small>
    </section>}
    <LowEndSection />
    {children}
  </div>;
}

/** Modo PC básica: lo que detectó el launcher en la primera instalación; el jugador lo enciende o apaga. */
function LowEndSection() {
  const { t } = useTranslation();
  const [le, setLe] = useState<{ on: boolean; detected: boolean; gpu: string | null } | null>(null);
  useEffect(() => { window.lp.getLowEnd?.().then(setLe).catch(() => {}); }, []);
  if (!le) return null;
  const toggle = async () => { const on = !le.on; setLe({ ...le, on }); await window.lp.setLowEnd(on); };
  return <section className="card">
    <h4>{t('lowEnd.title')}</h4>
    <label className="check"><input type="checkbox" checked={le.on} onChange={toggle} /> {t('lowEnd.toggle')}</label>
    <small className="muted">{le.gpu ? t(le.detected ? 'lowEnd.detected' : 'lowEnd.notDetected', { gpu: le.gpu }) : t('lowEnd.hint')}</small>
  </section>;
}
