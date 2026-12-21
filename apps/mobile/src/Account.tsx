// Cuenta en el celular (igual que Ajustes → Cuenta de la PC): entrar o crear cuenta; con sesión: foto, nombre, rol,
// correo oculto y verificación, contraseña, correo, equipos (este celular se anota solo), cerrar en otros y eliminar cuenta.
// Arriba de todo, con o sin cuenta: el idioma de la app.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Session } from '@supabase/supabase-js';
import { maskEmail } from '../../../packages/core/src/account/maskEmail';
import { sb } from './cloud';
import { PHONE_KIND, isPhoneDevice } from './communityFiles';
import { ago, chosenLang, LANGS, setLang } from './i18n';

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/; const MAX_AVATAR = 2 * 1024 * 1024;
const weak = (pw: string) => pw.length < 8 || !/[A-Za-zÀ-ÿ]/.test(pw) || !/\d/.test(pw);
/** Nombre de este celular para la lista de equipos (modelo de Android si lo dice el navegador). */
export const phoneName = () => (navigator.userAgent.match(/Android [\d.]+; ([^;)]+)/)?.[1] ?? 'Celular').trim().slice(0, 80);
/** Este celular en la lista de equipos de la cuenta (última vez = al abrir la app). */
export async function touchPhone() {
  const u = (await sb.auth.getSession()).data.session?.user; if (!u) return;
  await sb.from('devices').upsert({ owner: u.id, name: phoneName(), kind: PHONE_KIND, last_seen: new Date().toISOString() }, { onConflict: 'owner,name,kind' });
}

/** Idioma: «El del teléfono» o uno de los 8 (se guarda en el celular). */
export function LanguagePicker() {
  const { t } = useTranslation(); const [v, setV] = useState(chosenLang());
  return <label>{t('m.account.language')}<select value={v} onChange={e => { setV(e.target.value); setLang(e.target.value); }}>
    <option value="">{t('m.account.phoneLanguage')}</option>{LANGS.map(l => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}</select></label>;
}

export function Account({ session }: { session: Session | null }) {
  return session ? <Profile session={session} /> : <SignIn />;
}

function SignIn() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'login' | 'register'>('login'); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState(''); const [msg, setMsg] = useState('');
  const submit = async () => {
    setMsg('');
    if (mode === 'register' && !NAME_RE.test(name.trim())) return setMsg(t('m.account.nameRule'));
    if (mode === 'register' && weak(pw)) return setMsg(t('m.account.pwRule'));
    const r = mode === 'login' ? await sb.auth.signInWithPassword({ email: email.trim(), password: pw })
      : await sb.auth.signUp({ email: email.trim(), password: pw, options: { data: { username: name.trim() } } });
    if (r.error) setMsg(/invalid login/i.test(r.error.message) ? t('m.account.badLogin') : r.error.message);
    else if (mode === 'register' && !r.data.session) setMsg(t('m.account.checkMail'));
    else touchPhone();
  };
  return <section className="page"><h1>{mode === 'login' ? t('m.account.signIn') : t('m.account.register')}</h1>
    <p className="muted">{t('m.account.sameAccount')}</p>
    {mode === 'register' && <label>{t('m.account.creatorName')}<input value={name} maxLength={16} autoCapitalize="none" autoCorrect="off" onChange={e => setName(e.target.value)} /></label>}
    <label>{t('m.account.email')}<input type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>{t('m.account.password')}<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} /></label>
    {msg && <p className="error" role="alert">{msg}</p>}
    <button className="primary" onClick={submit}>{mode === 'login' ? t('m.account.signIn') : t('m.account.register')}</button>
    <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? t('m.account.noAccount') : t('m.account.haveAccount')}</button>
    <p className="muted">{t('m.account.exploreFree')}</p>
    <LanguagePicker />
  </section>;
}

type Prof = { name: string; role: string; avatar: string | null; avatarPath: string | null };
type Dev = { id: string; name: string; kind: string; last_seen: string };

