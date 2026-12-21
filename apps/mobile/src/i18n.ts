// Idioma del celular: el que elija la persona en Cuenta (se guarda aquí) o, si no eligió, el del teléfono.
// Textos de la app en ./locales (clave «m.*»); los del lienzo del menú vienen de @lp/ui. Lo que falte cae al inglés.
import { initI18n, i18n, LANGS, matchLang } from '@lp/ui';
import { KeyError } from './sources';

const KEY = 'lb-idioma';
const files = import.meta.glob('./locales/*.json', { eager: true, import: 'default' }) as Record<string, object>;
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

initI18n(files, saved());

export { LANGS, i18n };
/** '' = el del teléfono. */
export const chosenLang = () => saved() ?? '';
export function setLang(code: string) {
  try { if (code) localStorage.setItem(KEY, code); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  void i18n.changeLanguage(code || matchLang(navigator.languages?.length ? navigator.languages : [navigator.language]));
}

/** Números cortos con el formato del idioma: 286,2 M · 12 k. */
export function short(n: number) {
  const f = (v: number, d: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: d });
  return n >= 1e6 ? `${f(n / 1e6, 1)} M` : n >= 1e3 ? `${f(n / 1e3, 0)} k` : f(n, 0);
}
/** «hace 5 min», «5 min ago»… con Intl (sirve en los 8 idiomas). */
export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' });
  return m < 1 ? rtf.format(0, 'second') : m < 60 ? rtf.format(-m, 'minute') : m < 1440 ? rtf.format(-Math.round(m / 60), 'hour') : rtf.format(-Math.round(m / 1440), 'day');
}
/** Texto de un error en el idioma del celular (los nuestros vienen como clave m.err.*). */
export const errText = (e: unknown) => e instanceof KeyError ? i18n.t(e.message, e.vars) : (e as Error)?.message ?? String(e);
export const date =(iso: string) => new Date(iso).toLocaleDateString(i18n.language);
export const dateTime = (iso: string) => new Date(iso).toLocaleString(i18n.language);
