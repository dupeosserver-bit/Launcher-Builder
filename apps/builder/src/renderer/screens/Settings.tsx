// Ajustes (diseño Concept, igual que las maquetas aprobadas): Apariencia, Cuenta, Conexiones, Idioma y Avanzado.
// Todo lo que se ve aquí funciona de verdad; lo que todavía no existe (buscar actualizaciones del Builder)
// no se muestra para no poner botones falsos.
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountForm, LANGS, ThemePicker, applyTheme, applyWallpaper, confirmDialog, alertDialog, type ThemeId } from '@lp/ui';
import { b } from '../api';
import { announceProfile } from '../profile';
import { latestOnly, vpsChip } from '../../shared/vpsChip';

const REDIRECT = 'https://login.microsoftonline.com/common/oauth2/nativeclient';
export type Tab = 'look' | 'account' | 'connections' | 'language' | 'advanced';
type Conn = { curseforge: 'ok' | 'invalid' | 'unset' | 'error'; microsoft: 'ok' | 'unset'; supabase: 'ok' | 'paused' | 'badKey' | 'unset' | 'error' };

/** Brillo morado y rojo de Concept (se guarda en este PC; main.tsx lo aplica al abrir). */
export const loadGlow = () => { try { return localStorage.getItem('glow') !== 'off'; } catch { return true; } };
export const applyGlow = (on: boolean) => document.documentElement.classList.toggle('no-glow', !on);
const setLang = (i18n: any, l: string) => { i18n.changeLanguage(l); try { localStorage.setItem('lang', l); } catch { /* sin almacenamiento */ } };

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}
function Row({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return <div className="set-row"><div><b>{title}</b>{hint && <small>{hint}</small>}</div>{children && <div className="set-ctl">{children}</div>}</div>;
}
function Chip({ kind, children }: { kind: 'ok' | 'warn' | 'off'; children: ReactNode }) {
  return <span className={`chip ${kind === 'ok' ? 'published' : kind === 'warn' ? 'unpublished' : 'draft'}`}><i />{children}</span>;
}
/** Campo protegido con Mostrar/Ocultar. */
function Secret({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { t } = useTranslation(); const [show, setShow] = useState(false);
  return <div className="row grow-first">
    <input type={show ? 'text' : 'password'} value={value} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={e => onChange(e.target.value)} />
    <button type="button" onClick={() => setShow(!show)}>{t(show ? 'apis.hide' : 'apis.show')}</button>
  </div>;
}

export function Settings({ initialTab = 'look' }: { onBack?: () => void; initialTab?: Tab }) {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<Tab>(initialTab);
  // Edición para amigos: Conexiones no aparece (las configuró quien la armó); se dice quién.
  const [edition, setEdition] = useState<{ brand: string; id?: string } | null>(null);
  useEffect(() => { b.getSettings().then((s: any) => { const ed = s?.edition ?? null; setEdition(ed); if (ed && ed.id !== 'demo') setTab(x => x === 'connections' ? 'account' : x); }); }, []);
  // Amigos: conexiones fijas (no se ven). Demo: el amigo pone las suyas; solo la de CurseForge viene puesta.
  const tabs: Tab[] = edition && edition.id !== 'demo' ? ['look', 'account', 'language', 'advanced'] : ['look', 'account', 'connections', 'language', 'advanced'];
  return <div className="page settings">
    <h1>{t('settings.title')}</h1>
    {edition && <p className="muted set-edition">{t(edition.id === 'demo' ? 'settings.editionDemo' : 'settings.edition', { brand: edition.brand })}</p>}
    <div className="tabs-line" role="tablist">
      {tabs.map(x => <button key={x} role="tab" id={`tab-${x}`} aria-selected={tab === x} aria-controls={`panel-${x}`} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t(`settings.tabs.${x}`)}</button>)}
    </div>
    <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tab-panel">
      {tab === 'look' && <Look />}
      {tab === 'account' && <Account />}
      {tab === 'connections' && <Connections />}
      {tab === 'language' && <Language i18n={i18n} />}
      {tab === 'advanced' && <Advanced i18n={i18n} />}
    </section>
  </div>;
}

/** Apariencia: tema, brillo, fondo de pantalla y Ver (tamaño, pantalla completa, carpeta). */
function Look() {
  const { t } = useTranslation();
  const [glow, setGlow] = useState(loadGlow);
  const [wall, setWall] = useState<{ url: string | null; dim: number } | null>(null);
  const [zoom, setZoom] = useState(1); const [full, setFull] = useState(false);
  useEffect(() => { b.wallpaper('get').then(setWall); b.view('get').then(setZoom); }, []);
  const wallDo = async (a: string, v?: number) => {
    if (a === 'dim' && wall) { setWall({ ...wall, dim: v! }); applyWallpaper(wall.url, v); }
    const w = await b.wallpaper(a, v); if (w.error) return; setWall(w); applyWallpaper(w.url, w.dim);
  };
  const toggleGlow = (on: boolean) => { setGlow(on); applyGlow(on); try { localStorage.setItem('glow', on ? 'on' : 'off'); } catch { /* sin almacenamiento */ } };
  return <div className="set-grid">
    <section className="card set-wide">
      <h2>{t('settings.look.theme')}<small>{t('settings.look.count')}</small></h2>
      <ThemePicker />
      <Row title={t('settings.look.glow')} hint={t('settings.look.glowHint')}><Toggle on={glow} onChange={toggleGlow} label={t('settings.look.glow')} /></Row>
    </section>
    <section className="card">
      <h2>{t('settings.wallTitle')}{wall?.url && <button className="link" onClick={() => wallDo('clear')}>{t('theme.wallRemove')}</button>}</h2>
      <button className="wall-box" style={wall?.url ? { backgroundImage: `url("${wall.url}")` } : undefined} onClick={() => wallDo('pick')}>
        <span>{wall?.url ? t('theme.wallChange') : t('theme.wallPick')}</span></button>
      {wall?.url && <Row title={t('settings.look.dim')} hint={t('settings.look.dimHint')}><output>{wall.dim} %</output></Row>}
      {wall?.url && <input type="range" min={0} max={90} step={5} value={wall.dim} aria-label={t('settings.look.dim')} onChange={e => wallDo('dim', Number(e.target.value))} />}
      {!wall?.url && <p className="muted">{t('settings.wallHint')}</p>}
    </section>
    <section className="card">
      <h2>{t('settings.view')}</h2>
      <Row title={t('settings.look.size')} hint="Ctrl + / Ctrl −">
        <div className="lp-seg zoom-seg"><button onClick={async () => setZoom(await b.view('zoomOut'))} aria-label="−">−</button>
          <button className="on" onClick={async () => setZoom(await b.view('zoomReset'))}>{Math.round(zoom * 100)} %</button>
          <button onClick={async () => setZoom(await b.view('zoomIn'))} aria-label="+">+</button></div>
      </Row>
      <Row title={t('settings.fullscreen')} hint="F11"><Toggle on={full} label={t('settings.fullscreen')} onChange={v => { setFull(v); b.view('fullscreen'); }} /></Row>
    </section>
  </div>;
}

/** «hace 3 días», «en 2 horas»… con el idioma del Builder. */
function ago(iso: string, lang: string) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  for (const [u, n] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]] as const)
    if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
  return rtf.format(0, 'minute');
}
type Note = { ok: boolean; text: string } | null | undefined;
/** Aviso corto debajo de cada acción (verde si salió bien, rojo si no). */
function Msg({ m }: { m: Note }) {
  return m?.text ? <p className={m.ok ? 'notice' : 'errors'} role="status">{m.text}</p> : null;
}
type Profile = { name: string; email: string; masked: string; avatar?: string | null; role: 'admin' | 'creator' | string; since?: string | null; confirmed: boolean; pendingEmail?: string | null };
type Device = { id: string; name: string; kind: 'pc' | 'phone' | string; last_seen: string; current?: boolean };

