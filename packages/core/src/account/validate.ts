// Validación de cuentas (correo/contraseña). Pura: la usan la UI del launcher y el servicio de cuentas.

export const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.trim().length <= 254;

/** Reglas mínimas: 8+ caracteres, al menos una letra y un número. Devuelve las claves de traducción incumplidas. */
export function passwordProblems(pw: string): string[] {
  const out: string[] = [];
  if (pw.length < 8) out.push('account.rules.length');
  if (!/[A-Za-zÀ-ÿ]/.test(pw)) out.push('account.rules.letter');
  if (!/\d/.test(pw)) out.push('account.rules.number');
  return out;
}

/** Nombre de jugador válido en Minecraft: 3–16 letras, números o guion bajo. */
export const isValidUsername = (n: string) => /^[A-Za-z0-9_]{3,16}$/.test(n);

export type AccountUser = { email: string; username: string };

/**
 * Contrato que la UI usa para las cuentas del launcher. Hoy lo implementa MockAuthService (local, provisional);
 * un backend real solo tiene que implementar esta interfaz, sin tocar la UI.
 * Los errores se lanzan como Error cuyo message es una clave de traducción ('account.errors.*').
 */
export interface AuthService {
  current(): Promise<AccountUser | null>;
  register(email: string, password: string, username: string): Promise<AccountUser>;
  login(email: string, password: string): Promise<AccountUser>;
  logout(): Promise<void>;
}
