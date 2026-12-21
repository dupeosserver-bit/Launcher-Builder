import path from 'node:path';
import type { Pack, PackFile } from '../pack/schema';
import { safeJoin } from '../fsutil/safePath';

export type ContentFolder = 'mods' | 'resourcepacks' | 'shaderpacks';
export type ManualFile = { file: string; folder: ContentFolder; projectId: number; fileId: number; pageUrl: string };
export type OverrideCopy = { from: string; to: string; config: boolean };
type Plan = { copy: { from: string; to: string }[]; download: { url: string; to: string; sha1: string }[]; manual: ManualFile[]; overrides: OverrideCopy[] };

export const isConfigPath = (p: string) => /^(config|defaultconfigs)\//.test(p.replace(/\\/g, '/'));

/** Los config/ respetan optionsPolicy (y se crean si faltan); el resto de overrides se sincroniza siempre. */
export const shouldCopyOverride = (o: { config: boolean }, reason: 'firstInstall' | 'update',
  policy: Pack['optionsPolicy'], exists: boolean) => !o.config || reason === 'firstInstall' || policy === 'everyUpdate' || !exists;

/** Archivos de la instalación anterior que ya no están en el pack; con firstInstall se respeta la config/ del jugador. */
export const filesToRemove = (prevFiles: string[], wanted: string[], gameDir: string, policy: Pack['optionsPolicy']) =>
  prevFiles.filter(f => !wanted.includes(f) && !(policy === 'firstInstall' && isConfigPath(path.relative(gameDir, f))));

export function planPackFiles(pack: Pack, gameDir: string, payloadDir: string): Plan {
  const plan: Plan = { copy: [], download: [], manual: [], overrides: [] };
  const groups: [PackFile[], ContentFolder][] = [[pack.mods, 'mods'], [pack.resourcePacks, 'resourcepacks'], [pack.shaderPacks, 'shaderpacks']];
  for (const [files, folder] of groups) for (const f of files) {
    const name = path.posix.basename(f.file.replace(/\\/g, '/'));
    const to = safeJoin(gameDir, `${folder}/${name}`);
    if (f.source === 'embedded') plan.copy.push({ from: safeJoin(payloadDir, f.file), to });
    else if (f.url) plan.download.push({ url: f.url, to, sha1: f.sha1 });
    else if (f.source === 'curseforge') plan.manual.push({ file: name, folder, projectId: f.projectId, fileId: f.fileId,
      pageUrl: `https://www.curseforge.com/projects/${f.projectId}` });
  }
  for (const o of pack.overrides)
    plan.overrides.push({ from: safeJoin(payloadDir, `overrides/${o.path}`), to: safeJoin(gameDir, o.path), config: isConfigPath(o.path) });
  return plan;
}
