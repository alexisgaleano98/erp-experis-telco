-- Notificaciones: títulos que concuerdan con cualquier documento y un solo aviso por documento.
create or replace function public.sincronizar_notificaciones() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notificaciones (usuario_id, clave, tipo, titulo, detalle, link)
  select pr.id,
         'doc:' || e.personal_id || ':' || e.tipo_id || ':' || e.vence || ':' || case when e.dias < 0 then 'vencido' else '7' end,
         case when e.dias < 0 then 'doc_vencido' else 'doc_por_vencer' end,
         case when e.dias < 0 then 'Vencido: ' || e.tipo || ' · ' || e.nombre
              when e.dias = 0 then 'Vence hoy: ' || e.tipo || ' · ' || e.nombre
              when e.dias = 1 then 'Vence mañana: ' || e.tipo || ' · ' || e.nombre
              else 'Vence en ' || e.dias || ' días: ' || e.tipo || ' · ' || e.nombre end,
         'Vence el ' || to_char(e.vence, 'DD/MM/YYYY') || coalesce(' · ' || e.cuadrilla, ''),
         '/documentacion/' || e.personal_id
  from public.v_doc_estado e
  join public.profiles pr on pr.activo and (e.rol_validador = any(pr.roles) or 'admin' = any(pr.roles))
  where e.vence is not null and e.dias <= 7
  on conflict (usuario_id, clave) do nothing;

  -- Si el documento ya venció, el aviso previo ("vence en…") se da por leído: queda uno solo.
  update public.notificaciones n set leida_en = now()
  where n.leida_en is null and n.tipo = 'doc_por_vencer'
    and exists (select 1 from public.notificaciones v
                where v.usuario_id = n.usuario_id and v.clave = left(n.clave, length(n.clave) - 1) || 'vencido');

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

-- Corrige los títulos de los avisos que ya existen.
update public.notificaciones set titulo = 'Vencido: ' || replace(titulo, ' vencido · ', ' · ')
  where tipo = 'doc_vencido' and titulo like '% vencido · %';
update public.notificaciones set titulo = 'Vence hoy: ' || replace(titulo, ' vence hoy · ', ' · ')
  where tipo = 'doc_por_vencer' and titulo like '% vence hoy · %';
update public.notificaciones set titulo = regexp_replace(titulo, '^(.*) vence en ([0-9]+) días · (.*)$', 'Vence en \2 días: \1 · \3')
  where tipo = 'doc_por_vencer' and titulo ~ ' vence en [0-9]+ días · ';

-- Aplica ya la regla de "uno solo por documento".
select public.sincronizar_notificaciones();
