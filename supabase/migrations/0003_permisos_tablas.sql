-- Permisos de uso de las tablas (este proyecto no los da por defecto). Lo que cada quien ve o cambia lo deciden las reglas RLS de 0001.
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.projects, public.news to authenticated;
grant select, insert, update, delete on public.community to authenticated;
grant select on public.community to anon;
grant select, insert, update on public.reports to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
