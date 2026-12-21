// Comprueba que cada clave de traducción usada en el código existe en los 8 idiomas (Builder, launcher y @lp/ui).
// Si falta en un idioma, i18next cae al inglés o, peor, enseña la clave cruda (como pasó con «help.step.style»).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { STEPS } from '../src/shared/wizard';

const ROOT = resolve(__dirname, '../../..');
const LANGS = ['es', 'en', 'pt-BR', 'fr', 'de', 'it', 'ru', 'zh-CN'];

type Tree = { [k: string]: string | Tree };
const read = (p: string): Tree => JSON.parse(readFileSync(p, 'utf8'));
const merge = (a: Tree, b: Tree): Tree => {
  const out: Tree = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = typeof v === 'object' && typeof out[k] === 'object' ? merge(out[k] as Tree, v) : v;
  return out;
};
const get = (t: Tree, key: string): string | Tree | undefined =>
  key.split('.').reduce<any>((o, k) => (o && typeof o === 'object' ? o[k] : undefined), t);
const leaves = (t: Tree, pre = ''): string[] =>
  Object.entries(t).flatMap(([k, v]) => typeof v === 'object' ? leaves(v, `${pre}${k}.`) : [`${pre}${k}`]);
// i18next resuelve plurales con sufijos (_one, _other…): basta con que exista uno.
const has = (t: Tree, key: string) => typeof get(t, key) === 'string'
  || ['_one', '_other', '_zero'].some(s => typeof get(t, key + s) === 'string');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?)$/.test(n) ? [p] : [];
  });
}

const APPS = {
  builder: { src: ['apps/builder/src', 'packages/ui/src', 'packages/core/src'], locales: 'apps/builder/src/renderer/locales' },
  launcher: { src: ['apps/launcher/src', 'packages/ui/src', 'packages/core/src'], locales: 'apps/launcher/src/renderer/locales' },
};

for (const [app, cfg] of Object.entries(APPS)) {
  const dicts = Object.fromEntries(LANGS.map(l => [l, merge(read(join(ROOT, 'packages/ui/src/locales', `${l}.json`)), read(join(ROOT, cfg.locales, `${l}.json`)))]));
  const namespaces = new Set(LANGS.flatMap(l => Object.keys(dicts[l])));
  const code = cfg.src.flatMap(d => files(join(ROOT, d))).map(f => readFileSync(f, 'utf8')).join('\n');

  // 1) Claves fijas: t('a.b') y textos sueltos 'a.b' cuyo primer trozo es un espacio de nombres (validate.*, errores de main…).
  const fixed = new Set<string>();
  for (const m of code.matchAll(/\bt\(\s*['"]([\w-]+(?:\.[\w-]+)+)['"]/g)) fixed.add(m[1]);
  for (const m of code.matchAll(/['"`]([a-zA-Z][\w-]*(?:\.[\w-]+)+)['"`]/g)) {
    const k = m[1];
    if (namespaces.has(k.split('.')[0]) && LANGS.some(l => has(dicts[l], k))) fixed.add(k);
  }
  // 2) Claves con variable: t(`a.b.${x}`). Todo lo que haya bajo «a.b» en español o inglés debe estar en los 8 idiomas.
  const prefixes = new Set<string>();
  for (const m of code.matchAll(/\bt\(\s*`([\w.-]+)\.\$\{/g)) prefixes.add(m[1]);

  describe(`i18n ${app}`, () => {
    it('las claves fijas existen en los 8 idiomas', () => {
      const missing = [...fixed].flatMap(k => LANGS.filter(l => !has(dicts[l], k)).map(l => `${l}: ${k}`));
      expect(missing).toEqual([]);
    });
    it('las claves con variable existen en los 8 idiomas', () => {
      const missing: string[] = [];
      for (const p of prefixes) {
        const base = new Set(['es', 'en'].flatMap(l => { const v = get(dicts[l], p); return v && typeof v === 'object' ? leaves(v, `${p}.`) : []; }));
        if (!base.size) { missing.push(`(todos): ${p}.*`); continue; }
        for (const k of base) for (const l of LANGS) if (!has(dicts[l], k)) missing.push(`${l}: ${k}`);
      }
      expect(missing).toEqual([]);
    });
    if (app === 'builder') it('cada paso del asistente tiene título y ayuda', () => {
      const missing = STEPS.flatMap(s => [`steps.${s.id}`, `help.step.${s.id}`]).flatMap(k => LANGS.filter(l => !has(dicts[l], k)).map(l => `${l}: ${k}`));
      expect(missing).toEqual([]);
    });
  });
}
