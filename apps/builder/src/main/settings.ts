// Config local del Builder (%APPDATA%/LauncherBuilder/config.json). Nunca entra en el pack ni en el repo.
import fs from 'node:fs'; import path from 'node:path';
import { generateSigningKey, publicKeyOf, UPDATE_KEY_RE, type SigningKey } from '@lp/core/src/update/sign';
import { knownDataVersion } from '@lp/core/src/options/dataVersion';

/** curseforgeApiKey es SECRETA (solo este PC). msClientId/supabase* son públicos: se inyectan en el pack al exportar. */
export type Settings = { curseforgeApiKey?: string; msClientId?: string; supabaseUrl?: string; supabaseAnonKey?: string;
  /** Llave personal de Nexus Mods (SECRETA): solo si no hay cifrado del sistema; si lo hay, va cifrada en nexus.key. */
  nexusApiKey?: string;
  /** Llave de Steam Web API (SECRETA, opcional): igual que la de Nexus, cifrada en steam.key si hay cifrado del sistema. */
  steamApiKey?: string;
  /** Mi servidor (VPS): URL base pública (https://updates.ejemplo.org) donde se publican las actualizaciones. */
  updateServer?: string;
  /** Token de subida al VPS (SECRETO): solo si no hay cifrado del sistema; si lo hay, va cifrado en vps.key. */
  updateServerToken?: string;
  /** Juegos que el creador agregó a mano en Explorar («Agregar juego»). */
  customGames?: { id: string; name: string; cfId?: number; nexus?: string; appid?: number }[];
  zoom?: number; wallpaper?: string; wallDim?: number;
  /** «Recordar sesión» (Cuenta): con false, la sesión de creador se borra de este PC al cerrar el Builder. */
  rememberSession?: boolean };
export type PackAuth = { msClientId?: string; supabaseUrl?: string; supabaseAnonKey?: string };
const API_FIELDS = ['curseforgeApiKey', 'msClientId', 'supabaseUrl', 'supabaseAnonKey'] as const;
const PUBLIC_FIELDS = ['msClientId', 'supabaseUrl', 'supabaseAnonKey'] as const;
const file = (root: string) => path.join(root, 'config.json');

// ───────── Edición para amigos ─────────
// Un Builder que Yahir pasa a sus amigos, ya conectado a su nube: las conexiones públicas vienen fijas en edition.json
// (empaquetado junto al programa) y no se ven ni se cambian. Nunca trae la llave de CurseForge: busca por el servidor.
// Edición demo (id 'demo'): el Builder normal (cada quien pone sus propias conexiones, Nexus y Steam) con su propia
// carpeta. Ya NO trae la llave de CurseForge (quedaba en texto plano en resources/edition.json): puede traer la nube de
// Yahir (URL y llave pública de Supabase) para buscar por la función curseforge-search, o el amigo pone su llave.
export type Edition = { id: 'amigos' | 'demo'; brand: string } & PackAuth;
/** Ediciones que fijan las conexiones públicas (la demo no: el amigo pone las suyas). */
export const lockedConnections = () => edition?.id === 'amigos';
let edition: Edition | null = null;
export const setEdition = (e: Edition | null) => { edition = e; };
export const getEdition = () => edition;
/** Lee y valida edition.json; cualquier cosa rara (o una llave secreta) hace que no se use. */
export function readEdition(path_: string): Edition | null {
  let j: any; try { j = JSON.parse(fs.readFileSync(path_, 'utf8')); } catch { return null; }
  // Ninguna edición acepta llaves secretas (una demo vieja con la llave de CurseForge no se usa).
  if (!j || (j.id !== 'amigos' && j.id !== 'demo') || typeof j.brand !== 'string' || !j.brand.trim() || 'curseforgeApiKey' in j) return null;
  const e: Edition = { id: j.id, brand: j.brand.trim().slice(0, 40) };
  // La demo solo trae la nube (para buscar en CurseForge por el servidor); el Client ID de Microsoft lo pone cada quien.
  for (const k of PUBLIC_FIELDS) if ((e.id === 'amigos' || k !== 'msClientId') && typeof j[k] === 'string' && j[k].trim()) e[k] = j[k].trim();
  if (e.supabaseUrl && !/^https:\/\/[^\s/]+$/.test(e.supabaseUrl)) return null;
  if (e.supabaseAnonKey && supabaseKeyProblem(e.supabaseAnonKey)) return null;
  return e;
}

