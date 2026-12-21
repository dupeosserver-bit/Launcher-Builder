import { describe, it, expect } from 'vitest';
import { maskEmail } from '../../src/account/maskEmail';

describe('maskEmail', () => {
  it('deja solo la primera letra y el dominio', () => { expect(maskEmail('ana@gmail.com')).toBe('a⋯@gmail.com'); });
  it('una sola letra antes de la arroba', () => { expect(maskEmail('a@b.mx')).toBe('a⋯@b.mx'); });
  it('vacío o sin arroba no muestra nada del correo', () => {
    expect(maskEmail('')).toBe(''); expect(maskEmail(null)).toBe(''); expect(maskEmail('sinarroba')).toBe('⋯'); expect(maskEmail('@x.com')).toBe('⋯');
  });
});
