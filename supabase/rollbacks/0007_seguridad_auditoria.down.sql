-- Vuelta atrás de 0007_seguridad_auditoria.sql (deja las reglas como en la 0001).
drop function if exists public.cf_rate_hit();
drop table if exists public.cf_rate;
drop policy if exists "comunidad archivos: subir el dueño" on storage.objects;
create policy "comunidad archivos: subir el dueño" on storage.objects for insert with check (
  bucket_id = 'community' and exists (
    select 1 from public.community c where c.id::text = (storage.foldername(name))[1] and c.owner = auth.uid()));