/** Cuenta de creador: datos reales de la sesión (o el formulario para entrar o registrarse).
 *  Con la nube: perfil (foto, nombre, correo), seguridad (contraseña, correo, recordar sesión),
 *  dispositivos con la sesión abierta y datos (exportar, eliminar la cuenta). */
function Account() {
  const { t, i18n } = useTranslation();
  const tr = (e: string) => i18n.exists(e) ? t(e) : e;
  const [user, setUser] = useState<{ username: string; email: string } | null | undefined>(undefined);
  const [s, setS] = useState<any>(null);
  const [p, setP] = useState<Profile | null>(null);
  const [devs, setDevs] = useState<Device[] | null>(null);
  const [showEmail, setShowEmail] = useState(false);
  const [name, setName] = useState('');
  const [pw, setPw] = useState({ cur: '', next: '', rep: '' });
  const [mail, setMail] = useState('');
  const [del, setDel] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<Record<string, Note>>({});
  const say = (k: string, ok: boolean, text: string) => setMsg(m => ({ ...m, [k]: { ok, text } }));
  const cloud = !!(s?.supabaseUrl && s?.supabaseAnonKey);
  // El menú lateral muestra la misma foto: se le avisa en cada cambio (poner/quitar foto, entrar, salir).
  useEffect(() => { if (p) announceProfile({ name: p.name, avatar: p.avatar ?? null }); else if (user === null) announceProfile(null); }, [p, user]);
  const loadAll = () => {
    b.acc.profile().then((r: any) => { if (!r?.error) { setP(r); setName(r.name); } });
    b.acc.devices().then((r: any) => setDevs(Array.isArray(r) ? r : []));
  };
  useEffect(() => {
    b.account.current().then((r: any) => { setUser(r?.user ?? null); if (r?.user) loadAll(); });
    b.getSettings().then(setS);
  }, []);
  /** Corre una acción de la cuenta mostrando su aviso; devuelve el resultado (o null si falló). */
  const run = async (k: string, fn: () => Promise<any>, okText?: string | ((r: any) => string)) => {
    setBusy(k); setMsg(m => ({ ...m, [k]: null }));
    const r = await fn().catch((e: Error) => ({ error: e.message }));
    setBusy('');
    if (r?.error) { say(k, false, tr(r.error)); return null; }
    if (okText) say(k, true, typeof okText === 'function' ? okText(r) : okText);
    return r ?? true;
  };
  const logout = async () => { if (await confirmDialog(t('settings.acc.logoutConfirm'))) { await b.account.logout(); setUser(null); setP(null); } };
  if (user === undefined) return null;
  if (!user) return <div className="set-grid"><section className="card set-wide"><h2>{t('settings.account')}</h2>
    <p className="muted">{cloud ? t('settings.acc.whereCloud') : t('settings.acc.whereLocal')}</p>
    <AccountForm api={b.account} onUser={(u: any) => { setUser(u); loadAll(); }} /></section></div>;
  // Sin nube (cuenta local) o sin perfil todavía: solo nombre, correo oculto y cerrar sesión.
  if (!cloud || !p) return <div className="set-grid"><section className="card">
    <h2>{t('settings.acc.title')}</h2>
    <div className="acc-head"><span className="acc-avatar" aria-hidden>{user.username.slice(0, 1).toUpperCase()}</span>
      <div><b>{user.username}</b><small>{user.email.replace(/^(.).*(@.*)$/, '$1⋯$2')}</small></div></div>
    {!cloud && <p className="muted">{t('settings.acc.needCloud')}</p>}
    <Row title={t('settings.acc.logout')}><button className="danger outline" onClick={logout}>{t('settings.acc.logout')}</button></Row>
  </section></div>;
  const pwBad = !!pw.next && !!pw.rep && pw.next !== pw.rep;
  return <div className="set-grid acc">
    <section className="card">
      <h2>{t('settings.acc.title')}</h2>
      <div className="acc-head big">
        {p.avatar ? <img className="acc-avatar" src={p.avatar} alt="" /> : <span className="acc-avatar" aria-hidden>{(p.name || '?').slice(0, 1).toUpperCase()}</span>}
        <div><b>{p.name}</b>
          <span className={`chip ${p.role === 'admin' ? 'published' : 'draft'}`}><i />{t(p.role === 'admin' ? 'nav.admin' : 'nav.creator')}</span>
          {p.since && <small>{t('settings.acc.since', { date: new Date(p.since).toLocaleDateString(i18n.language) })}</small>}</div>
      </div>
      <div className="row">
        <button disabled={!!busy} onClick={() => run('photo', () => b.acc.pickAvatar()).then((r: any) => { if (r && r !== true) setP(r); })}>{t('settings.acc.changePhoto')}</button>
        {p.avatar && <button className="link" disabled={!!busy} onClick={() => run('photo', () => b.acc.removeAvatar()).then((r: any) => { if (r && r !== true) setP(r); })}>{t('settings.acc.removePhoto')}</button>}
      </div>
      <small className="muted">{t('settings.acc.photoHint')}</small>
      <Msg m={msg.photo} />
      <label>{t('settings.acc.name')}
        <div className="row grow-first"><input value={name} maxLength={16} onChange={e => setName(e.target.value)} />
          <button className="primary" disabled={!!busy || name.trim() === p.name} onClick={() => run('name', () => b.acc.setName(name), t('txt.saved')).then((r: any) => { if (r && r !== true) setP(r); })}>{t('common.save')}</button></div>
      </label>
      <small className="muted">{t('settings.acc.nameHint')}</small>
      <Msg m={msg.name} />
      <Row title={t('settings.acc.email')} hint={<>{showEmail ? p.email : p.masked} <button className="link" onClick={() => setShowEmail(!showEmail)}>{t(showEmail ? 'apis.hide' : 'apis.show')}</button></>}>
        {p.confirmed && !p.pendingEmail ? <Chip kind="ok">{t('settings.acc.verified')}</Chip> : <Chip kind="warn">{t('settings.acc.unverified')}</Chip>}
      </Row>
      {p.pendingEmail && <p className="muted">{t('settings.acc.pending', { email: p.pendingEmail })}</p>}
      {(!p.confirmed || p.pendingEmail) && <button disabled={!!busy} onClick={() => run('resend', () => b.acc.resend(), t('settings.acc.resent'))}>{t('settings.acc.resend')}</button>}
      <Msg m={msg.resend} />
    </section>
    <section className="card">
      <h2>{t('settings.acc.security')}</h2>
      <h3>{t('settings.acc.password')}</h3>
      <label>{t('settings.acc.current')}<input type="password" autoComplete="current-password" value={pw.cur} onChange={e => setPw({ ...pw, cur: e.target.value })} /></label>
      <div className="two">
        <label>{t('settings.acc.newPw')}<input type="password" autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} /></label>
        <label>{t('settings.acc.repeat')}<input type="password" autoComplete="new-password" value={pw.rep} onChange={e => setPw({ ...pw, rep: e.target.value })} /></label>
      </div>
      {pwBad && <p className="errors">{t('settings.acc.mismatch')}</p>}
      <button className="primary" disabled={!!busy || !pw.cur || !pw.next || pw.next !== pw.rep}
        onClick={() => run('pw', () => b.acc.changePassword(pw.cur, pw.next), t('settings.acc.pwChanged')).then(r => { if (r) setPw({ cur: '', next: '', rep: '' }); })}>
        {t('settings.acc.password')}</button>
      <Msg m={msg.pw} />
      <h3>{t('settings.acc.changeEmail')}</h3>
      <div className="row grow-first">
        <input type="email" autoComplete="email" placeholder={t('settings.acc.newEmail')} value={mail} onChange={e => setMail(e.target.value)} />
        <button disabled={!!busy || !mail.trim()} onClick={() => run('mail', () => b.acc.changeEmail(mail), t('settings.acc.emailSent', { email: mail.trim() })).then(r => { if (r && r !== true) { setP(r); setMail(''); } })}>
          {t('settings.acc.changeEmail')}</button>
      </div>
      <Msg m={msg.mail} />
      <Row title={t('settings.acc.remember')} hint={t('settings.acc.rememberHint')}>
        <Toggle on={s.rememberSession !== false} label={t('settings.acc.remember')} onChange={v => b.acc.setRemember(v).then((r: boolean) => setS({ ...s, rememberSession: r }))} /></Row>
      <Row title={t('settings.acc.logout')}><button className="danger outline" onClick={logout}>{t('settings.acc.logout')}</button></Row>
    </section>
    <section className="card">
      <h2>{t('settings.acc.devices')}</h2>
      {devs === null ? <p className="muted">{t('settings.conn.checking')}</p> : <ul className="acc-devices">
        {devs.map(d => <li key={d.id}>
          <span className="acc-dev-ico" aria-hidden>{d.kind === 'pc' ? '🖥' : '📱'}</span>
          <div><b>{d.name}</b><small>{t(d.kind === 'pc' ? 'settings.acc.pc' : 'settings.acc.phone')} · {t('settings.acc.lastSeen', { when: ago(d.last_seen, i18n.language) })}</small></div>
          {d.current && <Chip kind="ok">{t('settings.acc.thisDevice')}</Chip>}
        </li>)}
      </ul>}
      {devs && devs.some(d => !d.current)
        ? <button disabled={!!busy} onClick={async () => {
            if (await confirmDialog(t('settings.acc.signOutOthersConfirm')))
              run('devs', () => b.acc.signOutOthers(), t('settings.acc.othersOut')).then(r => { if (Array.isArray(r)) setDevs(r); });
          }}>{t('settings.acc.signOutOthers')}</button>
        : devs && <p className="muted">{t('settings.acc.noDevices')}</p>}
      <Msg m={msg.devs} />
    </section>
    <section className="card">
      <h2>{t('settings.acc.data')}</h2>
      <Row title={t('settings.acc.export')} hint={t('settings.acc.exportHint')}>
        <button disabled={!!busy} onClick={() => run('export', () => b.acc.export(), r => typeof r === 'string' ? t('settings.acc.exported', { path: r }) : '')}>{t('settings.acc.export')}</button></Row>
      <Msg m={msg.export} />
      <div className="acc-danger">
        <h3>{t('settings.acc.danger')}</h3>
        <p className="muted">{t('settings.acc.deleteHint')}</p>
        <label>{t('settings.acc.deleteType')}<input value={del} autoComplete="off" spellCheck={false} placeholder="ELIMINAR" onChange={e => setDel(e.target.value)} /></label>
        <button className="danger" disabled={!!busy || del !== 'ELIMINAR'} onClick={async () => {
          if (!(await confirmDialog(t('settings.acc.deleteConfirm')))) return;
          const r = await run('del', () => b.acc.delete(del));
          if (r) { await alertDialog(t('settings.acc.deleted')); setUser(null); setP(null); setDel(''); }
        }}>{t('settings.acc.deleteBtn')}</button>
        <Msg m={msg.del} />
      </div>
    </section>
  </div>;
}

