import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { isValidEmail, passwordProblems } from '../../src/account/validate';
import { MockAuthService } from '../../src/account/mockAuth';

describe('cuentas (mock)', () => {
  it('valida correo y contraseña', () => {
    expect(isValidEmail('a@b.co')).toBe(true); expect(isValidEmail('a@b')).toBe(false); expect(isValidEmail('a b@c.com')).toBe(false);
    expect(passwordProblems('abc')).toEqual(['account.rules.length', 'account.rules.number']);
    expect(passwordProblems('abcdefg1')).toEqual([]);
  });

  it('registra, cierra e inicia sesión sin guardar la contraseña en claro', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-acc-')), 'accounts.json');
    const a = new MockAuthService(file);
    expect(await a.register('Yo@Correo.com', 'secreto123', 'Steve_01')).toEqual({ email: 'yo@correo.com', username: 'Steve_01' });
    expect(fs.readFileSync(file, 'utf8')).not.toContain('secreto123');
    await expect(a.register('yo@correo.com', 'otra12345', 'Alex')).rejects.toThrow('account.errors.exists');
    await expect(a.register('mal', 'secreto123', 'Alex')).rejects.toThrow('account.errors.email');
    await expect(a.register('b@c.com', 'corta', 'Alex')).rejects.toThrow('account.errors.weak');
    await expect(a.register('b@c.com', 'secreto123', 'a b')).rejects.toThrow('account.errors.username');
    await a.logout(); expect(await a.current()).toBeNull();
    await expect(a.login('yo@correo.com', 'mala12345')).rejects.toThrow('account.errors.credentials');
    await expect(a.login('nadie@correo.com', 'secreto123')).rejects.toThrow('account.errors.credentials');
    expect(await a.login('YO@correo.com ', 'secreto123')).toEqual({ email: 'yo@correo.com', username: 'Steve_01' });
    expect(await new MockAuthService(file).current()).toEqual({ email: 'yo@correo.com', username: 'Steve_01' });
  });
});
