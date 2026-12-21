// Tamaño y posición normales de la ventana del launcher (se recuerdan en player.json → window).
export type Rect = { x: number; y: number; width: number; height: number };
export type SavedWindow = Rect & { maximized?: boolean };

/**
 * Lo guardado, si todavía cabe en alguna pantalla (el jugador pudo desconectar un monitor o cambiar la resolución).
 * Se recorta a la pantalla y al tamaño mínimo; null = usar el tamaño de siempre centrado.
 */
export function restoreBounds(saved: unknown, workAreas: readonly Rect[], min: { width: number; height: number }): SavedWindow | null {
  const s = saved as Partial<SavedWindow> | null | undefined;
  if (!s || ![s.x, s.y, s.width, s.height].every(v => Number.isFinite(v))) return null;
  // La franja de arriba (la que sirve para arrastrar) debe quedar visible en una pantalla.
  const area = workAreas.find(a => s.x! + s.width! > a.x + 40 && s.x! < a.x + a.width - 40 && s.y! >= a.y - 10 && s.y! < a.y + a.height - 40);
  if (!area) return null;
  const width = Math.round(Math.min(Math.max(s.width!, min.width), area.width));
  const height = Math.round(Math.min(Math.max(s.height!, min.height), area.height));
  const x = Math.round(Math.min(Math.max(s.x!, area.x), area.x + area.width - width));
  const y = Math.round(Math.min(Math.max(s.y!, area.y), area.y + area.height - height));
  return { x, y, width, height, maximized: s.maximized === true };
}
