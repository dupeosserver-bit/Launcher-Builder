// Ayudante del servidor para CurseForge (aprobado por Yahir el 5-nov-2026).
// La llave de CurseForge vive SOLO aquí, como secreto CURSEFORGE_API_KEY (Supabase → Edge Functions → Secrets).
// Solo atiende a usuarios con sesión iniciada y solo deja pasar las llamadas de búsqueda y archivos de mods que usa
// el Launcher Builder. Pide { path, body? }: path = ruta de la API v1 de CurseForge (p. ej. "/mods/search?gameId=432").
import { createClient } from 'npm:@supabase/supabase-js@2';
import { rateLimitOk } from './limit.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Rutas permitidas (lectura). La parte antes de «?» es fija; la consulta solo con caracteres normales.
const Q = '(\\?[\\w=&%.,:+-]{0,600})?';
const GET_OK = [new RegExp(`^/games/\\d{1,9}$`), new RegExp(`^/games${Q}$`), new RegExp(`^/mods/search${Q}$`), new RegExp(`^/mods/\\d{1,10}$`),
  new RegExp(`^/mods/\\d{1,10}/files${Q}$`), new RegExp(`^/mods/\\d{1,10}/description$`)];
// Consultas por lista de ids (POST de CurseForge, también solo lectura).
// '/fingerprints/432': huellas murmur2 de un jar para saber si ya está en CurseForge (mismo mod desde Modrinth).
const POST_OK: Record<string, string> = { '/mods/files': 'fileIds', '/mods': 'modIds', '/fingerprints/432': 'fingerprints' };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Usa POST.' }, 405);
  // Solo con sesión: el token del usuario se comprueba con Supabase Auth.
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data } = await sb.auth.getUser();
  if (!data?.user) return json({ error: 'Inicia sesión para buscar en CurseForge.' }, 401);
  const key = Deno.env.get('CURSEFORGE_API_KEY');
  if (!key) return json({ error: 'CF_NOT_CONFIGURED' }, 503);

  let p: { path?: unknown; body?: unknown };
  try { p = await req.json(); } catch { return json({ error: 'Pedido no válido.' }, 400); }
  const path = typeof p.path === 'string' ? p.path : '';
  let method = 'GET'; let body: string | undefined;
  if (p.body !== undefined) {
    const field = POST_OK[path]; const ids = field ? (p.body as Record<string, unknown>)?.[field] : undefined;
    if (!field || !Array.isArray(ids) || ids.length > 200 || !ids.every(n => Number.isInteger(n) && (n as number) > 0)) return json({ error: 'Ruta no permitida.' }, 403);
    method = 'POST'; body = JSON.stringify({ [field]: ids });
  } else if (!GET_OK.some(r => r.test(path))) return json({ error: 'Ruta no permitida.' }, 403);
  // Tope por usuario (120 por minuto, 3000 por día; migración 0007). Se cuenta con el token del propio usuario.
  if (!(await rateLimitOk(sb))) return json({ error: 'CF_RATE_LIMIT' }, 429);

  const r = await fetch(`https://api.curseforge.com/v1${path}`, { method, body,
    headers: { 'x-api-key': key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
  return new Response(await r.text(), { status: r.status, headers: { ...CORS, 'Content-Type': r.headers.get('content-type') ?? 'application/json' } });
});
