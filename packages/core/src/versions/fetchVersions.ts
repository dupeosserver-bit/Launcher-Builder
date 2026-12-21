import type { LoaderType } from '../pack/schema';
import { forgeVersions, neoforgeVersions, neoforgeVersionsUrl, fabricVersions, loaderTooOld, type LoaderVersion } from './recommend';

const json = async <T>(url: string): Promise<T> => {
  const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`); return r.json() as Promise<T>;
};

export async function listMinecraftReleases(): Promise<string[]> {
  const m = await json<{ versions: { id: string; type: string }[] }>('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
  return m.versions.filter(v => v.type === 'release').map(v => v.id);
}

export async function listLoaderVersions(type: Exclude<LoaderType, 'vanilla'>, mc: string): Promise<LoaderVersion[]> {
  if (loaderTooOld(type, mc)) return [];
  if (type === 'forge') {
    const [p, all] = await Promise.all([
      json<{ promos: Record<string, string> }>('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json'),
      json<Record<string, string[]>>('https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json'),
    ]);
    return forgeVersions(p.promos, all[mc] ?? [], mc);
  }
  if (type === 'neoforge') {
    const r = await json<{ versions: string[] }>(neoforgeVersionsUrl(mc));
    return neoforgeVersions(r.versions, mc);
  }
  return fabricVersions(await json(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}`));
}
