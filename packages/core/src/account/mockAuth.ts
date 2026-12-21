// ⚠️⚠️ IMPLEMENTACIÓN PROVISIONAL DE PRUEBA — NO ES SEGURA. ⚠️⚠️
// Simula un servidor de cuentas guardándolas en un JSON local del PC del jugador. Sirve solo para poder usar las
// pantallas de registro/inicio/cierre de sesión mientras no exista backend. Cualquiera con acceso al PC puede
// leer o borrar el archivo, no hay verificación de correo, ni límite de intentos, ni recuperación de contraseña.
// Sustitúyase por un AuthService que hable con un servidor real (la UI no cambia).
// Lo único que sí se cuida: las contraseñas NUNCA se guardan en texto plano (scrypt con sal aleatoria por usuario).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { isValidEmail, isValidUsername, passwordProblems, type AccountUser, type AuthService } from './validate';

type Stored = { users: { email: string; username?: string; salt: string; hash: string; createdAt: string }[]; session: { email: string; token: string } | null };

const scrypt = (pw: string, salt: string) => crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64).toString('hex');

export class MockAuthService implements AuthService {
  constructor(private file: string) {}
  private read(): Stored { try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return { users: [], session: null }; } }
  private write(s: Stored) { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(s, null, 2)); }
  private user(s: Stored, email: string): AccountUser { return { email, username: s.users.find(u => u.email === email)?.username ?? email.split('@')[0].replace(/\W/g, '').slice(0, 16) }; }
  private start(s: Stored, email: string): AccountUser { s.session = { email, token: crypto.randomBytes(24).toString('hex') }; this.write(s); return this.user(s, email); }

  async current(): Promise<AccountUser | null> { const s = this.read(); return s.session ? this.user(s, s.session.email) : null; }

  async register(email: string, password: string, username: string): Promise<AccountUser> {
    const e = email.trim().toLowerCase(); const name = username.trim();
    if (!isValidUsername(name)) throw new Error('account.errors.username');
    if (!isValidEmail(e)) throw new Error('account.errors.email');
    if (passwordProblems(password).length) throw new Error('account.errors.weak');
    const s = this.read();
    if (s.users.some(u => u.email === e)) throw new Error('account.errors.exists');
    const salt = crypto.randomBytes(16).toString('hex');
    s.users.push({ email: e, username: name, salt, hash: scrypt(password, salt), createdAt: new Date().toISOString() });
    return this.start(s, e);
  }

  async login(email: string, password: string): Promise<AccountUser> {
    const e = email.trim().toLowerCase(); const s = this.read(); const u = s.users.find(x => x.email === e);
    // Mismo error para correo desconocido y contraseña mala: no revela qué cuentas existen.
    if (!u || !crypto.timingSafeEqual(Buffer.from(scrypt(password, u.salt), 'hex'), Buffer.from(u.hash, 'hex')))
      throw new Error('account.errors.credentials');
    return this.start(s, e);
  }

  async logout(): Promise<void> { const s = this.read(); s.session = null; this.write(s); }
}
