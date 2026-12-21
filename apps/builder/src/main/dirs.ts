// Carpetas del Builder: todo cuelga de una sola carpeta (%APPDATA%\LauncherBuilder). Sin Electron: testeable.
import fs from 'node:fs'; import path from 'node:path';

export type BuilderDirs = { root: string; instances: string; drafts: string; exports: string; publish: string; cache: string;
  java: string; test: string; templates: string; app: string };

/** instances = guardadas; drafts = copias de trabajo sin guardar; app = datos de Chromium (idioma, tema, caché). */
export function builderDirs(root: string): BuilderDirs {
  const j = (p: string) => path.join(root, p);
  return { root, instances: j('instances'), drafts: j('drafts'), exports: j('exports'), publish: j('publish'), cache: j('cache'),
    java: j('java'), test: j('test'), templates: j('templates'), app: j('app') };
}

export function ensureDirs(d: BuilderDirs): void { for (const p of Object.values(d)) fs.mkdirSync(p, { recursive: true }); }

/** Carpetas antiguas de donde copiar el Local Storage. Con LB_DATA_DIR (pruebas) ninguna: nunca se toca el Chromium real. */
export function legacyUserDataDirs(dataDirEnv: string | undefined, userData: string, appData: string): string[] {
  return dataDirEnv ? [] : [userData, path.join(appData, 'Launcher Builder')];
}

/** Versiones anteriores guardaban idioma/tema (localStorage) fuera: se copian una vez. Devuelve la carpeta usada o null. */
export function migrateUserData(oldDirs: string[], newDir: string): string | null {
  const target = path.join(newDir, 'Local Storage');
  if (fs.existsSync(target)) return null;
  for (const old of oldDirs) {
    const src = path.join(old, 'Local Storage'); if (!fs.existsSync(src)) continue;
    fs.mkdirSync(newDir, { recursive: true }); fs.cpSync(src, target, { recursive: true }); return old;
  }
  return null;
}
