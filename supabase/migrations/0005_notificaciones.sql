-- Campana de notificaciones: avisos importantes por usuario, con "marcar como leída".
create table if not exists public.notificaciones (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references public.profiles(id) on delete cascade,
  clave text not null,                 -- evita repetir el mismo aviso
  tipo text not null,                  -- doc_por_vencer | doc_vencido | renovacion | solicitud
  titulo text not null,
  detalle text,
  link text,
  creada_en timestamptz not null default now(),
  leida_en timestamptz,
  unique (usuario_id, clave)
);
create index if not exists notificaciones_usuario_idx on public.notificaciones (usuario_id, leida_en, creada_en desc);

alter table public.notificaciones enable row level security;
drop policy if exists "ve las suyas" on public.notificaciones;
create policy "ve las suyas" on public.notificaciones for select using (usuario_id = auth.uid());
drop policy if exists "marca las suyas" on public.notificaciones;
create policy "marca las suyas" on public.notificaciones for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
grant select, update on public.notificaciones to authenticated;
grant all on public.notificaciones to service_role;

-- Crea los avisos que falten (no repite los que ya existen, leídos o no).
create or replace function public.sincronizar_notificaciones() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Documentos a 7 días o menos, y vencidos → rol que valida (y administradores)
  insert into public.notificaciones (usuario_id, clave, tipo, titulo, detalle, link)
  select pr.id,
         'doc:' || e.personal_id || ':' || e.tipo_id || ':' || e.vence || ':' || case when e.dias < 0 then 'vencido' else '7' end,
         case when e.dias < 0 then 'doc_vencido' else 'doc_por_vencer' end,
         case when e.dias < 0 then e.tipo || ' vencido · ' || e.nombre
              when e.dias = 0 then e.tipo || ' vence hoy · ' || e.nombre
              else e.tipo || ' vence en ' || e.dias || ' días · ' || e.nombre end,
         'Vence el ' || to_char(e.vence, 'DD/MM/YYYY') || coalesce(' · ' || e.cuadrilla, ''),
         '/documentacion/' || e.personal_id
  from public.v_doc_estado e
  join public.profiles pr on pr.activo and (e.rol_validador = any(pr.roles) or 'admin' = any(pr.roles))
  where e.vence is not null and e.dias <= 7
  on conflict (usuario_id, clave) do nothing;

  -- Renovaciones esperando validación → rol que valida (y administradores)
  insert into public.notificaciones (usuario_id, clave, tipo, titulo, detalle, link)
  select pr.id, 'ren:' || d.id, 'renovacion',
         'Renovación para validar · ' || p.nombre,
         t.nombre || ' · recibido el ' || to_char(d.creado_en at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY'),
         '/documentacion/' || d.personal_id
  from public.documentos d
  join public.personal p on p.id = d.personal_id
  join public.tipos_documento t on t.id = d.tipo_id
  join public.profiles pr on pr.activo and (t.rol_validador = any(pr.roles) or 'admin' = any(pr.roles))
  where d.estado = 'pendiente_validacion'
  on conflict (usuario_id, clave) do nothing;

  -- Solicitudes de EPP pendientes de autorizar → aprobadores (y administradores)
  insert into public.notificaciones (usuario_id, clave, tipo, titulo, detalle, link)
  select pr.id, 'sol:' || s.id, 'solicitud',
         'Solicitud ' || s.numero || ' para autorizar',
         p.nombre || ' · ' || s.motivo,
         '/solicitudes/' || s.id
  from public.solicitudes s
  join public.personal p on p.id = s.solicitante_id
  join public.profiles pr on pr.activo and ('aprobador' = any(pr.roles) or 'admin' = any(pr.roles))
  where s.estado = 'pendiente'
  on conflict (usuario_id, clave) do nothing;
end;
$$;
revoke execute on function public.sincronizar_notificaciones() from public, anon;
grant execute on function public.sincronizar_notificaciones() to authenticated, service_role;