/** Conexiones con su estado real (se comprueba al abrir la pestaña). */
function Connections() {
  const { t } = useTranslation();
  const [s, setS] = useState<any>(null); const [st, setSt] = useState<Conn | null>(null);
  const [key, setKey] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [api, setApi] = useState({ msClientId: '', supabaseUrl: '', supabaseAnonKey: '' }); const [apiMsg, setApiMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const check = () => { setSt(null); b.connStatus().then(setSt); };
  useEffect(() => { b.getSettings().then((r: any) => { setS(r); setApi({ msClientId: r.msClientId, supabaseUrl: r.supabaseUrl, supabaseAnonKey: r.supabaseAnonKey }); }); check(); }, []);
  const saveKey = async (value: string) => {
    setBusy(true); setMsg(null); const r = await b.setCurseforgeKey(value); setBusy(false);
    if (r.error) return setMsg({ ok: false, text: r.error });
    setS(r); setKey(''); setMsg({ ok: true, text: t(value ? 'settings.saved' : 'settings.removed') }); check();
  };
  const saveApi = async () => {
    const r = await b.setApiSettings(api); if (r.error) return setApiMsg({ ok: false, text: r.error });
    setS(r); setApiMsg({ ok: true, text: t('txt.saved') }); check();
  };
  const copy = () => navigator.clipboard.writeText(REDIRECT).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  const cfChip = !st ? <Chip kind="off">{t('settings.conn.checking')}</Chip> : st.curseforge === 'ok' ? <Chip kind="ok">{t('settings.conn.ready')}</Chip>
    : st.curseforge === 'unset' ? <Chip kind="off">{t('settings.conn.missing')}</Chip> : st.curseforge === 'invalid' ? <Chip kind="warn">{t('settings.conn.invalid')}</Chip> : <Chip kind="warn">{t('settings.conn.noAnswer')}</Chip>;
  const sbChip = !st ? <Chip kind="off">{t('settings.conn.checking')}</Chip> : st.supabase === 'ok' ? <Chip kind="ok">{t('settings.conn.ready')}</Chip>
    : st.supabase === 'unset' ? <Chip kind="off">{t('settings.conn.missing')}</Chip> : st.supabase === 'paused' ? <Chip kind="warn">{t('settings.conn.paused')}</Chip>
    : st.supabase === 'badKey' ? <Chip kind="warn">{t('settings.conn.badKey')}</Chip> : <Chip kind="warn">{t('settings.conn.noAnswer')}</Chip>;
  if (!s) return null;
  return <div className="set-grid">
    <section className="card">
      <h2>CurseForge{cfChip}</h2>
      <p className="muted">{t('settings.conn.cfHint')}</p>
      {/* Demo: la llave viene con el programa; no se ve, no se cambia ni se quita. */}
      {s.curseforge.fixed ? <p className="notice">{t('settings.conn.cfFixed')}</p> : <>
      {s.curseforge.set && <Row title={t('settings.current')} hint={t('txt.keySaved')}><button disabled={busy} onClick={() => saveKey('')}>{t('settings.removeKey')}</button></Row>}
      <label>{t('settings.newKey')}<Secret value={key} placeholder={t('settings.keyPlaceholder')} onChange={setKey} /></label>
      <div className="row"><button className="primary" disabled={!key.trim() || busy} onClick={() => saveKey(key)}>{busy ? t('settings.checking') : t('common.save')}</button>
        <a className="btn-link" href="https://console.curseforge.com/" target="_blank" rel="noreferrer">{t('settings.conn.getKey')}</a></div></>}
      {msg && <p className={msg.ok ? 'notice' : 'errors'}>{msg.text}</p>}
    </section>
    <NexusCard />
    <ThunderstoreCard />
    <SteamCard />
    <VpsCard />
    <section className="card">
      <h2>{t('settings.conn.msTitle')}{st?.microsoft === 'ok' ? <Chip kind="ok">{t('settings.conn.configured')}</Chip> : <Chip kind="off">{t('settings.conn.missing')}</Chip>}</h2>
      <ol className="ms-steps">
        <li>{t('apis.ms1')} <a href="https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noreferrer">portal.azure.com</a></li>
        <li>{t('apis.ms2')}</li>
        <li>{t('apis.ms3')} <button className="link" onClick={copy}>{t(copied ? 'apis.copied' : 'apis.copy')}</button></li>
        <li>{t('apis.ms4')} <a href="https://aka.ms/mce-reviewappid" target="_blank" rel="noreferrer">aka.ms/mce-reviewappid</a></li>
      </ol>
      <label>{t('apis.msClientId')}<Secret value={api.msClientId} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" onChange={x => setApi({ ...api, msClientId: x })} /></label>
    </section>
    <section className="card set-wide">
      <h2>{t('settings.conn.sbTitle')}{sbChip}</h2>
      <div className="two">
        <label>{t('apis.sbUrl')}<input value={api.supabaseUrl} placeholder="https://xxxx.supabase.co" onChange={e => setApi({ ...api, supabaseUrl: e.target.value })} /></label>
        <label>{t('apis.sbKey')}<Secret value={api.supabaseAnonKey} placeholder="eyJ…" onChange={x => setApi({ ...api, supabaseAnonKey: x })} /></label>
      </div>
      {st?.supabase === 'paused' && <div className="set-alert"><div><b>{t('settings.conn.pausedTitle')}</b><small>{t('settings.conn.pausedText')}</small></div>
        <a className="btn-primary" href="https://supabase.com/dashboard/projects" target="_blank" rel="noreferrer">{t('settings.conn.openSupabase')}</a></div>}
      <div className="row"><button className="primary" onClick={saveApi}>{t('common.save')}</button><button onClick={check}>{t('settings.conn.recheck')}</button></div>
      {apiMsg && <p className={apiMsg.ok ? 'notice' : 'errors'}>{apiMsg.text}</p>}
    </section>
  </div>;
}

/** Nexus Mods: llave personal (cifrada en este PC), si la cuenta es Premium y el manejador de enlaces nxm://. */
function NexusCard() {
  const { t, i18n } = useTranslation();
  const [st, setSt] = useState<any>(null); const [key, setKey] = useState(''); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const tr = (e: string) => i18n.exists(e) ? t(e) : e;
  useEffect(() => { b.nexusStatus().then((r: any) => r?.error ? setMsg({ ok: false, text: tr(r.error) }) : setSt(r)); }, []);
  const run = async (fn: () => Promise<any>, ok?: string) => {
    setBusy(true); setMsg(null); const r = await fn(); setBusy(false);
    if (r?.error) return setMsg({ ok: false, text: tr(r.error) });
    setSt(r); setKey(''); if (ok) setMsg({ ok: true, text: ok });
  };
  const chip = !st ? <Chip kind="off">{t('settings.conn.checking')}</Chip> : !st.set ? <Chip kind="off">{t('settings.conn.missing')}</Chip>
    : st.error ? <Chip kind="warn">{tr(st.error)}</Chip> : <Chip kind="ok">{t('settings.conn.ready')}</Chip>;
  return <section className="card">
    <h2>Nexus Mods{chip}</h2>
    <p className="muted">{t('nexus.hint')}</p>
    {/* Cuenta de la llave (nombre y si es Premium): así se sabe si se pegó la llave correcta. */}
    {st?.set && st.user && <p className={st.user.premium ? 'notice' : 'muted'}>
      <b>{t(st.user.premium ? 'nexus.accountPremium' : 'nexus.accountFree', { name: st.user.name || '—' })}.</b> {st.user.premium ? t('nexus.premiumNote') : t(st.nxm ? 'nexus.freeNote' : 'nexus.freeNoteOff')}</p>}
    {st?.set && <Row title={t('settings.current')} hint={t('txt.keySaved')}><button disabled={busy} onClick={() => run(() => b.setNexusKey(''), t('settings.removed'))}>{t('settings.removeKey')}</button></Row>}
    <label>{t('nexus.keyLabel')}<Secret value={key} placeholder={t('nexus.keyPlaceholder')} onChange={setKey} /></label>
    <div className="row"><button className="primary" disabled={!key.trim() || busy} onClick={() => run(() => b.setNexusKey(key), t('settings.saved'))}>{busy ? t('settings.checking') : t('common.save')}</button>
      <a className="btn-link" href="https://www.nexusmods.com/settings/api-keys" target="_blank" rel="noreferrer">{t('nexus.getKey')}</a></div>
    {st?.set && st.user && !st.user.premium && <Row title={t('nexus.nxmTitle')} hint={t(st.nxm ? 'nexus.nxmOn' : 'nexus.nxmOff')}>
      <button disabled={busy} onClick={() => run(() => b.nxmRegister(!st.nxm))}>{t(st.nxm ? 'nexus.nxmRemove' : 'nexus.nxmSet')}</button></Row>}
    {st?.remaining != null && <small className="muted">{t('nexus.remaining', { n: st.remaining })}</small>}
    {msg && <p className={msg.ok ? 'notice' : 'errors'}>{msg.text}</p>}
  </section>;
}

/** Mi servidor (VPS): a dónde «Publicar actualización» sube los launchers (en vez de GitHub). URL pública + token cifrado. */
function VpsCard() {
  const { t, i18n } = useTranslation();
  const tr = (e: string) => { const k = e.split(':')[0]; return i18n.exists(k) ? t(k) : e; };
  const [s, setS] = useState<{ url: string; set: boolean; masked: string } | null>(null); const [url, setUrl] = useState(''); const [token, setToken] = useState('');
  const [st, setSt] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Solo cuenta la respuesta de la última prueba: una anterior más lenta (p. ej. la de al abrir, que espera hasta 10 s)
  // ya no pisa el «Lista» de «Probar conexión».
  const [only] = useState(latestOnly);
  // El chip y el mensaje dicen lo mismo: «Lista» solo si el servidor respondió con el token; si no, por qué.
  const check = (say = false) => { setSt(null); if (say) setMsg(null);
    only(b.checkUpdateServer(), (r: unknown) => { const v = vpsChip(r); setSt(v); if (say) setMsg(v === 'ok' ? { ok: true, text: t('vps.testOk') } : { ok: false, text: t(`vps.state.${v}`) }); },
      () => { setSt('noAnswer'); if (say) setMsg({ ok: false, text: t('vps.state.noAnswer') }); }); };
  useEffect(() => { b.getSettings().then((r: any) => { setS(r.vps); setUrl(r.vps?.url ?? ''); }); check(); }, []);
  const save = async (tok?: string) => {
    setBusy(true); setMsg(null); const r = await b.setUpdateServer({ url, token: tok }); setBusy(false);
    if (r?.error) return setMsg({ ok: false, text: tr(r.error) });
    setS(r.vps); setUrl(r.vps.url); setToken(''); setMsg({ ok: true, text: t(tok === '' ? 'settings.removed' : 'txt.saved') }); check(tok !== '');
  };
  const chip = st == null ? <Chip kind="off">{t('settings.conn.checking')}</Chip> : st === 'ok' ? <Chip kind="ok">{t('settings.conn.ready')}</Chip>
    : st === 'unset' || st === 'noToken' ? <Chip kind="off">{t('juegos.conn.optional')}</Chip> : st === 'token' ? <Chip kind="warn">{t('vps.badToken')}</Chip>
    : st === 'url' ? <Chip kind="warn">{t('vps.badUrl')}</Chip> : <Chip kind="warn">{t('settings.conn.noAnswer')}</Chip>;
  if (!s) return null;
  return <section className="card set-wide">
    <h2>{t('vps.title')}{chip}</h2>
    <p className="muted">{t('vps.hint')}</p>
    <div className="two">
      <label>{t('vps.url')}<input value={url} placeholder="https://updates.mexicanland.org" onChange={e => setUrl(e.target.value)} /></label>
      <label>{t('vps.token')}<Secret value={token} placeholder={s.set ? t('txt.keySaved') : t('vps.tokenPlaceholder')} onChange={setToken} /></label>
    </div>
    {s.set && <Row title={t('settings.current')} hint={t('vps.tokenSaved')}><button disabled={busy} onClick={() => save('')}>{t('settings.removeKey')}</button></Row>}
    <div className="row wrap"><button className="primary" disabled={busy || (url.trim() === s.url && !token.trim())} onClick={() => save(token.trim() ? token : undefined)}>{busy ? t('settings.checking') : t('common.save')}</button>
      <button disabled={busy || st == null} onClick={() => check(true)}>{st == null ? t('settings.conn.checking') : t('vps.test')}</button></div>
    <small className="muted">{t('vps.serverHelp')}</small>
    {msg && <p className={msg.ok ? 'notice' : 'errors'}>{msg.text}</p>}
  </section>;
}

/** Llave de firma de las actualizaciones: se crea sola al exportar; aquí se respalda o se trae de otra PC. */
function SigningCard() {
  const { t, i18n } = useTranslation();
  const tr = (e: string) => i18n.exists(e) ? t(e) : e;
  const [set, setSet] = useState<boolean | null>(null); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => b.signingKey('status').then((r: any) => setSet(!!r?.set));
  useEffect(() => { void load(); }, []);
  const run = async (action: 'export' | 'import', warn: string, done: string) => {
    if (!(await confirmDialog(t(warn)))) return;
    setBusy(true); setMsg(null); const r = await b.signingKey(action); setBusy(false);
    if (r?.error) return setMsg({ ok: false, text: tr(r.error) });
    if (r?.ok) { setMsg({ ok: true, text: t(done) }); void load(); }
  };
  return <section className="card set-wide">
    <h2>{t('sign.title')}{set == null ? null : set ? <Chip kind="ok">{t('sign.ready')}</Chip> : <Chip kind="off">{t('sign.notYet')}</Chip>}</h2>
    <p className="muted">{t('sign.hint')}</p>
    <div className="row wrap">
      <button disabled={busy} onClick={() => run('export', 'sign.exportWarn', 'sign.exported')}>{t('sign.export')}</button>
      <button disabled={busy} onClick={() => run('import', 'sign.importWarn', 'sign.imported')}>{t('sign.import')}</button>
    </div>
    {msg && <p className={msg.ok ? 'notice' : 'errors'}>{msg.text}</p>}
  </section>;
}

/** Thunderstore: no usa llave; solo se dice si responde (mods con BepInEx de TCG, Valheim…). */
function ThunderstoreCard() {
  const { t } = useTranslation(); const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => { b.tsStatus().then((r: any) => setOk(!!r?.ok)); }, []);
  return <section className="card">
    <h2>Thunderstore{ok == null ? <Chip kind="off">{t('settings.conn.checking')}</Chip> : ok ? <Chip kind="ok">{t('settings.conn.ready')}</Chip> : <Chip kind="warn">{t('settings.conn.noAnswer')}</Chip>}</h2>
    <p className="muted">{t('juegos.conn.tsHint')}</p>
  </section>;
}

