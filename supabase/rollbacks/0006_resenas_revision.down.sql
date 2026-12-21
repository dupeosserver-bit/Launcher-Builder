-- Vuelta atrás de supabase/migrations/0006_resenas_revision.sql (solo si Yahir lo pide).
-- Antes de borrar la tabla, regresa a la ficha la última nota de cada envío rechazado (card.reviewNote), como estaba
-- en la 0.2.10, para que el creador no pierda el motivo. Las demás notas (aprobado/oculto) se pierden.
-- Ojo: con esto el Builder 0.2.11 deja de poder revisar con notas; vuelve a usar el Builder 0.2.10.

update public.community c set card = c.card || jsonb_build_object('reviewNote', r.note)
  from (select distinct on (launcher) launcher, note from public.community_reviews
        where status = 'rechazado' and note <> '' order by launcher, created_at desc) r
  where r.launcher = c.id and c.status = 'rechazado';

drop function if exists public.moderate_launcher(uuid, text, text);
drop trigger if exists community_sent_at on public.community;
drop function if exists public.community_sent_at();
alter table public.community drop column if exists sent_at;
drop table if exists public.community_reviews;
