// ¿Un .jar suelto sirve para la versión y el loader de la instancia? Se lee lo que declara el propio mod.
import AdmZip from 'adm-zip';
import type { LoaderType } from '../pack/schema';

export type ModMeta = { loaders: string[]; minecraft?: string };
export type Incompat = 'loader' | 'version';

/** Loader(s) y versiones de Minecraft que declara el jar. Jar ilegible o sin metadatos → loaders vacío. */
export function readModMeta(jarPath: string): ModMeta {
  try {
    const z = new AdmZip(jarPath); const loaders: string[] = []; let minecraft: string | undefined;
    const fabric = z.getEntry('fabric.mod.json');
    if (fabric) {
      loaders.push('fabric');
      const mc = JSON.parse(fabric.getData().toString('utf8')).depends?.minecraft;
      if (typeof mc === 'string') minecraft = mc; else if (Array.isArray(mc)) minecraft = mc.join(' || ');
    }
    for (const [name, loader] of [['META-INF/neoforge.mods.toml', 'neoforge'], ['META-INF/mods.toml', 'forge']] as const) {
      const e = z.getEntry(name); if (!e) continue; loaders.push(loader);
      const m = /modId\s*=\s*["']minecraft["'][\s\S]*?versionRange\s*=\s*["']([^"']+)["']/.exec(e.getData().toString('utf8'));
      if (m && !minecraft) minecraft = m[1];
    }
    return { loaders, minecraft };
  } catch { return { loaders: [] }; }
}

// 1.20.1 → [1,20,1]; "1.20-alpha" → [1,20]. Cualquier cosa rara → null (no se puede decidir).
const nums = (v: string) => { const p = v.trim().split('-')[0].split('.'); return p.every(x => /^\d+$/.test(x)) ? p.map(Number) : null; };
const cmp = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0); return 0; };

/** Rango de Forge/NeoForge ("[1.20.1,1.21)", "[1.20,)", "[1.20.1]") o de Fabric (">=1.20 <1.21", "1.20.x", "~1.20.1", "||"). Rango ilegible → true. */
export function versionInRange(version: string, range: string): boolean {
  const v = nums(version); if (!v) return true;
  const r = range.trim(); if (!r || r === '*') return true;
  if (/^[[(]/.test(r)) {
    const groups = r.match(/[[(][^\])]*[\])]/g); if (!groups) return true;
    return groups.some(g => {
      const [lo, hi = lo] = g.slice(1, -1).split(',').map(s => s.trim());
      const single = !g.includes(',');
      const l = lo ? nums(lo) : null, h = hi ? nums(hi) : null;
      if ((lo && !l) || (hi && !h)) return true;
      if (single) return cmp(v, l!) === 0;
      return (!l || (g[0] === '[' ? cmp(v, l) >= 0 : cmp(v, l) > 0)) && (!h || (g.endsWith(']') ? cmp(v, h) <= 0 : cmp(v, h) < 0));
    });
  }
  return r.split('||').some(alt => alt.trim().split(/\s+/).every(c => {
    const m = /^(>=|<=|>|<|=|~|\^)?(.+)$/.exec(c); if (!m) return true;
    const [, op = '', raw] = m;
    if (/\.x$|\.\*$/.test(raw)) { const p = nums(raw.replace(/\.[x*]$/, '')); return !p || p.every((n, i) => v[i] === n); }
    const t = nums(raw); if (!t) return true; const d = cmp(v, t);
    switch (op) {
      case '>=': return d >= 0; case '>': return d > 0; case '<=': return d <= 0; case '<': return d < 0;
      case '~': return d >= 0 && v[0] === t[0] && (v[1] ?? 0) === (t[1] ?? 0);
      case '^': return d >= 0 && v[0] === t[0];
      default: return d === 0;
    }
  }));
}

/** null = compatible o no se sabe; 'loader' = es de otro loader; 'version' = declara otra versión de Minecraft. */
export function checkModCompat(meta: ModMeta, minecraft: string, loader: LoaderType): Incompat | null {
  if (!meta.loaders.length) return null;
  const ok = loader === 'neoforge' ? (minecraft === '1.20.1' ? ['neoforge', 'forge'] : ['neoforge']) : [loader];
  if (!meta.loaders.some(l => ok.includes(l))) return 'loader';
  if (meta.minecraft && minecraft && !versionInRange(minecraft, meta.minecraft)) return 'version';
  return null;
}
