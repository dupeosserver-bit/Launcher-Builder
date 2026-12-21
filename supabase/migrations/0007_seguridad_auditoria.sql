-- Arreglos de la auditoría de seguridad del 14 nov 2026 (Builder 0.2.22). PENDIENTE: Yahir la aplica a mano
-- (SQL Editor de Supabase), DESPUÉS de la 0006. Vuelta atrás: supabase/rollbacks/0007_seguridad_auditoria.down.sql
-- No contiene correos, llaves ni secretos.
--
-- Qué hace:
--  1. (M3) El dueño ya no puede SUBIR fotos a una ficha aprobada: primero tiene que mandarla otra vez a revisión
--     («Corregir y reenviar» del Builder ya lo hace en ese orden). Borrar sí puede (borrar no mete contenido nuevo
--     y así puede eliminar su propia ficha con sus fotos).
--  2. (M4) Límite de búsquedas de CurseForge por usuario: 120 por minuto y 3000 por día. La Edge Function
--     curseforge-search llama a cf_rate_hit() antes de usar la llave; si dice que no, contesta 429.
--     Orden: aplicar esta migración ANTES de desplegar la función nueva (sin la función SQL la búsqueda falla).

-- ───────── 1. Fotos de fichas aprobadas ─────────
drop policy if exists "comunidad archivos: subir el dueño" on storage.objects;
create policy "comunidad archivos: subir el dueño" on storage.objects for insert with check (
  bucket_id = 'community' and exists (
    select 1 from public.community c where c.id::text = (storage.foldername(name))[1]
      and c.owner = auth.uid() and c.status <> 'aprobado'));

-- ───────── 2. Límite de CurseForge ─────────
create table public.cf_rate (
  owner uuid primary key references auth.users (id) on delete cascade,
  minute_start timestamptz not null default now(),
  minute_hits integer not null default 0,
  day_start timestamptz not null default now(),
  day_hits integer not null default 0
);
alter table public.cf_rate enable row level security;
-- Sin políticas: nadie la lee ni la cambia desde la app; solo cf_rate_hit() (security definer).
revoke all on public.cf_rate from anon, authenticated;

create function public.cf_rate_hit() returns boolean
  language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.cf_rate;
begin
  if uid is null then return false; end if;
  insert into public.cf_rate (owner) values (uid) on conflict (owner) do nothing;
  select * into r from public.cf_rate where owner = uid for update;
  if now() - r.minute_start >= interval '1 minute' then r.minute_start := now(); r.minute_hits := 0; end if;
  if now() - r.day_start >= interval '1 day' then r.day_start := now(); r.day_hits := 0; end if;
  if r.minute_hits >= 120 or r.day_hits >= 3000 then
    update public.cf_rate set minute_start = r.minute_start, minute_hits = r.minute_hits, day_start = r.day_start, day_hits = r.day_hits where owner = uid;
    return false;
  end if;
  update public.cf_rate set minute_start = r.minute_start, minute_hits = r.minute_hits + 1, day_start = r.day_start, day_hits = r.day_hits + 1 where owner = uid;
  return true;
end $$;
revoke all on function public.cf_rate_hit() from public, anon;
grant execute on function public.cf_rate_hit() to authenticated;
