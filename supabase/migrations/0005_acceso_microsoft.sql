-- Acceso limitado al inicio de sesión con Microsoft (aprobado por Yahir el 6-nov-2026).
-- Yahir (admin) decide qué creadores pueden usar SU Client ID de Microsoft. El Builder solo lo mete en el .exe de los
-- creadores con permiso, y el launcher del jugador pregunta aquí (ms_access_ok) antes de iniciar sesión.
-- Nada más: no se cambian tablas existentes ni datos.

create table public.ms_access (
  creator uuid primary key references auth.users (id) on delete cascade,
  granted_by uuid default auth.uid() references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 200)
);
alter table public.ms_access enable row level security;
create policy "acceso microsoft: leer el propio o admin" on public.ms_access for select using (creator = auth.uid() or public.is_admin());
create policy "acceso microsoft: solo admin agrega" on public.ms_access for insert with check (public.is_admin());
create policy "acceso microsoft: solo admin quita" on public.ms_access for delete using (public.is_admin());
grant select, insert, delete on public.ms_access to authenticated;

-- Solo responde sí/no (nunca nombres ni correos). La puede llamar el launcher del jugador sin cuenta.
create function public.ms_access_ok(creator uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.ms_access a where a.creator = ms_access_ok.creator)
         or exists (select 1 from public.profiles p where p.id = ms_access_ok.creator and p.role = 'admin') $$;
revoke all on function public.ms_access_ok(uuid) from public;
grant execute on function public.ms_access_ok(uuid) to anon, authenticated;