function Profile({ session }: { session: Session }) {
  const { t } = useTranslation();
  const u = session.user;
  const [p, setP] = useState<Prof | null>(null); const [devs, setDevs] = useState<Dev[]>([]);
  const [showEmail, setShowEmail] = useState(false); const [name, setName] = useState('');
  const [pw, setPw] = useState({ cur: '', next: '', rep: '' }); const [mail, setMail] = useState(''); const [del, setDel] = useState('');
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string } | undefined>>({});
  const say = (k: string, ok: boolean, text: string) => setMsg(m => ({ ...m, [k]: { ok, text } }));
  const photo = useRef<HTMLInputElement>(null);
  const load = async () => {
    const r = (await sb.from('profiles').select('name,role,avatar_url').eq('id', u.id).maybeSingle()).data ?? {} as any;
    const avatar = r.avatar_url ? (await sb.storage.from('avatars').createSignedUrl(r.avatar_url, 3600)).data?.signedUrl ?? null : null;
    setP({ name: r.name || u.user_metadata?.username || '', role: r.role ?? 'creator', avatar, avatarPath: r.avatar_url ?? null }); setName(r.name || u.user_metadata?.username || '');
    await touchPhone(); setDevs(((await sb.from('devices').select('id,name,kind,last_seen').order('last_seen', { ascending: false })).data ?? []) as Dev[]);
  };
  useEffect(() => { load(); }, [u.id]);
  const run = async (k: string, fn: () => Promise<string | void>) => {
    setBusy(k); setMsg(m => ({ ...m, [k]: undefined }));
    try { const r = await fn(); if (r) say(k, true, r); } catch (e) { say(k, false, (e as Error).message); }
    setBusy('');
  };
  const chk = (r: { error: any }) => { if (r.error) throw new Error(r.error.message); };
  const isThis = (d: Dev) => isPhoneDevice(d) && d.name === phoneName();
  if (!p) return <section className="page"><h1>{t('m.account.title')}</h1><p className="muted">{t('m.common.loading')}</p><LanguagePicker /></section>;

  return <section className="page"><h1>{t('m.account.title')}</h1>
    <div className="acc-top">
      {p.avatar ? <img className="avatar" src={p.avatar} alt="" /> : <span className="avatar">{(p.name || '?').slice(0, 1).toUpperCase()}</span>}
      <div><b>{p.name}</b><span className={`chip-s ${p.role === 'admin' ? 'aprobado' : ''}`}>{p.role === 'admin' ? t('m.account.admin') : t('m.account.creator')}</span></div>
    </div>
    <div className="row-btns">
      <button disabled={!!busy} onClick={() => photo.current?.click()}>{p.avatar ? t('m.account.changePhoto') : t('m.account.addPhoto')}</button>
      {p.avatarPath && <button className="link" disabled={!!busy} onClick={() => run('photo', async () => {
        chk(await sb.storage.from('avatars').remove([p.avatarPath!])); chk(await sb.from('profiles').update({ avatar_url: null }).eq('id', u.id)); await load(); })}>{t('m.account.removePhoto')}</button>}
    </div>
    <input ref={photo} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
      run('photo', async () => {
        if (!/^image\/(png|jpeg|webp)$/.test(f.type)) throw new Error(t('m.account.photoType')); if (f.size > MAX_AVATAR) throw new Error(t('m.account.photoSize'));
        const path = `${u.id}/avatar.${f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'}`;
        chk(await sb.storage.from('avatars').upload(path, await f.arrayBuffer(), { contentType: f.type, upsert: true }));
        chk(await sb.from('profiles').update({ avatar_url: path }).eq('id', u.id));
        if (p.avatarPath && p.avatarPath !== path) await sb.storage.from('avatars').remove([p.avatarPath]);
        await load(); return t('m.account.photoDone');
      }); }} />
    {msg.photo && <p className={msg.photo.ok ? 'ok' : 'error'}>{msg.photo.text}</p>}

    <LanguagePicker />

    <label>{t('m.account.creatorName')}<input value={name} maxLength={16} autoCapitalize="none" autoCorrect="off" onChange={e => setName(e.target.value)} /></label>
    <button disabled={!!busy || name.trim() === p.name} onClick={() => run('name', async () => {
      if (!NAME_RE.test(name.trim())) throw new Error(t('m.account.nameRule'));
      chk(await sb.from('profiles').update({ name: name.trim() }).eq('id', u.id)); chk(await sb.auth.updateUser({ data: { username: name.trim() } })); await load(); return t('m.account.saved'); })}>{t('m.account.saveName')}</button>
    {msg.name && <p className={msg.name.ok ? 'ok' : 'error'}>{msg.name.text}</p>}

    <div className="row-card static"><span className="grow"><b>{t('m.account.email')}</b><small>{showEmail ? u.email : maskEmail(u.email)}{u.new_email ? ` · ${t('m.account.pendingTo', { email: u.new_email })}` : ''}</small></span>
      <button onClick={() => setShowEmail(v => !v)}>{showEmail ? t('m.account.hide') : t('m.account.show')}</button></div>
    <small className={u.email_confirmed_at && !u.new_email ? 'ok' : 'error'}>{u.email_confirmed_at && !u.new_email ? t('m.account.verified') : t('m.account.notVerified')}</small>
    {(!u.email_confirmed_at || u.new_email) && <button disabled={!!busy} onClick={() => run('resend', async () => {
      chk(u.new_email ? await sb.auth.resend({ type: 'email_change', email: u.new_email }) : await sb.auth.resend({ type: 'signup', email: u.email! })); return t('m.account.resent'); })}>{t('m.account.resend')}</button>}
    {msg.resend && <p className={msg.resend.ok ? 'ok' : 'error'}>{msg.resend.text}</p>}

    <h2>{t('m.account.security')}</h2>
    <label>{t('m.account.pwCurrent')}<input type="password" autoComplete="current-password" value={pw.cur} onChange={e => setPw({ ...pw, cur: e.target.value })} /></label>
    <label>{t('m.account.pwNew')}<input type="password" autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} /></label>
    <label>{t('m.account.pwRepeat')}<input type="password" autoComplete="new-password" value={pw.rep} onChange={e => setPw({ ...pw, rep: e.target.value })} /></label>
    {pw.next && pw.rep && pw.next !== pw.rep && <p className="error">{t('m.account.pwMismatch')}</p>}
    <button disabled={!!busy || !pw.cur || !pw.next || pw.next !== pw.rep} onClick={() => run('pw', async () => {
      if (weak(pw.next)) throw new Error(t('m.account.pwRule'));
      const r = await sb.auth.signInWithPassword({ email: u.email!, password: pw.cur }); if (r.error) throw new Error(t('m.account.pwWrong'));
      chk(await sb.auth.updateUser({ password: pw.next })); setPw({ cur: '', next: '', rep: '' }); return t('m.account.pwDone'); })}>{t('m.account.pwChange')}</button>
    {msg.pw && <p className={msg.pw.ok ? 'ok' : 'error'}>{msg.pw.text}</p>}
    <label>{t('m.account.newEmail')}<input type="email" autoComplete="email" autoCapitalize="none" value={mail} onChange={e => setMail(e.target.value)} /></label>
    <button disabled={!!busy || !mail.trim()} onClick={() => run('mail', async () => {
      chk(await sb.auth.updateUser({ email: mail.trim().toLowerCase() })); const m = mail.trim(); setMail(''); return t('m.account.mailSent', { email: m }); })}>{t('m.account.changeEmail')}</button>
    {msg.mail && <p className={msg.mail.ok ? 'ok' : 'error'}>{msg.mail.text}</p>}

    <h2>{t('m.account.devices')}</h2>
    {devs.map(d => <div key={d.id} className="row-card static"><span className="mini" aria-hidden>{d.kind === 'pc' ? '🖥' : '📱'}</span>
      <span className="grow"><b>{d.name}{isThis(d) ? ` · ${t('m.account.thisPhone')}` : ''}</b><small>{d.kind === 'pc' ? 'PC' : t('m.account.phone')} · {ago(d.last_seen)}</small></span></div>)}
    {devs.some(d => !isThis(d)) && <button disabled={!!busy} onClick={() => confirm(t('m.account.othersConfirm')) && run('devs', async () => {
      chk(await sb.auth.signOut({ scope: 'others' }));
      const others = devs.filter(d => !isThis(d)).map(d => d.id); if (others.length) chk(await sb.from('devices').delete().in('id', others));
      await load(); return t('m.account.othersDone'); })}>{t('m.account.signOutOthers')}</button>}
    {msg.devs && <p className={msg.devs.ok ? 'ok' : 'error'}>{msg.devs.text}</p>}
    <button onClick={() => sb.auth.signOut({ scope: 'local' })}>{t('m.account.signOut')}</button>

    <div className="pc-only"><b>{t('m.account.exportTitle')}</b><small>{t('m.account.exportText')}</small></div>
    <div className="danger-zone">
      <h2>{t('m.account.deleteTitle')}</h2>
      <p className="muted">{t('m.account.deleteText')}</p>
      <label>{t('m.account.deleteType', { word: t('m.account.deleteWord') })}<input value={del} autoCapitalize="characters" autoComplete="off" onChange={e => setDel(e.target.value)} /></label>
      <button className="danger" disabled={!!busy || del.trim().toUpperCase() !== t('m.account.deleteWord').toUpperCase()} onClick={() => confirm(t('m.account.deleteConfirm')) && run('del', async () => {
        const r = await sb.functions.invoke('delete-account', { body: { confirm: 'ELIMINAR' } }); if (r.error) throw new Error(t('m.account.deleteFail'));
        await sb.auth.signOut({ scope: 'local' }); })}>{t('m.account.deleteBtn')}</button>
      {msg.del && <p className={msg.del.ok ? 'ok' : 'error'}>{msg.del.text}</p>}
    </div>
  </section>;
}
