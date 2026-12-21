-- Reseñas de revisión de la Comunidad (Builder 0.2.11). PENDIENTE: Yahir tiene que aprobarla antes de aplicarla.
-- Vuelta atrás: supabase/rollbacks/0006_resenas_revision.down.sql
--
-- Qué hace:
--  1. Tabla community_reviews: cada vez que el admin aprueba, rechaza u oculta un envío queda una fila con el estado,
--     la nota para el creador (lo que le falta, lo que está mal) y la fecha. Es el historial de revisiones.
--  2. Reglas (RLS): solo el admin escribe notas; solo el creador de ESE envío y el admin las leen. Nadie las edita ni
--     las borra (se borran solas si se borra el envío). Sin cuenta (anon) no se ve nada.
--  3. community.sent_at: cuándo se mandó (o se volvió a mandar) a revisión. Lo pone la base, no la app.
--  4. Función moderate_launcher: cambia el estado y guarda la nota en un solo paso (o las dos cosas o ninguna).
--  5. Pasa los motivos de rechazo viejos (card.reviewNote, que quedaban dentro de la ficha pública) a la tabla nueva
--     y los quita de la ficha. No contiene correos, llaves ni secretos.

-- ───────── 1. Historial de revisiones ─────────
create table public.community_reviews (
  id uuid primary key default gen_random_uuid(),
  launcher uuid not null references public.community (id) on delete cascade,
  reviewer uuid default auth.uid() references auth.users (id) on delete set null,
  status text not null check (status in ('aprobado', 'rechazado', 'oculto')),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index community_reviews_launcher on public.community_reviews (launcher, created_at desc);
alter table public.community_reviews enable row level security;

-- ───────── 2. Reglas ─────────
create policy "reseñas: leer el creador del envío o admin" on public.community_reviews for select using (
  public.is_admin() or exists (select 1 from public.community c where c.id = launcher and c.owner = auth.uid()));
create policy "reseñas: solo admin escribe" on public.community_reviews for insert with check (
  public.is_admin() and reviewer = auth.uid());
-- Sin políticas de update ni delete: nadie (ni el admin desde la app) cambia o borra una reseña ya escrita.
grant select, insert on public.community_reviews to authenticated;

-- ───────── 3. Fecha de envío / reenvío ─────────
alter table public.community add column sent_at timestamptz not null default now();
update public.community set sent_at = created_at;

-- Al enviar, y cuando un envío vuelve a «en revisión» (el creador lo corrige y lo reenvía), la base pone la fecha.
-- La app no la puede inventar: en cualquier otro cambio se queda la que estaba.
create function public.community_sent_at() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or (new.status = 'en_revision' and old.status is distinct from 'en_revision') then new.sent_at := now();
  else new.sent_at := old.sent_at; end if;
  return new;
end $$;
create trigger community_sent_at before insert or update on public.community for each row execute function public.community_sent_at();

-- ───────── 4. Moderar con nota en un solo paso ─────────
-- security invoker: corre con los permisos de quien llama, así que las reglas RLS de arriba siguen mandando.
create function public.moderate_launcher(launcher uuid, new_status text, note text default '') returns void
  language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Solo el administrador revisa envíos'; end if;
  if new_status not in ('aprobado', 'rechazado', 'oculto') then raise exception 'Estado no válido'; end if;
  update public.community set status = new_status, reviewed_at = now() where id = moderate_launcher.launcher;
  if not found then raise exception 'El envío ya no existe'; end if;
  insert into public.community_reviews (launcher, reviewer, status, note)
    values (moderate_launcher.launcher, auth.uid(), new_status, left(btrim(coalesce(moderate_launcher.note, '')), 1000));
end $$;
revoke all on function public.moderate_launcher(uuid, text, text) from public, anon;
grant execute on function public.moderate_launcher(uuid, text, text) to authenticated;

-- ───────── 5. Motivos viejos: de la ficha pública a la tabla privada ─────────
insert into public.community_reviews (launcher, reviewer, status, note, created_at)
  select id, null, case when status in ('aprobado', 'rechazado', 'oculto') then status else 'rechazado' end,
         left(card->>'reviewNote', 1000), coalesce(reviewed_at, created_at)
  from public.community where coalesce(card->>'reviewNote', '') <> '';
update public.community set card = card - 'reviewNote' where card ? 'reviewNote';
