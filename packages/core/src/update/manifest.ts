import { z } from 'zod';
import { PACK_VERSION_RE } from '../pack/schema';

const sha1 = z.string().regex(/^[a-f0-9]{40}$/);
export const ManifestSchema = z.object({
  format: z.literal(1), packVersion: z.string().regex(PACK_VERSION_RE),
  packJson: z.object({ sha1, size: z.number().int().min(0) }),
  files: z.array(z.object({ path: z.string().min(1), sha1, size: z.number().int().min(0) })),
  /** Firma ed25519 del creador (ver sign.ts). Los launchers viejos la ignoran. */
  signature: z.object({ alg: z.literal('ed25519'), value: z.string().regex(/^[A-Za-z0-9+/]{86}==$/) }).optional(),
});
export type Manifest = z.infer<typeof ManifestSchema>;
export type ManifestFile = Manifest['files'][number];

/** Compara segmento a segmento; los que faltan cuentan como 0 (1.0 == 1.0.0 < 1.0.0.1). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
/** Pack del .exe vs el de .payload: gana el más nuevo; a igualdad, el ya instalado. */
export const choosePayload = (embedded: string, current: string): 'embedded' | 'current' =>
  compareVersions(current, embedded) >= 0 ? 'current' : 'embedded';

export function diffFiles(local: Record<string, string>, remote: ManifestFile[]) {
  return { reuse: remote.filter(f => local[f.path] === f.sha1), download: remote.filter(f => local[f.path] !== f.sha1) };
}

/** Los blobs viven junto al manifiesto con su sha1 como nombre (carpeta plana: vale para GitHub Releases). */
export const blobUrl = (manifestUrl: string, sha: string) => new URL(sha, manifestUrl).toString();
