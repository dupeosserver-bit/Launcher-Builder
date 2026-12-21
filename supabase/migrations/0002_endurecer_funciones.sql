-- Ajustes del revisor de seguridad de Supabase sobre las funciones de 0001 (5-nov-2026).
alter function public.lock_role() set search_path = public;
-- handle_new_user solo la usa el trigger de registro; nadie debe poder llamarla por la API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
