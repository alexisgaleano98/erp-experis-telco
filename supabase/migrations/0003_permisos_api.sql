-- Supabase ya no da acceso automático a las tablas nuevas.
-- Usuarios logueados: acceso a las tablas, filtrado por las reglas de seguridad (RLS) de 0001.
-- Clave de servicio (bot y tarea diaria): acceso total. Anónimos: nada.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;

alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
