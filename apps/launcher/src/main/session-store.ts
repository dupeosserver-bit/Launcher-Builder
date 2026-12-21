import fs from 'node:fs'; import path from 'node:path'; import { safeStorage } from 'electron';
import * as core from '@lp/core';

const f = (root: string) => path.join(root, 'account.bin');

export function saveSession(root: string, refreshToken: string) {
  if (!safeStorage.isEncryptionAvailable()) return; // sin cifrado no guardamos: el jugador vuelve a iniciar sesión
  fs.writeFileSync(f(root), safeStorage.encryptString(refreshToken));
}

export function loadSession(root: string): string | null {
  try { return safeStorage.decryptString(fs.readFileSync(f(root))); } catch { return null; }
}

export function clearSession(root: string) { fs.rmSync(f(root), { force: true }); }

/** Sesión de la cuenta del launcher (Supabase) cifrada con safeStorage; nunca la contraseña. */
export const secretStorage = (file: string) => core.encryptedStorage(file, {
  available: () => safeStorage.isEncryptionAvailable(), encrypt: t => safeStorage.encryptString(t), decrypt: b => safeStorage.decryptString(b) });
