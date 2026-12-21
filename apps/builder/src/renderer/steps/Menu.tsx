import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Help, alertDialog } from '@lp/ui';
import { b, type StepProps } from '../api';

type Login = NonNullable<StepProps['draft']['launcherUi']['login']>;

/** Acepta «https://discord.gg/abc», «discord.com/invite/abc» o solo el código; devuelve el código o null. */
export function parseDiscordInvite(input: string): string | null {
  const s = input.trim(); if (!s) return null;
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,32})\/?$/.exec(s) ?? /^([A-Za-z0-9-]{2,32})$/.exec(s);
  return m ? m[1] : null;
}

// La RAM ya no va aquí: el jugador puede cambiarla salvo que el creador la bloquee en el paso RAM.
const FEATURES = ['keybinds', 'skin', 'options', 'variables'] as const;

export function Menu({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const ui = draft.launcherUi; const f = ui.features;
  return <div>
    <label>{t('menu.server')}<input value={ui.server ?? ''} placeholder="play.mi-servidor.net" maxLength={253}
      onChange={e => set({ ...draft, launcherUi: { ...ui, server: e.target.value.trim() || undefined } })} />
      <Help text={t('menu.serverHelp')} /></label>
    <label className="check"><input type="checkbox" checked={ui.enabled} onChange={() => set({ ...draft, launcherUi: { ...ui, enabled: !ui.enabled } })} /> {t('menu.brandScreen')}</label><Help text={t('help.menuEnabled')} />
    <label>{t('menu.windowTitle')}<input value={ui.title ?? ''} placeholder={draft.name} onChange={e => set({ ...draft, launcherUi: { ...ui, title: e.target.value || undefined } })} /><Help text={t('help.windowTitle')} /></label>
    <label>{t('menu.afterLaunch')}<select value={ui.afterLaunch ?? 'minimize'} onChange={e => set({ ...draft, launcherUi: { ...ui, afterLaunch: e.target.value as 'keep' } })}>
      {(['minimize', 'close', 'keep'] as const).map(k => <option key={k} value={k}>{t(`menu.after.${k}`)}</option>)}</select>
      <Help text={t('help.afterLaunch')} /></label>
    <h3>{t('menu.features')}</h3>
    {FEATURES.map(k => <div key={k}><label className="check"><input type="checkbox" checked={f[k]}
      onChange={() => set({ ...draft, launcherUi: { ...ui, features: { ...f, [k]: !f[k] } } })} /> {t(`menu.f.${k}`)}</label>
      <Help text={t(`help.feature.${k}`)} /></div>)}
    <LoginOptions id={id} draft={draft} set={set} />
    <label className="check"><input type="checkbox" checked={draft.performance.playerCanChoose}
      onChange={() => set({ ...draft, performance: { ...draft.performance, playerCanChoose: !draft.performance.playerCanChoose } })} />
      {t('menu.playerTier')}</label><Help text={t('help.playerTier')} />
  </div>;
}

// Pantalla de entrada del launcher: tarjetas (clásica), barra o armada con bloques (paso «Diseño del Menú»).
function LoginOptions({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const ui = draft.launcherUi;
  const lg: Login = ui.login ?? { style: 'cards', languages: true };
  const put = (p: Partial<Login>) => set({ ...draft, launcherUi: { ...ui, login: { ...lg, ...p } } });
  const [invite, setInvite] = useState(lg.discordInvite ?? '');
  const bad = !!invite.trim() && !parseDiscordInvite(invite);
  const [mascot, setMascot] = useState<string | undefined>();
  useEffect(() => { b.branding(id).then((r: { mascot?: string }) => setMascot(r.mascot)); }, [id]);
  const pick = async () => {
    const r = await b.pickImage(id, 'mascot'); if (!r) return;
    if (r.error) return alertDialog(r.error);
    set(r.draft); setMascot(r.url);
  };
  const clear = async () => {
    const d = await b.clearImage(id, 'mascot');
    if (d.error) return alertDialog(d.error);
    set(d); setMascot(undefined);
  };
  return <>
    <h3>{t('menu.loginTitle')}</h3>
    <label>{t('menu.loginStyle')}<select value={lg.style} onChange={e => put({ style: e.target.value as Login['style'] })}>
      <option value="cards">{t('menu.loginCards')}</option>
      <option value="bar">{t('menu.loginBar')}</option>
      <option value="blocks">{t('menu.loginBlocks')}</option>
    </select><Help text={t('menu.loginHelp')} /></label>
    {lg.style !== 'cards' && <>
      <label>{t('menu.discord')}<input value={invite} placeholder="https://discord.gg/…" maxLength={80}
        onChange={e => { setInvite(e.target.value); const c = parseDiscordInvite(e.target.value); if (c || !e.target.value.trim()) put({ discordInvite: c ?? undefined }); }} />
        <Help text={t('menu.discordHelp')} /></label>
      {bad && <p className="errors">{t('menu.discordBad')}</p>}
      <label className="check"><input type="checkbox" checked={lg.languages !== false} onChange={() => put({ languages: lg.languages === false })} /> {t('menu.loginLangs')}</label>
      <div style={{ marginBottom: 12 }}>
        <b>{t('menu.mascot')}</b><Help text={t('menu.mascotHelp')} />
        {mascot && <img className="preview" src={mascot} alt="" />}<br />
        <div className="row">
          <button onClick={pick}>{mascot ? t('brand.change') : t('brand.pick')}</button>
          {mascot && <button onClick={clear}>{t('common.remove')}</button>}
        </div>
      </div>
    </>}
  </>;
}