/** Steam Web API (opcional): con llave se lista el Workshop (p. ej. mods de tModLoader para Terraria). Cifrada como las demás. */
function SteamCard() {
  const { t, i18n } = useTranslation();
  const [st, setSt] = useState<any>(null); const [key, setKey] = useState(''); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const tr = (e: string) => i18n.exists(e) ? t(e) : e;
  useEffect(() => { b.steamStatus().then((r: any) => r?.error ? setMsg({ ok: false, text: tr(r.error) }) : setSt(r)); }, []);
  const run = async (value: string, ok: string) => {
    setBusy(true); setMsg(null); const r = await b.setSteamKey(value); setBusy(false);
    if (r?.error) return setMsg({ ok: false, text: tr(r.error) });
    setSt(r); setKey(''); setMsg({ ok: true, text: ok });
  };
  const chip = !st ? <Chip kind="off">{t('settings.conn.checking')}</Chip> : !st.set ? <Chip kind="off">{t('juegos.conn.optional')}</Chip>
    : st.error ? <Chip kind="warn">{tr(st.error)}</Chip> : <Chip kind="ok">{t('settings.conn.ready')}</Chip>;
  return <section className="card">
    <h2>Steam Web API{chip}</h2>
    <p className="muted">{t('juegos.conn.steamHint')}</p>
    {st?.set && <Row title={t('settings.current')} hint={t('txt.keySaved')}><button disabled={busy} onClick={() => run('', t('settings.removed'))}>{t('settings.removeKey')}</button></Row>}
    <label>{t('juegos.conn.steamKey')}<Secret value={key} placeholder="XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX" onChange={setKey} /></label>
    <div className="row"><button className="primary" disabled={!key.trim() || busy} onClick={() => run(key, t('settings.saved'))}>{busy ? t('settings.checking') : t('common.save')}</button>
      <a className="btn-link" href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">{t('juegos.conn.steamGet')}</a></div>
    {msg && <p className={msg.ok ? 'notice' : 'errors'}>{msg.text}</p>}
  </section>;
}

