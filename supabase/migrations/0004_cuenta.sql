-- Cuenta del creador (aprobado por Yahir el 5-nov-2026): foto de perfil, dispositivos conectados.
-- No contiene correos, llaves ni secretos. «Eliminar mi cuenta» va por la Edge Function delete-account.

-- Foto de perfil: ruta dentro del almacén «avatars» (<id del usuario>/avatar.<ext>).
alter table public.profiles add column avatar_url text check (avatar_url is null or char_length(avatar_url) <= 200);

-- Almacén privado de fotos: solo imágenes de hasta 2 MB; cada quien solo la suya.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/png', 'image/jpeg', 'image/webp']);
create policy "avatar: solo el dueño" on storage.objects for all
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Dispositivos conectados (PC y celular): nombre del equipo y última vez visto. Cada quien solo ve los suyos.
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null check (kind in ('pc', 'celular')),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (owner, name, kind)
);
alter table public.devices enable row level security;
create policy "dispositivos: solo los propios" on public.devices for all using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update, delete on public.devices to authenticated;