const readFile = (root: string): Settings => { try { return JSON.parse(fs.readFileSync(file(root), 'utf8')); } catch { return {}; } };
export function loadSettings(root: string): Settings {
  const s = readFile(root);
  if (!edition) return s;
  // Demo: las conexiones son del amigo (también su llave de CurseForge); si no puso nube, se usa la de la edición.
  if (edition.id === 'demo') {
    if (!s.supabaseUrl && !s.supabaseAnonKey && edition.supabaseUrl && edition.supabaseAnonKey) { s.supabaseUrl = edition.supabaseUrl; s.supabaseAnonKey = edition.supabaseAnonKey; }
    return s;
  }
  // En la edición para amigos mandan las conexiones de la edición (y nunca una key de CurseForge local).
  delete s.curseforgeApiKey;
  for (const k of PUBLIC_FIELDS) { if (edition[k]) s[k] = edition[k]; else delete s[k]; }
  return s;
}
export function saveSettings(root: string, patch: Settings): Settings {
  if (lockedConnections()) { patch = { ...patch }; for (const k of API_FIELDS) delete patch[k]; }   // las conexiones fijas no se cambian
  const s: Settings = { ...readFile(root), ...patch };
  for (const k of API_FIELDS) { const v = s[k]?.trim(); if (v) s[k] = v; else delete s[k]; }
  fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(file(root), JSON.stringify(s, null, 2));
  return loadSettings(root);
}
/** Cifrado del sistema (Electron safeStorage = DPAPI en Windows). Se configura al arrancar; sin él, la llave queda como antes. */
export type Cipher = { available(): boolean; encrypt(text: string): Buffer; decrypt(data: Buffer): string };
let cipher: Cipher | null = null;
export const setSecretCipher = (c: Cipher | null) => { cipher = c; };
const keyFile = (root: string) => path.join(root, 'curseforge.key');
/** Guarda (o borra con '') la key de CurseForge: cifrada en curseforge.key; nunca en texto plano si hay cifrado. */
export function setCurseforgeKey(root: string, key: string): void {
  if (lockedConnections()) throw new Error(`En esta edición las conexiones las configura ${edition!.brand}.`);
  const k = key.trim(); const f = keyFile(root);
  if (cipher?.available()) {
    if (k) { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(f, cipher.encrypt(k)); } else fs.rmSync(f, { force: true });
    saveSettings(root, { curseforgeApiKey: '' });   // quita la copia en texto plano (si la había)
  } else saveSettings(root, { curseforgeApiKey: k });
}
/** La key de CurseForge de este PC. Una key vieja en texto plano se pasa sola a cifrada la primera vez. */
export function curseforgeKey(root: string): string {
  if (lockedConnections()) return '';   // amigos: solo busca por el servidor (con sesión)
  const plain = loadSettings(root).curseforgeApiKey;
  if (cipher?.available()) {
    if (plain) { setCurseforgeKey(root, plain); return plain; }
    try { const v = cipher.decrypt(fs.readFileSync(keyFile(root))); if (v) return v; } catch { /* sin key guardada */ }
  }
  return plain || process.env.LP_CURSEFORGE_KEY || '';
}

