// Marco del Builder con el menú lateral del diseño nuevo (Principal / Herramientas / Sistema).
import { useEffect, useState, type ReactNode } from 'react';
import { b } from '../api';
import { onProfile } from '../profile';
import { useTranslation } from 'react-i18next';
// El logo vive en UN solo archivo (provisional hasta que Yahir elija uno): apps/builder/build/logo.svg
import logoUrl from '../../../build/logo.svg?url';

export type Section = 'home' | 'projects' | 'community' | 'games' | 'import' | 'search' | 'news' | 'publish' | 'settings' | 'help';

const IC: Record<Section, ReactNode> = {
  home: <path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" />,
  projects: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  community: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><circle cx="17.5" cy="9" r="2.6" /><path d="M17 14.6c2.4.2 4 1.8 4.5 4.6" /></>,
  games: <><rect x="2" y="7" width="20" height="11" rx="5" /><path d="M7 11v3M5.5 12.5h3M16 12h.01M18 14h.01" /></>,
  import: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  news: <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>,
  publish: <path d="M12 20V9M7 14l5-5 5 5M5 4h14" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
};

export function NavIcon({ id, size = 18 }: { id: Section; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{IC[id]}</svg>;
}

const GROUPS: { title: string; items: Section[] }[] = [
  { title: 'nav.main', items: ['home', 'projects', 'community', 'games', 'import'] },
  { title: 'nav.tools', items: ['search', 'news', 'publish'] },
  { title: 'nav.system', items: ['settings', 'help'] },
];

export function Shell({ active, onGo, onAccount, counts = {}, children }: {
  active: Section; onGo: (s: Section) => void; onAccount: () => void; counts?: Partial<Record<Section, string | number>>; children: ReactNode;
}) {
  const { t } = useTranslation();
  // Tarjeta de la cuenta al pie del menú (como en el diseño): lleva a Ajustes → Cuenta.
  const [who, setWho] = useState<string | null>(null);
  // Rol en la nube («admin» o «creator»): el admin ve «Administrador» en la tarjeta.
  const [role, setRole] = useState<string | null>(null);
  // Foto de perfil (enlace firmado de la nube). Antes la tarjeta solo leía el nombre local y nunca la foto.
  const [avatar, setAvatar] = useState<string | null>(null);
  useEffect(() => {
    b.account.current().then((r: any) => setWho(r?.user?.username ?? null)).catch(() => {});
    b.myRole().then((r: any) => setRole(typeof r === 'string' ? r : null)).catch(() => {});
  }, [active]);
  // Al entrar con una cuenta se pide el perfil (sin nube responde con error y queda la inicial).
  useEffect(() => {
    if (!who) { setAvatar(null); return; }
    b.acc.profile().then((r: any) => { if (r && !r.error) setAvatar(r.avatar ?? null); }).catch(() => {});
  }, [who]);
  // Cambios hechos en Ajustes → Cuenta (poner/quitar foto, salir) llegan al momento.
  useEffect(() => onProfile(p => { setAvatar(p?.avatar ?? null); if (!p) setWho(null); }), []);
  return <div className="shell">
    <nav className="side" aria-label={t('nav.label')}>
      <div className="side-logo"><img src={logoUrl} alt="" width={28} height={28} />Launcher Builder</div>
      {GROUPS.map(g => <div key={g.title} className="side-group">
        <div className="side-title">{t(g.title)}</div>
        {g.items.map(s => <button key={s} data-tour={`nav-${s}`} className={`side-link${s === active ? ' on' : ''}`} aria-current={s === active ? 'page' : undefined} onClick={() => onGo(s)}>
          <NavIcon id={s} /><span>{t(`nav.${s}`)}</span>{counts[s] != null && <em>{counts[s]}</em>}
        </button>)}
      </div>)}
      {/* La tarjeta lleva a Ajustes → Cuenta; el «?» de al lado abre Ayuda. */}
      <div className="side-me-wrap">
        <button className="side-me" onClick={onAccount}>
          {avatar ? <img className="side-avatar" src={avatar} alt="" onError={() => setAvatar(null)} />
            : <i aria-hidden>{who ? who.slice(0, 1).toUpperCase()
              : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6" /></svg>}</i>}
          <span><b>{who ?? t('nav.noAccount')}</b><small>{who ? t(role === 'admin' ? 'nav.admin' : 'nav.creator') : t('nav.signIn')}</small></span>
        </button>
        <button className="side-help" aria-label={t('txt.helpBtn')} title={t('txt.helpBtn')} onClick={() => onGo('help')}>?</button>
      </div>
    </nav>
    <main className="shell-main">{children}</main>
  </div>;
}

/** Secciones del menú que todavía no están construidas. */
export function Soon({ section }: { section: Section }) {
  const { t } = useTranslation();
  return <div className="page soon"><NavIcon id={section} size={36} /><h1>{t(`nav.${section}`)}</h1><p className="muted">{t('nav.soonText')}</p></div>;
}
