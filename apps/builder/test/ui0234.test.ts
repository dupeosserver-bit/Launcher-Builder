// 0.2.34: traducir la descripción (sin llave), enlace a comentarios y el tipo de juego para el tutorial.
import { describe, it, expect } from 'vitest';
import { chunkTexts, parseTranslate, reviewsUrl, splitBack, targetLang, translateUrl, webTranslateUrl, MAX_CHARS } from '../src/shared/translate';

describe('traducir', () => {
  it('idioma de la app → código del traductor', () => {
    expect(targetLang('es')).toBe('es'); expect(targetLang('pt-BR')).toBe('pt'); expect(targetLang('zh-CN')).toBe('zh-CN');
    expect(targetLang('es&x=1')).toBeNull(); expect(targetLang('')).toBeNull();
  });
  it('agrupa en trozos y no pasa del máximo', () => {
    const g = chunkTexts(['a'.repeat(3000), 'b'.repeat(3000), 'c']);
    expect(g.length).toBe(2); expect(g[1]).toEqual(['b'.repeat(3000), 'c']);
    const big = chunkTexts(Array(20).fill('x'.repeat(3000)));
    expect(big.flat().join('').length).toBeLessThanOrEqual(MAX_CHARS);
  });
  it('solo va al host del traductor y lee su respuesta', () => {
    expect(translateUrl('es')).toMatch(/^https:\/\/translate\.googleapis\.com\/translate_a\/single\?client=gtx&sl=auto&tl=es&dt=t$/);
    expect(parseTranslate([[['Hola\n', 'Hello\n'], ['mundo', 'world']], null, 'en'])).toEqual({ text: 'Hola\nmundo', from: 'en' });
    expect(() => parseTranslate({})).toThrow();
    expect(splitBack('a\nb\nc', 3)).toEqual(['a', 'b', 'c']); expect(splitBack('a\n\nb', 2)).toEqual(['a', 'b']);
  });
  it('plan B y comentarios solo con https', () => {
    expect(webTranslateUrl('https://www.nexusmods.com/schedule1/mods/1', 'es')).toContain('translate.google.com/translate?sl=auto&tl=es&u=https%3A');
    expect(webTranslateUrl('javascript:alert(1)', 'es')).toBeNull();
    expect(reviewsUrl('nexus', 'https://www.nexusmods.com/schedule1/mods/1?tab=files')).toBe('https://www.nexusmods.com/schedule1/mods/1?tab=posts');
    expect(reviewsUrl('curseforge', 'https://www.curseforge.com/ark/mods/x/')).toBe('https://www.curseforge.com/ark/mods/x/comments');
    expect(reviewsUrl('thunderstore', 'https://thunderstore.io/c/repo/p/a/b/')).toBeNull();
  });
});