/** Idioma del Builder (8 idiomas en cuadros) y cómo se elige el idioma en los launchers. */
function Language({ i18n }: { i18n: any }) {
  const { t } = useTranslation(); const cur = i18n.resolvedLanguage ?? i18n.language;
  return <div className="set-grid">
    <section className="card">
      <h2>{t('settings.lang.builder')}</h2>
      <div className="lang-grid" role="radiogroup" aria-label={t('settings.lang.builder')}>
        {LANGS.map(l => <button key={l.code} role="radio" aria-checked={cur === l.code} className={cur === l.code ? 'on' : ''} onClick={() => setLang(i18n, l.code)}>
          <i>{l.code.slice(0, 2).toUpperCase()}</i>{l.name}</button>)}
      </div>
    </section>
    <section className="card">
      <h2>{t('settings.lang.launchers')}</h2>
      <Row title={t('settings.lang.system')} hint={t('settings.lang.systemHint')}><Chip kind="ok">{t('settings.lang.always')}</Chip></Row>
      <Row title={t('settings.lang.player')} hint={t('settings.lang.playerHint')}><Chip kind="ok">{t('settings.lang.always')}</Chip></Row>
    </section>
  </div>;
}

/** Avanzado: versión, carpeta de datos, temporales, herramientas y «Zona de cuidado». */
function Advanced({ i18n }: { i18n: any }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState<{ version: string; dataDir: string; cacheBytes: number; devtools?: boolean } | null>(null);
  const load = () => b.appInfo().then(setInfo);
  useEffect(() => { load(); }, []);
  const mb = (n: number) => `${(n / 1048576).toLocaleString(i18n.language, { maximumFractionDigits: 1 })} MB`;
  const clear = async () => { const r = await b.clearCache(); if (r?.error) return alertDialog(r.error); alertDialog(t('settings.adv.freed', { size: mb(r.freed) })); load(); };
  const exportS = async () => {
    const theme = document.documentElement.dataset.theme ?? 'dark';
    const r = await b.exportSettings({ theme, lang: i18n.resolvedLanguage ?? i18n.language, glow: loadGlow() });
    if (r?.error) alertDialog(r.error); else if (r) alertDialog(t('settings.adv.exported'));
  };
  const importS = async () => {
    const r = await b.importSettings(); if (!r) return; if (r.error) return alertDialog(r.error);
    if (typeof r.ui.theme === 'string') applyTheme(r.ui.theme as ThemeId);
    if (typeof r.ui.lang === 'string') setLang(i18n, r.ui.lang);
    if (typeof r.ui.glow === 'boolean') { applyGlow(r.ui.glow); try { localStorage.setItem('glow', r.ui.glow ? 'on' : 'off'); } catch { /* */ } }
    alertDialog(t('settings.adv.imported'));
  };
  const reset = async () => {
    if (!(await confirmDialog(t('settings.adv.resetConfirm')))) return;
    applyTheme('dark'); applyGlow(true); try { localStorage.removeItem('glow'); localStorage.removeItem('lang'); } catch { /* */ }
    await b.wallpaper('clear'); applyWallpaper(null); await b.view('zoomReset'); i18n.changeLanguage(navigator.language);
    alertDialog(t('settings.adv.resetDone'));
  };
  return <div className="set-grid">
    <SigningCard />
    <section className="card">
      <h2>Builder</h2>
      <Row title={t('settings.adv.version')} hint={info ? `Launcher Builder ${info.version}` : '…'} />
      <Row title={t('settings.dataTitle')} hint={info?.dataDir}><button onClick={() => b.openDataDir()}>{t('settings.openData')}</button></Row>
      <Row title={t('settings.adv.temp')} hint={info ? t('settings.adv.tempHint', { size: mb(info.cacheBytes) }) : '…'}>
        <button disabled={!info?.cacheBytes} onClick={clear}>{t('settings.adv.clear')}</button></Row>
    </section>
    <section className="card">
      <h2>{t('settings.view')}</h2>
      {info?.devtools && <Row title={t('settings.devtools')} hint={t('settings.adv.devHint')}><button onClick={() => b.view('devtools')}>{t('settings.adv.open')}</button></Row>}
      <Row title={t('settings.reload')} hint="Ctrl R"><button onClick={() => b.view('reload')}>{t('settings.reload')}</button></Row>
    </section>
    <section className="card set-wide danger-zone">
      <h2>{t('settings.adv.careTitle')}</h2>
      <Row title={t('settings.adv.file')} hint={t('settings.adv.fileHint')}><button onClick={exportS}>{t('settings.adv.export')}</button><button onClick={importS}>{t('settings.adv.import')}</button></Row>
      <Row title={t('settings.adv.reset')} hint={t('settings.adv.resetHint')}><button className="danger outline" onClick={reset}>{t('settings.adv.resetBtn')}</button></Row>
    </section>
  </div>;
}
