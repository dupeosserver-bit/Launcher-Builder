-- Nube del Launcher Builder (Etapa 2). Lista aprobada por Yahir el 5-nov-2026 (SUPABASE-PLAN.md).
-- Se aplica UNA vez, cuando el proyecto de Supabase esté activo. No contiene correos, llaves ni secretos.

-- ───────── Perfiles y rol de administrador ─────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 40),
  role text not null default 'creator' check (role in ('creator', 'admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- ¿El usuario actual es admin? (security definer: lee profiles sin depender de las políticas de quien llama)
create function public.is_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

create policy "perfil: leer el propio o admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "perfil: cambiar el propio" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Nadie cambia su propio rol desde la app: solo el servidor (SQL del panel / service role).
create function public.lock_role() returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and coalesce(auth.role(), '') <> 'service_role' and current_user <> 'postgres' then
    raise exception 'El rol solo lo cambia el servidor';
  end if;
  return new;
end $$;
create trigger profiles_lock_role before update on public.profiles for each row execute function public.lock_role();

-- Al registrarse: su fila de perfil como 'creator'.
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public
  as $$ begin insert into public.profiles (id, name) values (new.id, coalesce(new.raw_user_meta_data->>'username', '')); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ───────── Proyectos (sincronizar PC y celular) ─────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  game text not null default 'minecraft',
  pack_version text not null default '1.0.0',
  data jsonb not null default '{}'::jsonb,
  device text,
  updated_at timestamptz not null default now()
);
alter table public.projects enable row level security;
create policy "proyectos: solo el dueño" on public.projects for all using (owner = auth.uid()) with check (owner = auth.uid());

-- ───────── Novedades ─────────
create table public.news (
  id uuid primary key default gen_random_uuid(),
  project uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  hidden boolean not null default false,
  until timestamptz
);
alter table public.news enable row level security;
create policy "novedades: dueño del proyecto" on public.news for all
  using (exists (select 1 from public.projects p where p.id = project and p.owner = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project and p.owner = auth.uid()));

-- ───────── Comunidad ─────────
create table public.community (
  id uuid primary key default gen_random_uuid(),
  project uuid references public.projects (id) on delete set null,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card jsonb not null default '{}'::jsonb,          -- descripción, mods, RAM, peso, gama, fotos
  status text not null default 'en_revision' check (status in ('en_revision', 'aprobado', 'rechazado', 'oculto')),
  downloads integer not null default 0,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.community enable row level security;
create policy "comunidad: todos ven lo aprobado" on public.community for select using (status = 'aprobado' or owner = auth.uid() or public.is_admin());
create policy "comunidad: el dueño manda a revisión" on public.community for insert with check (owner = auth.uid() and status = 'en_revision');
-- El dueño puede editar su ficha, pero cualquier cambio la regresa a revisión (no puede aprobarse solo).
create policy "comunidad: el dueño edita (vuelve a revisión)" on public.community for update using (owner = auth.uid()) with check (owner = auth.uid() and status = 'en_revision');
create policy "comunidad: admin modera" on public.community for update using (public.is_admin()) with check (public.is_admin());
create policy "comunidad: borrar dueño o admin" on public.community for delete using (owner = auth.uid() or public.is_admin());

-- ───────── Reportes ─────────
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  launcher uuid not null references public.community (id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  created_at timestamptz not null default now(),
  resolved boolean not null default false
);
alter table public.reports enable row level security;
create policy "reportes: cualquiera con cuenta reporta" on public.reports for insert with check (reporter = auth.uid());
create policy "reportes: solo admin ve" on public.reports for select using (public.is_admin());
create policy "reportes: solo admin resuelve" on public.reports for update using (public.is_admin()) with check (public.is_admin());

-- ───────── Archivos (Storage) ─────────
-- Ambos cajones son PRIVADOS: nada se ve por URL pública. Se leen con permisos (o URL firmada).
insert into storage.buckets (id, name, public) values ('project-files', 'project-files', false), ('community', 'community', false);

-- project-files/<id del usuario>/...: solo el dueño.
create policy "archivos: solo el dueño" on storage.objects for all
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = auth.uid()::text);

-- community/<id de la ficha>/...: se LEE solo si esa ficha está aprobada (o eres el dueño o admin).
-- Así, fotos y .exe de launchers NO aprobados no los puede ver nadie más.
create policy "comunidad archivos: leer si está aprobado" on storage.objects for select using (
  bucket_id = 'community' and exists (
    select 1 from public.community c where c.id::text = (storage.foldername(name))[1]
      and (c.status = 'aprobado' or c.owner = auth.uid() or public.is_admin())));
create policy "comunidad archivos: subir el dueño" on storage.objects for insert with check (
  bucket_id = 'community' and exists (
    select 1 from public.community c where c.id::text = (storage.foldername(name))[1] and c.owner = auth.uid()));
create policy "comunidad archivos: borrar dueño o admin" on storage.objects for delete using (
  bucket_id = 'community' and exists (
    select 1 from public.community c where c.id::text = (storage.foldername(name))[1] and (c.owner = auth.uid() or public.is_admin())));

-- Marcar la cuenta de Yahir como admin: se ejecuta APARTE (no aquí), con su correo, cuando ya se haya registrado:
--   update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<su correo>');
