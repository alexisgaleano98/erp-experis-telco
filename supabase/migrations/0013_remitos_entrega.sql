-- Remito de entrega de EPP y herramientas.
-- Depósito genera el remito (con número), lo imprime, lo firma quien retira y lo sube escaneado o en foto.
-- Recién con el remito firmado subido se registra la entrega y se cierra la solicitud.

create sequence if not exists public.remito_entrega_seq;

create table if not exists public.remitos_entrega (
  id bigint generated always as identity primary key,
  numero text not null unique default ('REM-' || lpad(nextval('public.remito_entrega_seq')::text, 4, '0')),
  solicitud_id bigint not null references public.solicitudes(id),
  retiro_nombre text not null,
  observacion text,
  items jsonb not null,                 -- foto de lo que se entrega: [{descripcion, talle, cantidad}]
  creado_por uuid references public.profiles(id),
  creado_en timestamptz not null default now(),
  archivo_path text,                    -- remito firmado (bucket solicitudes, carpeta remitos/)
  subido_por uuid references public.profiles(id),
  subido_en timestamptz,
  entrega_id bigint references public.entregas(id),
  anulado_en timestamptz,
  anulado_por uuid references public.profiles(id)
);
create index if not exists remitos_entrega_solicitud_idx on public.remitos_entrega (solicitud_id);

alter table public.remitos_entrega enable row level security;
drop policy if exists "leer" on public.remitos_entrega;
create policy "leer" on public.remitos_entrega for select using (public.es_usuario());
grant select on public.remitos_entrega to authenticated;

-- 1) Generar el remito: arma la lista de lo que está listo para entregar. Todavía no entrega nada.
create or replace function public.generar_remito_entrega(p_solicitud bigint, p_retiro text, p_observacion text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare s public.solicitudes; v_items jsonb; v_id bigint; v_num text;
begin
  if not public.tiene_rol('deposito') then raise exception 'Solo depósito puede generar remitos'; end if;
  if coalesce(trim(p_retiro), '') = '' then raise exception 'Falta quién retira'; end if;
  select * into s from public.solicitudes where id = p_solicitud for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if s.estado not in ('lista_para_retirar','en_compra') then
    raise exception 'No se puede entregar: la solicitud está %', s.estado;
  end if;
  select jsonb_agg(jsonb_build_object('descripcion', descripcion, 'talle', talle, 'cantidad', cantidad_autorizada) order by id)
    into v_items
    from public.solicitud_items
   where solicitud_id = p_solicitud and listo and not entregado and coalesce(cantidad_autorizada, 0) > 0;
  if v_items is null then raise exception 'No hay ítems listos para entregar'; end if;
  -- Si había un remito sin firmar de esta solicitud, queda anulado (se reemplaza por el nuevo).
  update public.remitos_entrega set anulado_en = now(), anulado_por = auth.uid()
   where solicitud_id = p_solicitud and archivo_path is null and anulado_en is null;
  insert into public.remitos_entrega (solicitud_id, retiro_nombre, observacion, items, creado_por)
  values (p_solicitud, trim(p_retiro), nullif(trim(coalesce(p_observacion, '')), ''), v_items, auth.uid())
  returning id, numero into v_id, v_num;
  perform public.auditar('generó remito', 'solicitud', s.numero, jsonb_build_object('remito', v_num, 'retira', trim(p_retiro)));
  return v_id;
end $$;

-- 2) Subir el remito firmado: registra la entrega y cierra la solicitud.
create or replace function public.cerrar_remito_entrega(p_remito bigint, p_archivo text)
returns text language plpgsql security definer set search_path = public as $$
declare r public.remitos_entrega; v_estado text; v_entrega bigint;
begin
  if not public.tiene_rol('deposito') then raise exception 'Solo depósito puede subir remitos'; end if;
  if coalesce(p_archivo, '') not like 'remitos/%' then raise exception 'Falta el archivo del remito firmado'; end if;
  select * into r from public.remitos_entrega where id = p_remito for update;
  if not found then raise exception 'Remito inexistente'; end if;
  if r.anulado_en is not null then raise exception 'Ese remito está anulado: generá uno nuevo'; end if;
  if r.archivo_path is not null then raise exception 'Ese remito ya se subió'; end if;
  v_estado := public.registrar_entrega(r.solicitud_id, r.retiro_nombre, r.observacion);
  select max(id) into v_entrega from public.entregas where solicitud_id = r.solicitud_id;
  update public.remitos_entrega set archivo_path = p_archivo, subido_por = auth.uid(), subido_en = now(), entrega_id = v_entrega
   where id = p_remito;
  perform public.auditar('subió remito firmado', 'solicitud', (select numero from public.solicitudes where id = r.solicitud_id), jsonb_build_object('remito', r.numero));
  return v_estado;
end $$;

-- 3) Anular un remito sin firmar (por ejemplo, si se cargó mal quién retira).
create or replace function public.anular_remito_entrega(p_remito bigint)
returns void language plpgsql security definer set search_path = public as $$
declare r public.remitos_entrega;
begin
  if not public.tiene_rol('deposito') then raise exception 'Solo depósito puede anular remitos'; end if;
  select * into r from public.remitos_entrega where id = p_remito for update;
  if not found or r.anulado_en is not null then return; end if;
  if r.archivo_path is not null then raise exception 'Ese remito ya está firmado y subido: no se puede anular'; end if;
  update public.remitos_entrega set anulado_en = now(), anulado_por = auth.uid() where id = p_remito;
  perform public.auditar('anuló remito', 'solicitud', (select numero from public.solicitudes where id = r.solicitud_id), jsonb_build_object('remito', r.numero));
end $$;

revoke execute on function public.generar_remito_entrega, public.cerrar_remito_entrega, public.anular_remito_entrega from public, anon;
grant execute on function public.generar_remito_entrega, public.cerrar_remito_entrega, public.anular_remito_entrega to authenticated, service_role;

-- Ya no se puede entregar sin remito: la entrega solo se registra al subir el remito firmado.
revoke execute on function public.registrar_entrega from authenticated;

-- Depósito sube los remitos firmados a la carpeta remitos/ del bucket de solicitudes.
drop policy if exists "deposito sube remitos" on storage.objects;
create policy "deposito sube remitos" on storage.objects for insert to authenticated
  with check (bucket_id = 'solicitudes' and name like 'remitos/%' and public.tiene_rol('deposito'));
