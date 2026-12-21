import fs from 'node:fs'; import path from 'node:path';
import AdmZip from 'adm-zip';

export type ModKey = { key: string; label: string; mod: string };
// Claves de traducción que NO son teclas aunque empiecen por "key.".
const NOT_KEYS = /^key\.(categories|category|keyboard|mouse)\./;

/**
 * Teclas que añaden los mods, leídas de sus traducciones (assets/<mod>/lang/en_us.json o es_es.json): en options.txt
 * se guardan como "key_" + clave de traducción. Jar ilegible o sin traducciones → se ignora.
 */
export function readModKeys(jars: string[], lang = 'es_es', wanted: Iterable<string> = []): ModKey[] {
  const out = new Map<string, ModKey>();
  // Teclas que ya están en options.txt aunque su traducción no empiece por "key." (Xaero: gui.xaero_*, Axiom: axiom.keybind.*).
  const want = new Set([...wanted].map(k => k.replace(/^key_/, '')).filter(k => !k.startsWith('key.') || !NOT_KEYS.test(k)));
  for (const jar of jars) {
    let z: AdmZip; try { z = new AdmZip(jar); } catch { continue; }
    for (const e of z.getEntries()) {
      const m = /^assets\/([^/]+)\/lang\/en_us\.json$/i.exec(e.entryName); if (!m) continue;
      let en: Record<string, unknown> = {}, local: Record<string, unknown> = {};
      try { en = JSON.parse(e.getData().toString('utf8')); } catch { continue; }
      const le = z.getEntry(`assets/${m[1]}/lang/${lang}.json`);
      if (le) try { local = JSON.parse(le.getData().toString('utf8')); } catch { /* sin traducción local */ }
      for (const [k, v] of Object.entries(en)) {
        if (!(k.startsWith('key.') || want.has(k)) || NOT_KEYS.test(k) || typeof v !== 'string' || out.has(`key_${k}`)) continue;
        out.set(`key_${k}`, { key: `key_${k}`, label: typeof local[k] === 'string' ? local[k] as string : v, mod: m[1] });
      }
    }
  }
  return [...out.values()].sort((a, b) => a.mod.localeCompare(b.mod) || a.label.localeCompare(b.label)).slice(0, 400);
}

/** .jar de una carpeta (no recursivo). */
export const jarsIn = (dir: string) => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.jar')).map(f => path.join(dir, f)) : [];
