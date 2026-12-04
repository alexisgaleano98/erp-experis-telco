-- Configuración pasa a la sección Personal: además del Administrador,
-- el rol Administración (documentador) puede editar tipos de documento y cuadrillas.
drop policy if exists "admin escribe" on public.tipos_documento;
create policy "admin o administracion escribe" on public.tipos_documento for all
  using (public.tiene_rol('administracion')) with check (public.tiene_rol('administracion'));

drop policy if exists "admin escribe" on public.cuadrillas;
create policy "admin o administracion escribe" on public.cuadrillas for all
  using (public.tiene_rol('administracion')) with check (public.tiene_rol('administracion'));
