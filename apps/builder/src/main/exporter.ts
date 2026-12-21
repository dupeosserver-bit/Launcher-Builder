import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { nativeImage } from 'electron';
import * as core from '@lp/core';
import { templateExe, rceditExe } from './paths';

export type Job = <T = unknown>(task: string, args: unknown[]) => Promise<T>;

/** Plantilla → (icono del logo) → payload. El icono va antes del payload: el trailer LPBK apunta al final de la plantilla.
 *  Lo pesado (hashes y comprimir el pack) corre en el proceso de tareas (job) para no congelar la ventana. */
export async function exportExe(packDir: string, outExe: string, job: Job): Promise<void> {
  if (!fs.existsSync(templateExe())) throw new Error('Falta launcher-template.exe (ejecuta npm -w apps/launcher run dist).');
  await job('fillEmbeddedSha1', [packDir]);
  const pack = core.parsePack(JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8')));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-export-')); const tpl = path.join(tmp, 'template.exe');
  try {
    await fs.promises.copyFile(templateExe(), tpl);
    const iconRel = pack.launcherUi.icon ?? pack.launcherUi.logo;
    if (iconRel) {
      // Recorte cuadrado centrado: un logo apaisado no sale deformado en el icono.
      const src = nativeImage.createFromPath(core.safeJoin(packDir, iconRel)); const { width, height } = src.getSize();
      const side = Math.min(width, height);
      const img = src.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side });
      const ico = path.join(tmp, 'icon.ico');
      fs.writeFileSync(ico, core.pngsToIco([256, 48, 32, 16].map(size => ({ size, png: img.resize({ width: size, height: size, quality: 'best' }).toPNG() }))));
      await core.patchExeIcon(tpl, ico, rceditExe());
    }
    await job('exportLauncher', [tpl, packDir, outExe]);
  } finally { await fs.promises.rm(tmp, { recursive: true, force: true }); }
}
