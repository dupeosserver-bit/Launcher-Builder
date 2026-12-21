import fs from 'node:fs'; import path from 'node:path';

/** Archivos bajo dir como rutas relativas con '/', en orden estable. Carpeta inexistente → []. */
export function walkFiles(dir: string): string[] {
  const out: string[] = [];
  const rec = (d: string, pre: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = pre ? `${pre}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), rel); else if (e.isFile()) out.push(rel);
    }
  };
  if (fs.existsSync(dir)) rec(dir, '');
  return out;
}