// ───────── Llave de Nexus Mods ─────────
// Es de la cuenta personal del creador (también en la edición para amigos: cada quien pone la suya). Igual que la de
// CurseForge: cifrada por Windows en nexus.key, nunca en los launchers ni en «Guardar mis ajustes».
const nexusFile = (root: string) => path.join(root, 'nexus.key');
export function setNexusKey(root: string, key: string): void {
  const k = key.trim(); const f = nexusFile(root);
  if (cipher?.available()) {
    if (k) { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(f, cipher.encrypt(k)); } else fs.rmSync(f, { force: true });
    writePlainNexus(root, '');
  } else writePlainNexus(root, k);
}
function writePlainNexus(root: string, k: string) {
  const s = readFile(root); if (k) s.nexusApiKey = k; else delete s.nexusApiKey;
  fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(file(root), JSON.stringify(s, null, 2));
}
/** La llave de Nexus de este PC ('' si no hay). Una copia vieja en texto plano se pasa sola a cifrada. */
export function nexusKey(root: string): string {
  const plain = readFile(root).nexusApiKey;
  if (cipher?.available()) {
    if (plain) { setNexusKey(root, plain); return plain; }
    try { const v = cipher.decrypt(fs.readFileSync(nexusFile(root))); if (v) return v; } catch { /* sin llave guardada */ }
  }
  return plain || process.env.LP_NEXUS_KEY || '';
}
// ───────── Llave de Steam Web API (opcional) ─────────
// Solo sirve para listar el Workshop (p. ej. mods de tModLoader para Terraria). Cifrada como las otras; nunca sale de este PC.
const steamFile = (root: string) => path.join(root, 'steam.key');
export function setSteamKey(root: string, key: string): void {
  const k = key.trim();
  const plain = (v: string) => { const s = readFile(root); if (v) s.steamApiKey = v; else delete s.steamApiKey; fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(file(root), JSON.stringify(s, null, 2)); };
  if (cipher?.available()) {
    if (k) { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(steamFile(root), cipher.encrypt(k)); } else fs.rmSync(steamFile(root), { force: true });
    plain('');
  } else plain(k);
}
export function steamKey(root: string): string {
  const plain = readFile(root).steamApiKey;
  if (cipher?.available()) {
    if (plain) { setSteamKey(root, plain); return plain; }
    try { const v = cipher.decrypt(fs.readFileSync(steamFile(root))); if (v) return v; } catch { /* sin llave guardada */ }
  }
  return plain || process.env.LP_STEAM_KEY || '';
}
// ───────── Mi servidor (VPS) para publicar actualizaciones ─────────
// La URL base es pública (va en los launchers: <base>/<packId>/manifest.json). El token de subida es SECRETO:
// cifrado en vps.key como las otras llaves; nunca va en los launchers ni en «Guardar mis ajustes».
const vpsFile = (root: string) => path.join(root, 'vps.key');
const writeField = (root: string, k: 'updateServer' | 'updateServerToken', v: string) => {
  const s = readFile(root); if (v) s[k] = v; else delete s[k];
  fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(file(root), JSON.stringify(s, null, 2));
};
export function setUpdateServerToken(root: string, token: string): void {
  const k = token.trim();
  if (cipher?.available()) {
    if (k) { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(vpsFile(root), cipher.encrypt(k)); } else fs.rmSync(vpsFile(root), { force: true });
    writeField(root, 'updateServerToken', '');
  } else writeField(root, 'updateServerToken', k);
}
export function updateServerToken(root: string): string {
  const plain = readFile(root).updateServerToken;
  if (cipher?.available()) {
    if (plain) { setUpdateServerToken(root, plain); return plain; }
    try { const v = cipher.decrypt(fs.readFileSync(vpsFile(root))); if (v) return v; } catch { /* sin token guardado */ }
  }
  return plain || '';
}
export const setUpdateServerUrl = (root: string, url: string) => writeField(root, 'updateServer', url);
/** Nunca se muestra ni un pedazo de una llave o token (ni las últimas letras): la pantalla solo dice «guardada ✓». */
export const maskKey = (_k: string) => '';

/** Lo que va al pack.json exportado: solo los datos públicos que estén puestos. */
export function publicAuth(s: Settings): PackAuth {
  const out: PackAuth = {};
  for (const k of PUBLIC_FIELDS) { const v = s[k]?.trim(); if (v) out[k] = v; }
  return out;
}

// ───────── Llave de firma de las actualizaciones (ed25519) ─────────
// Una por creador (por carpeta de datos del Builder). La privada nunca sale de este PC salvo en el respaldo que el
// creador exporta a mano; va cifrada por Windows en signing.key. La pública va en cada pack.json exportado (updateKey).
const signFile = (root: string) => path.join(root, 'signing.key');
const BACKUP_KIND = 'launcher-builder-signing-key';
const validKey = (k: unknown): k is SigningKey => {
  const x = k as SigningKey | null;
  if (!x || typeof x.publicKey !== 'string' || typeof x.privateKey !== 'string' || !UPDATE_KEY_RE.test(x.publicKey)) return false;
  try { return publicKeyOf(x.privateKey) === x.publicKey; } catch { return false; }
};
function writeSigningKey(root: string, k: SigningKey) {
  const text = JSON.stringify({ v: 1, publicKey: k.publicKey, privateKey: k.privateKey });
  fs.mkdirSync(root, { recursive: true });
  // Sin cifrado del sistema queda como las demás llaves en ese caso: legible solo con acceso a esta carpeta.
  fs.writeFileSync(signFile(root), cipher?.available() ? Buffer.concat([Buffer.from('LBK1'), cipher.encrypt(text)]) : Buffer.from(text));
}
function readSigningKey(root: string): SigningKey | null {
  let raw: Buffer; try { raw = fs.readFileSync(signFile(root)); } catch { return null; }
  try {
    const text = raw.subarray(0, 4).toString() === 'LBK1' ? cipher!.decrypt(raw.subarray(4)) : raw.toString('utf8');
    const j = JSON.parse(text); return validKey(j) ? { publicKey: j.publicKey, privateKey: j.privateKey } : null;
  } catch { return null; }
}
/** La llave de este creador; la primera vez se genera. Si existe pero no se puede leer (otro usuario de Windows),
 *  se lanza en vez de crear otra: una llave nueva dejaría sin actualizaciones a todos los launchers ya repartidos. */
