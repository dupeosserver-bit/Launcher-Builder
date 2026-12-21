// Archivos de una ficha de la Comunidad que se pueden borrar con ella: solo los de su carpeta community/<id>/.
// La lista (card.photos, icon, cover) la escribe el dueño, así que una ruta de otra ficha se ignora.
export function ownCardFiles(id: string, card: { photos?: unknown; icon?: unknown; cover?: unknown } | null | undefined): string[] {
  const list = [...(Array.isArray(card?.photos) ? card!.photos as unknown[] : []), card?.icon, card?.cover];
  return list.filter((p): p is string => typeof p === 'string' && p.startsWith(`${id}/`) && !p.includes('..'));
}

/** Tipo de equipo de este celular en la tabla devices (0004_cuenta.sql solo acepta 'pc' o 'celular'). */
export const PHONE_KIND = 'celular';
export const isPhoneDevice = (d: { kind: string }) => d.kind === 'celular';
