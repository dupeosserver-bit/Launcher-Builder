import fs from 'node:fs'; import path from 'node:path';
import { parsePack, type Pack } from '../pack/schema';
import { appendPayload } from '../payload/payload';
import { sha1File } from '../download/download';
import { safeJoin } from '../fsutil/safePath';

type Entry = { source: string; file: string; sha1: string };
const embeddedOf = (j: { mods?: Entry[]; resourcePacks?: Entry[]; shaderPacks?: Entry[] }) =>
  [...(j.mods ?? []), ...(j.resourcePacks ?? []), ...(j.shaderPacks ?? [])].filter(f => f.source === 'embedded');

export async function fillEmbeddedSha1(packDir: string): Promise<void> {
  const p = path.join(packDir, 'pack.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  for (const f of embeddedOf(j)) f.sha1 = await sha1File(safeJoin(packDir, f.file));
  for (const o of j.overrides ?? []) o.sha1 = await sha1File(safeJoin(packDir, `overrides/${o.path}`));
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
}

export async function exportLauncher(templateExe: string, packDir: string, outExe: string): Promise<Pack> {
  const pack = parsePack(JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8')));
  for (const f of embeddedOf(pack)) {
    const full = safeJoin(packDir, f.file);
    if (!fs.existsSync(full)) throw new Error(`El archivo ${f.file} no existe en el pack`);
    if (await sha1File(full) !== f.sha1) throw new Error(`El sha1 de ${f.file} no coincide (usa --fill-sha1)`);
  }
  for (const o of pack.overrides)
    if (!fs.existsSync(safeJoin(packDir, `overrides/${o.path}`))) throw new Error(`El archivo overrides/${o.path} no existe en el pack`);
  appendPayload(templateExe, packDir, outExe);
  return pack;
}
