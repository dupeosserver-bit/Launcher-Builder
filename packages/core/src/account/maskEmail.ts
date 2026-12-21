// Correo oculto para mostrar en pantalla («y⋯@gmail.com»): sin dependencias de Node, lo usa también el celular.
export function maskEmail(email: string | null | undefined): string {
  const s = String(email ?? '').trim(); const at = s.lastIndexOf('@');
  if (at < 1) return s ? '⋯' : '';
  return `${s[0]}⋯${s.slice(at)}`;
}
