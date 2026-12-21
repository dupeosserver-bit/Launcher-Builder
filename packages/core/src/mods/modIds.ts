import AdmZip from 'adm-zip';

/** Ids de mod declarados en el jar (Fabric, Forge y NeoForge), por ruta o con los bytes. Jar ilegible → []. */
export function readModIds(jarPath: string | Buffer): string[] {
  try {
    const z = new AdmZip(jarPath); const ids: string[] = [];
    const fabric = z.getEntry('fabric.mod.json');
    if (fabric) { const id = JSON.parse(fabric.getData().toString('utf8')).id; if (typeof id === 'string') ids.push(id); }
    for (const name of ['META-INF/mods.toml', 'META-INF/neoforge.mods.toml']) {
      const e = z.getEntry(name); if (!e) continue;
      for (const m of e.getData().toString('utf8').matchAll(/^\s*modId\s*=\s*["']([^"']+)["']/gm)) ids.push(m[1]);
    }
    return [...new Set(ids)];
  } catch { return []; }
}
