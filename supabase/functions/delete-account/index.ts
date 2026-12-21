// «Eliminar mi cuenta» (aprobado por Yahir el 5-nov-2026). Solo el propio usuario, con sesión, y escribiendo la
// confirmación. Borra sus archivos (foto, proyectos, fotos de sus fichas de Comunidad) y luego la cuenta; lo demás
// (perfil, proyectos, novedades, fichas, dispositivos) se borra en cascada. La llave de servicio existe solo aquí.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { listAllFiles } from './walk.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Usa POST.' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const sb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data } = await sb.auth.getUser(); const user = data?.user;
  if (!user) return json({ error: 'Inicia sesión.' }, 401);
  let p: { confirm?: unknown };
  try { p = await req.json(); } catch { return json({ error: 'Pedido no válido.' }, 400); }
  if (p.confirm !== 'ELIMINAR') return json({ error: 'Falta la confirmación.' }, 400);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // También las subcarpetas (project-files/<uid>/<proyecto>/...); se borra de 500 en 500.
  const wipe = async (bucket: string, prefix: string) => {
    const names = await listAllFiles(admin.storage.from(bucket), prefix);
    for (let i = 0; i < names.length; i += 500) await admin.storage.from(bucket).remove(names.slice(i, i + 500));
  };
  await wipe('avatars', user.id);
  await wipe('project-files', user.id);
  const { data: fichas } = await admin.from('community').select('id').eq('owner', user.id);
  for (const f of fichas ?? []) await wipe('community', f.id);
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
});
