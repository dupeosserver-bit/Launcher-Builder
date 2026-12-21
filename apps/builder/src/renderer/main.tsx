/// <reference types="vite/client" />
import { createRoot } from 'react-dom/client';
import { initI18n, matchLang, LANGS, DialogHost, applyTheme, loadTheme, applyWallpaper } from '@lp/ui';
import '@lp/ui/src/theme.css';
import '@lp/ui/src/series.css';   // estilo de la serie para la vista previa del launcher (plantillas)
import { App } from './App';
import './styles.css';

applyTheme(loadTheme(), false);   // tema elegido en Ajustes → Apariencia
try { if (localStorage.getItem('glow') === 'off') document.documentElement.classList.add('no-glow'); } catch { /* sin almacenamiento */ }   // «Brillo de fondo»
(window as any).b.wallpaper('get').then((w: any) => w && !w.error && applyWallpaper(w.url, w.dim));

// Idioma: el elegido en Ajustes (guardado en este PC) o el del sistema.
const saved = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })();
// 0.2.36: solo se cargan el idioma en uso y los de respaldo (inglés y español), no los 8 (≈ 600 KB menos al abrir).
// Al elegir otro en Ajustes, su archivo se carga antes de cambiar.
const locales = import.meta.glob('./locales/*.json', { import: 'default' }) as Record<string, () => Promise<object>>;
const file = (code: string) => `./locales/${code}.json`;
const codeOf = (l: string) => matchLang([l]);
const lang = saved && LANGS.some(l => l.code === saved) ? saved : matchLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
const loadLocales = async (codes: string[]) => Object.fromEntries(await Promise.all([...new Set(codes)].filter(c => locales[file(c)])
  .map(async c => [file(c), await locales[file(c)]()] as const)));
const first = [...new Set([lang, 'en', 'es'])];
// Ojo: @lp/ui ya trae sus textos comunes de los 8 idiomas, así que «hasResourceBundle» siempre dice que sí: se lleva la cuenta aquí.
const loaded = new Set<string>(first);
const i18nReady = loadLocales(first).then(files => {
  const i18n = initI18n(files, saved);
  const change = i18n.changeLanguage.bind(i18n);
  i18n.changeLanguage = (async (l?: string, cb?: any) => {
    const c = l ? codeOf(l) : ''; if (c && !loaded.has(c)) {
      const more = await loadLocales([c]).catch(() => null);
      if (more) { loaded.add(c); for (const v of Object.values(more)) i18n.addResourceBundle(c, 'translation', v, true, true); }
    }
    return change(l, cb);
  }) as typeof i18n.changeLanguage;
});

// Franja superior propia (la ventana no tiene barra de Windows): se arrastra para mover la ventana y
// los botones minimizar/maximizar/cerrar de Windows se pintan encima con los colores del tema actual.
const hex = (css: string) => { const m = css.match(/\d+(\.\d+)?/g); if (!m) return null;
  return '#' + m.slice(0, 3).map(n => Math.round(Number(n)).toString(16).padStart(2, '0')).join(''); };
const syncTitlebar = () => {
  const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--bg);color:var(--muted)';
  document.body.appendChild(probe); const cs = getComputedStyle(probe);
  const bg = hex(cs.backgroundColor), fg = hex(cs.color); probe.remove();
  if (bg && fg) (window as any).b.titlebar(bg, fg);
};
new MutationObserver(syncTitlebar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
syncTitlebar();
void i18nReady.finally(() => createRoot(document.getElementById('root')!).render(<><div className="titlebar" aria-hidden /><App /><DialogHost /></>));