export function signingKey(root: string): SigningKey {
  const k = readSigningKey(root); if (k) return k;
  if (fs.existsSync(signFile(root))) throw new Error('sign.err.unreadable');
  const n = generateSigningKey(); writeSigningKey(root, n); return n;
}
export const hasSigningKey = (root: string) => fs.existsSync(signFile(root));
/** Respaldo (JSON con la privada en claro): la ventana avisa antes de guardarlo. */
export function signingKeyBackup(root: string): string {
  const k = signingKey(root);
  return JSON.stringify({ kind: BACKUP_KIND, v: 1, publicKey: k.publicKey, privateKey: k.privateKey, note:
    'Llave PRIVADA de Launcher Builder. Quien la tenga puede publicar actualizaciones de tus launchers. Guárdala sin compartirla.' }, null, 2);
}
/** Recupera un respaldo (p. ej. en otra PC). Devuelve la pública. */
export function importSigningKey(root: string, text: string): string {
  let j: any; try { j = JSON.parse(text); } catch { throw new Error('sign.err.badFile'); }
  if (j?.kind !== BACKUP_KIND || j.v !== 1 || !validKey(j)) throw new Error('sign.err.badFile');
  writeSigningKey(root, { publicKey: j.publicKey, privateKey: j.privateKey });
  return j.publicKey;
}

/** Escribe auth (y la llave pública de firma) en el pack.json de trabajo mientras dura fn (exportar .exe / carpeta
 *  update) y deja el original. */
export async function withAuth<T>(packDir: string, auth: PackAuth, fn: () => Promise<T>, updateKey?: string): Promise<T> {
  const p = path.join(packDir, 'pack.json'); const original = fs.readFileSync(p, 'utf8');
  const j = JSON.parse(original); delete j.auth; if (Object.keys(auth).length) j.auth = auth;
  delete j.updateKey; if (updateKey) j.updateKey = updateKey;
  // «version:» de options.txt según la versión de Minecraft del pack. Sin ella el juego descarta todo options.txt
  // (teclas, resource packs…). Va en las opciones normales: los launchers ya repartidos la escriben tal cual.
  const dv = typeof j.minecraft === 'string' ? knownDataVersion(j.minecraft) : undefined;
  if (j.options && typeof j.options === 'object') { if (dv) j.options.version = String(dv); else delete j.options.version; }
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  try { return await fn(); } finally { fs.writeFileSync(p, original); }
}

/** «Guardar mis ajustes en un archivo» (Ajustes → Avanzado): solo lo que se puede llevar a otra PC.
 *  Nunca la key de CurseForge (secreta). Lo de la interfaz (tema, idioma, brillo) lo agrega la ventana en «ui». */
export type PortableSettings = { kind: 'launcher-builder-settings'; v: 1; api: PackAuth; wallDim?: number; ui?: Record<string, string | boolean> };
export function toPortable(s: Settings, ui?: PortableSettings['ui']): PortableSettings {
  return { kind: 'launcher-builder-settings', v: 1, api: publicAuth(s), ...(s.wallDim != null ? { wallDim: s.wallDim } : {}), ...(ui ? { ui } : {}) };
}
/** Lee un archivo de ajustes exportado; descarta todo lo que no sea esperado (y cualquier key secreta). */
export function fromPortable(json: unknown): PortableSettings {
  const j = json as Partial<PortableSettings> | null;
  if (!j || j.kind !== 'launcher-builder-settings' || j.v !== 1) throw new Error('Ese archivo no es de ajustes del Launcher Builder.');
  const api: PackAuth = {};
  for (const k of PUBLIC_FIELDS) { const v = (j.api as Record<string, unknown> | undefined)?.[k]; if (typeof v === 'string' && v.trim()) api[k] = v.trim(); }
  const ui: Record<string, string | boolean> = {};
  for (const [k, v] of Object.entries(j.ui ?? {})) if (['theme', 'lang', 'glow'].includes(k) && (typeof v === 'string' || typeof v === 'boolean')) ui[k] = v;
  const dim = Number(j.wallDim);
  return { kind: 'launcher-builder-settings', v: 1, api, ...(Number.isFinite(dim) ? { wallDim: Math.min(90, Math.max(0, dim)) } : {}), ui };
}

/** La anon key de Supabase solo lleva letras, números, «.», «-» y «_» (es un JWT o una llave sb_publishable_…).
 *  Si trae «•» o espacios es la versión OCULTA que muestra la página: no sirve y ni siquiera viaja por internet. */
export function supabaseKeyProblem(key: string): string | null {
  const k = key.trim(); if (!k) return null;
  if (/[\u2022*]/.test(k)) return 'La llave pública de Supabase está oculta (tiene puntos •). En supabase.com usa el botón «Copiar» de la llave anon public y pégala otra vez.';
  if (!/^[A-Za-z0-9._-]+$/.test(k)) return 'La llave pública de Supabase tiene caracteres que no van (espacios o símbolos). Cópiala otra vez con el botón «Copiar».';
  return null;
}
