// «Traducir» la descripción de un mod (0.2.34): gratis y sin llave, con el traductor web de Google (cliente «gtx»).
// Solo se manda el texto PÚBLICO del mod (el que ya se ve en Nexus/Thunderstore/CurseForge), nunca datos del usuario.
// Puro (sin red): lo prueba vitest y lo usa el main, que hace la petición.

export const TRANSLATE_HOST = 'https://translate.googleapis.com';
/** Hasta cuánto texto se traduce de una vez (una descripción muy larga se corta aquí). */
export const MAX_CHARS = 30_000;
const CHUNK = 3_500;

/** Idioma de la app → código del traductor ('pt-BR' → 'pt'; 'zh-CN' se queda). null si no es un código válido. */
export function targetLang(lang: string): string | null {
  const s = String(lang ?? '').trim();
  if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(s)) return null;
  if (/^zh-(CN|TW)$/i.test(s)) return s.slice(0, 3) + s.slice(3).toUpperCase();
  return s.split('-')[0].toLowerCase();
}

/** Agrupa los párrafos en trozos de ~3500 letras (un párrafo por línea) sin pasar de MAX_CHARS en total. */
export function chunkTexts(texts: string[], size = CHUNK, max = MAX_CHARS): string[][] {
  const out: string[][] = []; let cur: string[] = []; let len = 0; let total = 0;
  for (const raw of texts) {
    const t = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
    if (total + t.length > max) break;
    total += t.length;
    if (cur.length && len + t.length + 1 > size) { out.push(cur); cur = []; len = 0; }
    cur.push(t); len += t.length + 1;
  }
  if (cur.length) out.push(cur);
  return out;
}

export function translateUrl(to: string): string {
  return `${TRANSLATE_HOST}/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(to)}&dt=t`;
}

/** Respuesta del traductor ([[["traducido","original",…],…],…,"en"]) → texto y el idioma que detectó. */
export function parseTranslate(j: unknown): { text: string; from: string | null } {
  if (!Array.isArray(j) || !Array.isArray(j[0])) throw new Error('juegos.detail.translateFailed');
  const text = (j[0] as unknown[]).map(s => Array.isArray(s) && typeof s[0] === 'string' ? s[0] : '').join('');
  const from = typeof j[2] === 'string' ? j[2] : null;
  return { text, from };
}

/** El trozo traducido vuelve con un párrafo por línea; si el traductor juntó o partió líneas, se usan tal cual vengan. */
export function splitBack(text: string, want: number): string[] {
  const lines = text.split('\n').map(s => s.trim());
  if (lines.length === want) return lines;
  return lines.filter(Boolean);
}

/** Página del mod abierta en el traductor web (plan B si falla dentro de la app). */
export function webTranslateUrl(pageUrl: string, to: string): string | null {
  if (!/^https:\/\/[^\s"'<>]+$/.test(pageUrl)) return null;
  return `https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(to)}&u=${encodeURIComponent(pageUrl)}`;
}

/** Dónde leer las reseñas/comentarios del mod (las API no los dan): pestaña de comentarios de cada página. */
export function reviewsUrl(source: string, pageUrl: string): string | null {
  if (!/^https:\/\/[^\s"'<>]+$/.test(pageUrl)) return null;
  const base = pageUrl.replace(/[?#].*$/, '').replace(/\/$/, '');
  if (source === 'nexus') return `${base}?tab=posts`;
  if (source === 'curseforge') return `${base}/comments`;
  if (source === 'workshop') return pageUrl;
  return null;   // Thunderstore no tiene comentarios: solo el «me gusta»
}
