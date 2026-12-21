// Firma de las actualizaciones: cada creador tiene una llave ed25519 (la genera el Builder). La pública va en el
// pack.json del .exe (updateKey); con ella el launcher comprueba el manifiesto ANTES de bajar nada. Así, quien robe
// el token del servidor (o entre al VPS) ya no puede meter archivos en la PC de los jugadores.
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import { ManifestSchema, type Manifest } from './manifest';

/** Llave pública ed25519 en base64 (32 bytes = 44 caracteres). */
export const UPDATE_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
export type SigningKey = { publicKey: string; privateKey: string };

/** Errores de firma con un código fijo (lo traduce la ventana del launcher). */
export class UpdateSignatureError extends Error {
  constructor(public code: 'UNSIGNED' | 'BAD_SIGNATURE' | 'KEY_CHANGED') {
    super(code === 'UNSIGNED' ? 'La actualización no viene firmada por el creador: no se instala.'
      : code === 'BAD_SIGNATURE' ? 'La firma de la actualización no es la del creador: no se instala.'
      : 'La actualización cambia la llave de firma del creador: no se instala.');
    this.name = 'UpdateSignatureError';
  }
}

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** Llave nueva: pública en bruto (base64) y privada en PKCS#8 DER (base64). */
export function generateSigningKey(): SigningKey {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { publicKey: rawPublic(publicKey), privateKey: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64') };
}
const rawPublic = (k: crypto.KeyObject) => fromB64url(String(k.export({ format: 'jwk' }).x)).toString('base64');
const privateKeyObject = (b64: string) => crypto.createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' });
const publicKeyObject = (b64: string) => crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64url(Buffer.from(b64, 'base64')) }, format: 'jwk' });

/** La pública que corresponde a una privada (para validar un respaldo importado). */
export const publicKeyOf = (privateKey: string) => rawPublic(crypto.createPublicKey(privateKeyObject(privateKey)));

/** Lo que se firma: el pack y los datos del manifiesto en un orden fijo (el servidor puede reformatear el JSON). */
export function manifestSigningBytes(m: Manifest, packId: string): Buffer {
  const body = { format: m.format, packVersion: m.packVersion, packJson: { sha1: m.packJson.sha1, size: m.packJson.size },
    files: m.files.map(f => ({ path: f.path, sha1: f.sha1, size: f.size })) };
  return Buffer.from(`launcher-builder-manifest-v1\n${packId}\n${JSON.stringify(body)}`, 'utf8');
}

export function signManifest(m: Manifest, packId: string, privateKey: string): Manifest {
  const value = crypto.sign(null, manifestSigningBytes(m, packId), privateKeyObject(privateKey)).toString('base64');
  return { ...m, signature: { alg: 'ed25519', value } };
}

/** true solo si la firma es de esa llave y para ese pack. Nunca lanza. */
export function verifyManifest(m: Manifest, packId: string, publicKey: string): boolean {
  if (!m.signature || !UPDATE_KEY_RE.test(publicKey)) return false;
  try { return crypto.verify(null, manifestSigningBytes(m, packId), publicKeyObject(publicKey), Buffer.from(m.signature.value, 'base64')); }
  catch { return false; }
}

/** Firma el manifest.json de una carpeta update/ ya armada (buildUpdateFolder). */
export function signUpdateFolder(dir: string, packId: string, privateKey: string): Manifest {
  const file = path.join(dir, 'manifest.json');
  const signed = signManifest(ManifestSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8'))), packId, privateKey);
  fs.writeFileSync(file, JSON.stringify(signed, null, 2));
  return signed;
}
