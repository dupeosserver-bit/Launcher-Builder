// Límite de búsquedas por usuario (migración 0007: función cf_rate_hit). Sin Deno: se prueba con vitest.
// Si la base no responde o dice que no, no se llama a CurseForge (la llave del dueño no se gasta).
type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

export async function rateLimitOk(sb: Rpc): Promise<boolean> {
  try { const { data, error } = await sb.rpc('cf_rate_hit'); return !error && data === true; }
  catch { return false; }
}
