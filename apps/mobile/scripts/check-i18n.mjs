// Revisa las traducciones de la app del celular: todos los idiomas tienen las mismas claves que el español
// y toda clave fija que usa el código (t('m.…')) existe. Uso: node apps/mobile/scripts/check-i18n.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]);
const base = k => k.replace(/_(zero|one|two|few|many|other)$/, '');
const langs = fs.readdirSync(path.join(dir, 'locales')).filter(f => f.endsWith('.json'));
const keys = Object.fromEntries(langs.map(f => [f, new Set(flat(JSON.parse(fs.readFileSync(path.join(dir, 'locales', f), 'utf8'))).map(base))]));
const es = keys['es.json']; let bad = 0;
for (const [f, set] of Object.entries(keys)) {
  const missing = [...es].filter(k => !set.has(k)); const extra = [...set].filter(k => !es.has(k));
  if (missing.length || extra.length) { bad++; console.log(`${f}: faltan ${missing.join(', ') || '—'} · sobran ${extra.join(', ') || '—'}`); }
}
const code = fs.readdirSync(dir).filter(f => /\.tsx?$/.test(f)).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const used = [...new Set([...code.matchAll(/['"](m\.[A-Za-z0-9_.]+)['"]/g)].map(m => m[1]))].filter(k => !k.endsWith('.'));
for (const k of used) if (!es.has(k)) { bad++; console.log(`El código usa ${k} y no está en es.json`); }
// Claves armadas con variables: los valores que puede tomar cada una.
const dyn = { 'm.tab': ['inicio', 'explorar', 'nuevo', 'comunidad', 'novedades', 'cuenta'], 'm.kinds': ['mods', 'modpacks', 'resourcepacks', 'shaderpacks', 'maps', 'addons', 'skins', 'texturepacks', 'scripts'],
  'm.bg.fit': ['auto', 'fill', 'contain'], 'm.bg.hint': ['auto', 'fill', 'contain'], 'm.bg.shape': ['pc', 'tall', 'half'], 'm.cm.tab': ['approved', 'mine', 'review'],
  'm.cm.st': ['en_revision', 'aprobado', 'rechazado', 'oculto'], 'm.cm.act': ['approve', 'reject', 'hide', 'delete'], 'm.editor.after': ['keep', 'minimize', 'close'],
  'm.editor.feat': ['keybinds', 'skin', 'ram', 'options', 'variables'], 'm.editor.fx': ['glow', 'upper', 'animations', 'vignette', 'neon', 'glass'],
  'm.editor.radius': ['square', 'soft', 'round'], 'm.editor.tier': ['auto', 'low', 'medium', 'high'], 'm.explore.sorts': ['downloads', 'relevance', 'updated', 'newest'],
  'm.tpl': ['classic', 'cinematic', 'compact', 'community', 'neon', 'pixel', 'light', 'medieval', 'glass', 'horror', 'survival', 'scifi', 'streamer'] };
for (const [p, list] of Object.entries(dyn)) for (const v of list) if (!es.has(`${p}.${v}`)) { bad++; console.log(`Falta ${p}.${v}`); }
console.log(bad ? `✗ ${bad} problemas` : `✓ ${langs.length} idiomas, ${es.size} claves, ${used.length} usadas en el código`);
process.exit(bad ? 1 : 0);
