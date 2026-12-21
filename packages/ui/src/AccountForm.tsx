import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isValidEmail, isValidUsername, passwordProblems } from '@lp/core/src/account/validate';

export type AccountUser = { email: string; username: string };
type Result = { user?: AccountUser | null; error?: string };
/** Puente al AuthService del proceso principal (Supabase del creador; sin configurar responde notConfigured). */
export type AccountApi = { current(): Promise<Result>; register(email: string, pw: string, username: string): Promise<Result>;
  login(email: string, pw: string): Promise<Result>; logout(): Promise<Result> };

/** Registro / inicio / cierre de sesión con nombre, correo y contraseña. */
export function AccountForm({ api, onUser }: { api: AccountApi; onUser?: (u: AccountUser | null) => void }) {
  const { t } = useTranslation();
  const [user, setUser] = useState<AccountUser | null | undefined>(undefined); const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [touched, setTouched] = useState(false);
  const [off, setOff] = useState(false);
  useEffect(() => { api.current().then(r => { if (r.error === 'account.errors.notConfigured') setOff(true); setUser(r.user ?? null); }); }, []);
  const done = (u: AccountUser | null) => { setUser(u); onUser?.(u); };

  const rules = passwordProblems(pw); const reg = mode === 'register';
  const canSubmit = isValidEmail(email) && (reg ? isValidUsername(name) && !rules.length && pw === pw2 : pw.length > 0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true); setError(null); if (!canSubmit) return;
    setBusy(true); const r = reg ? await api.register(email, pw, name) : await api.login(email, pw); setBusy(false);
    if (r.error) return setError(r.error);
    setPw(''); setPw2(''); done(r.user ?? null);
  };
  if (user === undefined) return null;
  if (off) return <p className="warn-box">{t('account.errors.notConfigured')}</p>;
  if (user) return <div className="lp-account">
    <p>{t('account.loggedAs', { name: user.username, email: user.email })}</p>
    <button onClick={async () => { await api.logout(); setEmail(''); setTouched(false); done(null); }}>{t('account.logout')}</button>
  </div>;
  return <form className="lp-account lp-form" onSubmit={submit} noValidate>
    <div className="lp-seg">{(['login', 'register'] as const).map(m =>
      <button type="button" key={m} className={mode === m ? 'on' : ''} onClick={() => { setMode(m); setError(null); setTouched(false); }}>{t(`account.${m}`)}</button>)}</div>
    {reg && <label>{t('account.username')}<input value={name} maxLength={16} autoComplete="nickname" onChange={e => setName(e.target.value)} placeholder="Steve" /></label>}
    {reg && touched && !isValidUsername(name) && <small className="lp-bad">{t('account.errors.username')}</small>}
    <label>{t('account.email')}<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} onBlur={() => setTouched(true)} /></label>
    {touched && !isValidEmail(email) && <small className="lp-bad">{t('account.errors.email')}</small>}
    <label>{t('account.password')}<input type="password" autoComplete={reg ? 'new-password' : 'current-password'} value={pw} onChange={e => setPw(e.target.value)} /></label>
    {reg && <>
      <ul className="lp-rules">{['account.rules.length', 'account.rules.letter', 'account.rules.number'].map(r =>
        <li key={r} className={rules.includes(r) ? '' : 'ok'}>{rules.includes(r) ? '○' : '●'} {t(r)}</li>)}</ul>
      <label>{t('account.password2')}<input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></label>
      {touched && pw2 !== pw && <small className="lp-bad">{t('account.errors.mismatch')}</small>}
    </>}
    {error && <div className="lp-error">{t(error)}</div>}
    <button className="primary" type="submit" disabled={busy || !canSubmit}>{t(reg ? 'account.register' : 'account.login')}</button>
  </form>;
}
