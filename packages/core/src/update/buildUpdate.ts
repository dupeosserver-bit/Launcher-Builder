import fs from 'node:fs'; import path from 'node:path';
import { parsePack } from '../pack/schema';
import { sha1File } from '../download/download';
import { walkFiles } from '../fsutil/walk';
import type { Manifest, ManifestFile } from './manifest';

/** Marca de las carpetas update/ que arma el Builder: solo esas se pueden vaciar al volver a publicar. */
export const UPDATE_DIR_MARK = '.launcher-builder-update';
const OWN_NAME = /^([a-f0-9]{40}|manifest\.json|\.launcher-builder-update)$/;

/** true si la carpeta no existe, está vacía o es una update/ nuestra (con la marca, o de versiones viejas: solo
 *  manifest.json y archivos nombrados por su sha1). Una carpeta del creador con otras cosas nunca se borra. */
export function isOwnUpdateDir(dir: string): boolean {
  let names: string[]; try { names = fs.readdirSync(dir); } catch { return !fs.existsSync(dir); }
  if (names.includes(UPDATE_DIR_MARK)) return true;
  return names.every(n => OWN_NAME.test(n) && fs.statSync(path.join(dir, n)).isFile());
}

/** Dónde dejar la carpeta update/ dentro de la carpeta de publicación: «update» si es nuestra (o no existe);
 *  si el creador ya tiene una «update» suya, «<packId>-update». */
export function updateDirFor(publishDir: string, packId: string): string {
  for (const name of ['update', `${packId}-update`]) { const d = path.join(publishDir, name); if (isOwnUpdateDir(d)) return d; }
  throw new Error(`Las carpetas «update» y «${packId}-update» de la carpeta de publicación tienen archivos que no son de Launcher Builder: elige otra carpeta.`);
}

/** Carpeta update/ = manifest.json + cada archivo del pack nombrado por su sha1 (pack.json incluido). Se regenera entera,
 *  pero solo si es nuestra (ver isOwnUpdateDir). */
export async function buildUpdateFolder(packDir: string, outDir: string): Promise<Manifest> {
  const pack = parsePack(JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8')));
  if (!isOwnUpdateDir(outDir)) throw new Error('Esa carpeta «update» tiene archivos que no son de Launcher Builder: no se borra.');
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, UPDATE_DIR_MARK), 'Carpeta de Launcher Builder: se vuelve a crear al publicar.\n');
  const put = async (full: string) => {
    const sha1 = await sha1File(full); const blob = path.join(outDir, sha1); const size = fs.statSync(full).size;
    // Los archivos vacíos no se publican como blob (GitHub Releases rechaza adjuntos de 0 bytes); el launcher los crea.
    if (size > 0 && !fs.existsSync(blob)) fs.copyFileSync(full, blob);
    return { sha1, size };
  };
  const files: ManifestFile[] = [];
  for (const rel of walkFiles(packDir)) if (rel !== 'pack.json') files.push({ path: rel, ...(await put(path.join(packDir, rel))) });
  const m: Manifest = { format: 1, packVersion: pack.packVersion, packJson: await put(path.join(packDir, 'pack.json')), files };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(m, null, 2));
  return m;
}
