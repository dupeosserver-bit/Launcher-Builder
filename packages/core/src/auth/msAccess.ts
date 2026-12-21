// Acceso limitado al inicio de sesión con Microsoft (migración 0005): Yahir (admin) autoriza creadores.
// La función ms_access_ok de Supabase solo responde sí/no; la llama el launcher del jugador sin cuenta (llave pública).
type Fetcher = typeof fetch;

/** ¿Ese creador puede usar el inicio de sesión con Microsoft? Lanza un error si no hay respuesta (sin red). */
export async function msAccessOk(sb: { url: string; anonKey: string }, creator: string, f: Fetcher = fetch): Promise<boolean> {
  const r = await f(`${sb.url.replace(/\/+$/, '')}/rest/v1/rpc/ms_access_ok`, { method: 'POST',
    headers: { apikey: sb.anonKey, Authorization: `Bearer ${sb.anonKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ creator }) });
  if (!r.ok) throw new Error(`Sin respuesta del servidor (${r.status})`);
  return (await r.json()) === true;
}

export const MS_NOT_ALLOWED = 'Este launcher no tiene permiso para iniciar sesión con Microsoft. Pídeselo al creador del launcher.';
export const MS_CANT_CHECK = 'No se pudo comprobar el permiso para iniciar sesión con Microsoft. Revisa tu conexión e inténtalo otra vez.';
