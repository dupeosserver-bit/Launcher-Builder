/// <reference types="vite/client" />
// i18n común a Builder y launcher. Añadir un idioma = añadirlo a LANGS y crear su <código>.json en
// packages/ui/src/locales y en las carpetas locales/ de cada app (lo que falte cae al inglés).
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

export const LANGS = [
  { code: 'es', name: 'Español' }, { code: 'en', name: 'English' }, { code: 'pt-BR', name: 'Português (Brasil)' },
  { code: 'fr', name: 'Français' }, { code: 'de', name: 'Deutsch' }, { code: 'it', name: 'Italiano' },
  { code: 'ru', name: 'Русский' }, { code: 'zh-CN', name: '简体中文' },
] as const;
export type Lang = (typeof LANGS)[number]['code'];

/** Idioma soportado más cercano a uno del sistema ("pt-PT" → "pt-BR", "zh-TW" → "zh-CN", "es-MX" → "es"). */
export function matchLang(wanted: readonly string[]): Lang {
  for (const w of wanted) {
    const exact = LANGS.find(l => l.code.toLowerCase() === w.toLowerCase()); if (exact) return exact.code;
    const pre = LANGS.find(l => l.code.split('-')[0] === w.toLowerCase().split('-')[0]); if (pre) return pre.code;
  }
  return 'en';
}

const shared = import.meta.glob('./locales/*.json', { eager: true, import: 'default' }) as Record<string, object>;
const byCode = (files: Record<string, object>) => Object.fromEntries(Object.entries(files).map(([p, v]) => [p.replace(/^.*\/(.+)\.json$/, '$1'), v]));

/** files: resultado de import.meta.glob('./locales/*.json') de la app. saved: idioma guardado por el usuario, si hay. */
export function initI18n(files: Record<string, object>, saved?: string | null): typeof i18n {
  const app = byCode(files); const common = byCode(shared);
  const lng = saved && LANGS.some(l => l.code === saved) ? saved : matchLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
  i18n.use(initReactI18next).init({ lng, fallbackLng: ['en', 'es'], interpolation: { escapeValue: false }, resources: {}, returnNull: false });
  for (const { code } of LANGS) {
    if (common[code]) i18n.addResourceBundle(code, 'translation', common[code], true, true);
    if (app[code]) i18n.addResourceBundle(code, 'translation', app[code], true, true);
  }
  document.documentElement.lang = lng;
  i18n.on('languageChanged', (l: string) => { document.documentElement.lang = l; });
  return i18n;
}

export { i18n };
