/** stable: false = beta, alpha, rc o pre (el Builder las esconde salvo que se pida verlas). */
export type LoaderVersion = { version: string; recommended: boolean; stable?: boolean };
const isStable = (v: string) => !/(alpha|beta|rc|pre|snapshot)/i.test(v);

const cmp = (a: string, b: string) => {
  const pa = a.split(/[.-]/).map(n => parseInt(n) || 0), pb = b.split(/[.-]/).map(n => parseInt(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++)
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pb[i] ?? 0) - (pa[i] ?? 0);
  return b.length - a.length; // a igualdad numérica, '21.1.11-beta' antes que '21.1.11'
};

export function forgeVersions(promos: Record<string, string>, allForMc: string[], mc: string): LoaderVersion[] {
  const rec = promos[`${mc}-recommended`] ?? promos[`${mc}-latest`];
  // Forge viejo (1.7.10…1.12.2) publica algunas como «10.13.4.1614-1.7.10»; la promo dice «10.13.4.1614».
  return allForMc.map(v => v.startsWith(mc + '-') ? v.slice(mc.length + 1) : v)
    .sort(cmp).map(version => ({ version, recommended: !!rec && (version === rec || version === `${rec}-${mc}`), stable: isStable(version) }));
}

/** Compara versiones de Minecraft (1.20.1, 1.21, 26.1…): negativo si a es más vieja que b. */
export const compareMc = (a: string, b: string) => -cmp(a, b);

/** Primera versión de Minecraft que tiene cada loader (antes, su servidor no publica nada). */
export const LOADER_FIRST_MC: Record<'forge' | 'neoforge' | 'fabric', string | null> = { forge: null, neoforge: '1.20.1', fabric: '1.14' };

/** true si el loader no existe para esa versión de Minecraft (p. ej. NeoForge en 1.19.2). */
export function loaderTooOld(type: string, mc: string): boolean {
  const first = LOADER_FIRST_MC[type as keyof typeof LOADER_FIRST_MC];
  return !!first && /^\d/.test(mc) && compareMc(mc, first) < 0;
}

/**
 * NeoForge para 1.20.1 se publicó como `net.neoforged:forge` (versiones «1.20.1-47.1.x»);
 * de 1.20.2 en adelante como `net.neoforged:neoforge` (versiones «20.2.x», «21.1.x», «26.1.0.x»).
 */
export const neoforgeProject = (mc: string): 'forge' | 'neoforge' => mc === '1.20.1' ? 'forge' : 'neoforge';
export const neoforgeVersionsUrl = (mc: string) =>
  `https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/${neoforgeProject(mc)}`;

/** Artefacto y versión completa del instalador de NeoForge (lo que pide @xmcl/installer). */
export function neoforgeArtifact(mc: string, version: string): { project: 'forge' | 'neoforge'; version: string } {
  const project = neoforgeProject(mc);
  return { project, version: project === 'forge' && !version.startsWith(`${mc}-`) ? `${mc}-${version}` : version };
}

export function neoforgeVersions(all: string[], mc: string): LoaderVersion[] {
  if (neoforgeProject(mc) === 'forge') {
    // Lista de net.neoforged:forge: solo «1.20.1-47.1.x»; la entrada suelta «47.1.82» no tiene instalador.
    const list = all.filter(v => v.startsWith(`${mc}-`)).map(v => v.slice(mc.length + 1)).sort(cmp);
    return list.map((version, i) => ({ version, recommended: i === 0, stable: isStable(version) }));
  }
  // MC clásico 1.X.Y → NeoForge X.Y.*; MC por año (26.3) → NeoForge 26.3.*
  const [major, minor, patch = '0'] = mc.split('.');
  const prefix = major === '1' ? `${minor}.${patch}.` : `${mc}.`;
  const list = all.filter(v => v.startsWith(prefix)).sort(cmp);
  const rec = list.find(v => !v.includes('-'));
  return list.map(version => ({ version, recommended: version === rec, stable: isStable(version) }));
}

export function fabricVersions(list: { loader: { version: string; stable: boolean } }[]): LoaderVersion[] {
  const rec = list.find(l => l.loader.stable)?.loader.version;
  return list.map(l => ({ version: l.loader.version, recommended: l.loader.version === rec, stable: l.loader.stable && isStable(l.loader.version) }));
}
