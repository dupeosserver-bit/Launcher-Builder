// En desarrollo se usan los archivos del monorepo; empaquetado, los copiados a resources/ por electron-builder.
import { app } from 'electron'; import path from 'node:path'; import fs from 'node:fs';
import { builderDirs } from './dirs';
const repo = () => path.resolve(app.getAppPath(), '../..');
export const templateExe = () => app.isPackaged ? path.join(process.resourcesPath, 'launcher-template.exe')
  : path.join(repo(), 'apps/launcher/dist/launcher-template.exe');
/** Plantilla del instalador chico para compartir mods de otros juegos (apps/share-stub, compilada con csc.exe). */
export const shareTemplateExe = () => app.isPackaged ? path.join(process.resourcesPath, 'share-template.exe')
  : path.join(repo(), 'apps/share-stub/dist/share-template.exe');
export const rceditExe = () => app.isPackaged ? path.join(process.resourcesPath, 'rcedit-x64.exe')
  : path.join(repo(), 'node_modules/rcedit/bin/rcedit-x64.exe');
// LB_DATA_DIR: solo para pruebas (clientes simulados), así nunca tocan la carpeta real del dueño.
// Una edición (edition.json junto al programa) puede tener su propia carpeta: así la demo nunca toca la del Builder normal.
let editionFolder: string | null | undefined;
export function editionDataFolder(file = path.join(process.resourcesPath ?? '', 'edition.json')): string | null {
  if (editionFolder !== undefined) return editionFolder;
  editionFolder = null;
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (typeof j?.dataDir === 'string' && /^[A-Za-z0-9][A-Za-z0-9 _-]{2,39}$/.test(j.dataDir)) editionFolder = j.dataDir; }
  catch { /* sin edición */ }
  return editionFolder ?? null;
}
export const dataRoot = () => process.env.LB_DATA_DIR ? path.resolve(process.env.LB_DATA_DIR)
  : path.join(app.getPath('appData'), (app.isPackaged ? editionDataFolder() : null) ?? 'LauncherBuilder');
export const dirs = () => builderDirs(dataRoot());
