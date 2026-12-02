-- =====================================================================
-- ERP Experis Telco · Fase 1
-- Solicitudes de EPP y herramientas · Documentación y vencimientos · Usuarios
-- Pegar completo en Supabase › SQL Editor › Run (una sola vez).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Usuarios del ERP (los que entran a la web). Los team leaders NO son
-- usuarios: usan el bot y viven en la tabla "personal".
-- Roles: admin, aprobador, deposito, ehs, administracion, consulta
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nombre text,
  roles text[] not null default '{}',
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  constraint roles_validos check (roles <@ array['admin','aprobador','deposito','ehs','administracion','consulta']::text[])
);

-- Crea el perfil automáticamente cuando alguien se registra o es invitado.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, nombre)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ¿El usuario actual tiene alguno de estos roles? (admin siempre puede)
create or replace function public.tiene_rol(variadic r text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.activo
      and (p.roles && r or 'admin' = any(p.roles))
  );
$$;

-- ¿Es un usuario activo con algún rol? (puede ver la app)
create or replace function public.es_usuario() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.activo and cardinality(p.roles) > 0);
$$;

-- ---------------------------------------------------------------------
-- Auditoría: quién hizo qué. Solo se inserta desde funciones; no se edita.
-- ---------------------------------------------------------------------
create table public.auditoria (
  id bigint generated always as identity primary key,
  usuario_id uuid references public.profiles(id),
  actor text,                       -- nombre visible (usuario o "Bot WhatsApp")
  accion text not null,
  entidad text not null,
  entidad_id text,
  detalle jsonb not null default '{}',
  creado_en timestamptz not null default now()
);

create or replace function public.auditar(p_accion text, p_entidad text, p_entidad_id text, p_detalle jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (usuario_id, actor, accion, entidad, entidad_id, detalle)
  values (auth.uid(),
          coalesce((select coalesce(nombre, email) from public.profiles where id = auth.uid()), 'Bot WhatsApp'),
          p_accion, p_entidad, p_entidad_id, coalesce(p_detalle, '{}'));
end $$;

-- ---------------------------------------------------------------------
-- Cuadrillas y personal de campo
-- ---------------------------------------------------------------------
create table public.cuadrillas (
  id int generated always as identity primary key,
  nombre text not null unique,
  activa boolean not null default true
);

create table public.personal (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cargo text not null check (cargo in ('T. Leader','Torrista','Installer','Chofer','Otro')),
  cuadrilla_id int references public.cuadrillas(id),
  legajo text,
  telefono_whatsapp text unique,     -- solo dígitos con código de país, ej. 5491123456789
  fecha_ingreso date,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  constraint telefono_formato check (telefono_whatsapp is null or telefono_whatsapp ~ '^[0-9]{10,15}$')
);
create index on public.personal (cuadrilla_id);

-- ---------------------------------------------------------------------
-- Catálogo de EPP y herramientas (con stock del depósito)
-- ---------------------------------------------------------------------
create table public.catalogo_items (
  id int generated always as identity primary key,
  nombre text not null,
  tipo text not null check (tipo in ('EPP','Herramienta')),
  talles text[] not null default '{}',   -- vacío = no pide talle
  stock int not null default 0 check (stock >= 0),
  stock_minimo int not null default 0,
  ubicacion text,
  activo boolean not null default true,
  unique (nombre, tipo)
);

-- ---------------------------------------------------------------------
-- Solicitudes de EPP y herramientas
-- Estados: pendiente → (rechazada) | en_compra | lista_para_retirar → entregada
-- ---------------------------------------------------------------------
create table public.solicitudes (
  id bigint generated always as identity primary key,
  numero text generated always as ('SOL-' || lpad(id::text, 4, '0')) stored,
  creada_en timestamptz not null default now(),
  origen text not null default 'whatsapp' check (origen in ('whatsapp','web')),
  solicitante_id uuid not null references public.personal(id),
  cuadrilla_id int references public.cuadrillas(id),
  destinatario text,                    -- para quién es (si no es el TL)
  motivo text not null check (motivo in ('Rotura','Desgaste','Pérdida','Ingreso nuevo','Otro')),
  comentario text,
  estado text not null default 'pendiente'
    check (estado in ('pendiente','rechazada','en_compra','lista_para_retirar','entregada')),
  resuelta_por uuid references public.profiles(id),
  resuelta_en timestamptz,
  comentario_resolucion text,
  entregada_en timestamptz
);
create index on public.solicitudes (estado);
create index on public.solicitudes (solicitante_id);

create table public.solicitud_items (
  id bigint generated always as identity primary key,
  solicitud_id bigint not null references public.solicitudes(id) on delete cascade,
  item_id int references public.catalogo_items(id),
  descripcion text not null,            -- nombre del ítem o texto libre ("Otro")
  talle text,
  cantidad_pedida int not null check (cantidad_pedida > 0),
  cantidad_autorizada int check (cantidad_autorizada >= 0),
  origen text check (origen in ('stock','compra')),
  listo boolean not null default false,  -- en depósito y separado para retirar
  entregado boolean not null default false
);
create index on public.solicitud_items (solicitud_id);

create table public.solicitud_fotos (
  id bigint generated always as identity primary key,
  solicitud_id bigint not null references public.solicitudes(id) on delete cascade,
  storage_path text not null,
  creada_en timestamptz not null default now()
);

create table public.entregas (
  id bigint generated always as identity primary key,
  solicitud_id bigint not null references public.solicitudes(id),
  entregado_por uuid references public.profiles(id),
  retiro_nombre text not null,          -- quién retiró físicamente
  observacion text,
  entregado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Documentación del personal
-- ---------------------------------------------------------------------
create table public.tipos_documento (
  id int generated always as identity primary key,
  nombre text not null unique,
  aplica_a_cargos text[],                -- null = a todos
  vigencia_meses int,                    -- sugerencia para calcular el vencimiento
  avisos_dias int[] not null default '{30,15,7}',
  rol_validador text not null default 'ehs' check (rol_validador in ('admin','ehs','administracion','deposito')),
  bloquea boolean not null default true, -- vencido o sin dato bloquea para campo
  activo boolean not null default true,
  orden int not null default 0
);

create table public.documentos (
  id bigint generated always as identity primary key,
  personal_id uuid not null references public.personal(id) on delete cascade,
  tipo_id int not null references public.tipos_documento(id),
  emitido date,
  vence date,
  archivo_path text,
  estado text not null default 'pendiente_validacion'
    check (estado in ('pendiente_validacion','vigente','rechazado','reemplazado')),
  origen text not null default 'web' check (origen in ('web','whatsapp','importacion')),
  observacion text,
  cargado_por uuid references public.profiles(id),
  validado_por uuid references public.profiles(id),
  validado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index on public.documentos (personal_id, tipo_id, estado);
-- Solo un documento vigente por persona y tipo
create unique index documentos_un_vigente on public.documentos (personal_id, tipo_id) where estado = 'vigente';

create table public.avisos_enviados (
  id bigint generated always as identity primary key,
  personal_id uuid not null references public.personal(id) on delete cascade,
  tipo_id int not null references public.tipos_documento(id),
  vence date,
  umbral int not null,                   -- días antes (0 = venció)
  enviado_en timestamptz not null default now(),
  unique (personal_id, tipo_id, vence, umbral)
);

-- Estado de cada documento exigible, por persona
create or replace view public.v_doc_estado with (security_invoker = true) as
select p.id as personal_id, p.nombre, p.cargo, p.cuadrilla_id, c.nombre as cuadrilla,
       t.id as tipo_id, t.nombre as tipo, t.bloquea, t.avisos_dias, t.rol_validador, t.orden,
       d.id as documento_id, d.vence, d.emitido, d.archivo_path,
       (d.vence - current_date) as dias,
       case
         when d.id is null then 'sin_dato'
         when d.vence is null then 'vigente'
         when d.vence < current_date then 'vencido'
         when d.vence - current_date <= 30 then 'por_vencer'
         else 'vigente'
       end as condicion,
       exists (select 1 from public.documentos x
               where x.personal_id = p.id and x.tipo_id = t.id and x.estado = 'pendiente_validacion') as renovacion_pendiente
from public.personal p
left join public.cuadrillas c on c.id = p.cuadrilla_id
join public.tipos_documento t on t.activo and (t.aplica_a_cargos is null or p.cargo = any(t.aplica_a_cargos))
left join public.documentos d on d.personal_id = p.id and d.tipo_id = t.id and d.estado = 'vigente'
where p.activo;

create or replace view public.v_personal_habilitacion with (security_invoker = true) as
select p.id as personal_id, p.nombre, p.cargo, p.cuadrilla_id, c.nombre as cuadrilla, p.telefono_whatsapp,
       coalesce(bool_or(e.bloquea and e.condicion in ('vencido','sin_dato')), false) as bloqueado,
       count(*) filter (where e.condicion = 'por_vencer') as por_vencer,
       count(*) filter (where e.condicion in ('vencido','sin_dato')) as vencidos,
       count(*) filter (where e.renovacion_pendiente) as renovaciones_pendientes
from public.personal p
left join public.cuadrillas c on c.id = p.cuadrilla_id
left join public.v_doc_estado e on e.personal_id = p.id
where p.activo
group by p.id, p.nombre, p.cargo, p.cuadrilla_id, c.nombre, p.telefono_whatsapp;

-- ---------------------------------------------------------------------
-- Bot de WhatsApp: estado de la conversación y registro de mensajes
-- (solo lo usa el servidor con la clave de servicio)
-- ---------------------------------------------------------------------
create table public.bot_sesiones (
  telefono text primary key,
  estado text not null default 'inicio',
  datos jsonb not null default '{}',
  actualizado_en timestamptz not null default now()
);

create table public.whatsapp_mensajes (
  id bigint generated always as identity primary key,
  direccion text not null check (direccion in ('entrante','saliente')),
  telefono text not null,
  wa_id text,
  contenido jsonb not null,
  ok boolean not null default true,
  creado_en timestamptz not null default now()
);
create unique index whatsapp_mensajes_wa_id on public.whatsapp_mensajes (wa_id) where direccion = 'entrante';

-- =====================================================================
-- Funciones de negocio (validan el rol y dejan auditoría)
-- =====================================================================

-- Autorizar: decide por ítem si sale de stock o va a compra y reserva stock.
-- p_items: [{"id": 12, "cantidad": 1}, ...]  (cantidad 0 = no se autoriza ese ítem)
create or replace function public.autorizar_solicitud(p_solicitud bigint, p_items jsonb, p_comentario text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  s public.solicitudes;
  it record;
  v_cant int;
  v_stock int;
  v_todo_stock boolean := true;
  v_alguno boolean := false;
  v_estado text;
begin
  if not public.tiene_rol('aprobador') then raise exception 'Solo un aprobador puede autorizar'; end if;
  select * into s from public.solicitudes where id = p_solicitud for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if s.estado <> 'pendiente' then raise exception 'La solicitud ya fue resuelta (%).', s.estado; end if;

  for it in select * from public.solicitud_items where solicitud_id = p_solicitud for update loop
    v_cant := coalesce((select (e->>'cantidad')::int from jsonb_array_elements(p_items) e where (e->>'id')::bigint = it.id), it.cantidad_pedida);
    if v_cant < 0 then raise exception 'Cantidad inválida'; end if;
    if v_cant = 0 then
      update public.solicitud_items set cantidad_autorizada = 0, origen = null where id = it.id;
      continue;
    end if;
    v_alguno := true;
    v_stock := null;
    if it.item_id is not null then
      select stock into v_stock from public.catalogo_items where id = it.item_id for update;
    end if;
    if v_stock is not null and v_stock >= v_cant then
      update public.catalogo_items set stock = stock - v_cant where id = it.item_id;   -- reserva
      update public.solicitud_items set cantidad_autorizada = v_cant, origen = 'stock', listo = true where id = it.id;
    else
      v_todo_stock := false;
      update public.solicitud_items set cantidad_autorizada = v_cant, origen = 'compra', listo = false where id = it.id;
    end if;
  end loop;

  if not v_alguno then raise exception 'Autorizá al menos un ítem o rechazá la solicitud'; end if;
  v_estado := case when v_todo_stock then 'lista_para_retirar' else 'en_compra' end;
  update public.solicitudes
     set estado = v_estado, resuelta_por = auth.uid(), resuelta_en = now(), comentario_resolucion = p_comentario
   where id = p_solicitud;
  perform public.auditar('autorizó', 'solicitud', s.numero, jsonb_build_object('estado', v_estado, 'comentario', p_comentario));
  return v_estado;
end $$;

create or replace function public.rechazar_solicitud(p_solicitud bigint, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.solicitudes;
begin
  if not public.tiene_rol('aprobador') then raise exception 'Solo un aprobador puede rechazar'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indicá el motivo del rechazo'; end if;
  select * into s from public.solicitudes where id = p_solicitud for update;
  if s.estado <> 'pendiente' then raise exception 'La solicitud ya fue resuelta (%).', s.estado; end if;
  update public.solicitudes set estado = 'rechazada', resuelta_por = auth.uid(), resuelta_en = now(), comentario_resolucion = p_motivo
   where id = p_solicitud;
  perform public.auditar('rechazó', 'solicitud', s.numero, jsonb_build_object('motivo', p_motivo));
end $$;

-- Llegó una compra: el ítem queda listo para retirar.
create or replace function public.registrar_llegada_compra(p_item bigint)
returns text language plpgsql security definer set search_path = public as $$
declare v_sol bigint; v_num text; v_pend int;
begin
  if not public.tiene_rol('deposito') then raise exception 'Solo depósito puede registrar llegadas'; end if;
  update public.solicitud_items set listo = true where id = p_item and origen = 'compra' and not entregado
    returning solicitud_id into v_sol;
  if v_sol is null then raise exception 'Ítem inexistente o no estaba en compra'; end if;
  select numero into v_num from public.solicitudes where id = v_sol;
  select count(*) into v_pend from public.solicitud_items
   where solicitud_id = v_sol and coalesce(cantidad_autorizada, 0) > 0 and not listo;
  if v_pend = 0 then
    update public.solicitudes set estado = 'lista_para_retirar' where id = v_sol and estado = 'en_compra';
  end if;
  perform public.auditar('registró llegada de compra', 'solicitud', v_num, jsonb_build_object('item', p_item));
  return (select estado from public.solicitudes where id = v_sol);
end $$;

-- Entrega en depósito: solo lo autorizado y listo. Nunca algo pendiente.
create or replace function public.registrar_entrega(p_solicitud bigint, p_retiro text, p_observacion text default null)
returns text language plpgsql security definer set search_path = public as $$
declare s public.solicitudes; v_n int; v_pend int;
begin
  if not public.tiene_rol('deposito') then raise exception 'Solo depósito puede entregar'; end if;
  select * into s from public.solicitudes where id = p_solicitud for update;
  if s.estado not in ('lista_para_retirar','en_compra') then
    raise exception 'No se puede entregar: la solicitud está %', s.estado;
  end if;
  update public.solicitud_items set entregado = true
   where solicitud_id = p_solicitud and listo and not entregado and coalesce(cantidad_autorizada, 0) > 0;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'No hay ítems listos para entregar'; end if;
  insert into public.entregas (solicitud_id, entregado_por, retiro_nombre, observacion)
  values (p_solicitud, auth.uid(), p_retiro, p_observacion);
  select count(*) into v_pend from public.solicitud_items
   where solicitud_id = p_solicitud and coalesce(cantidad_autorizada, 0) > 0 and not entregado;
  if v_pend = 0 then
    update public.solicitudes set estado = 'entregada', entregada_en = now() where id = p_solicitud;
  end if;
  perform public.auditar('entregó', 'solicitud', s.numero, jsonb_build_object('retiró', p_retiro, 'items', v_n));
  return (select estado from public.solicitudes where id = p_solicitud);
end $$;

-- Validar un documento (renovación recibida por WhatsApp o cargada en la web)
create or replace function public.validar_documento(p_doc bigint, p_emitido date, p_vence date, p_observacion text default null)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documentos; t public.tipos_documento;
begin
  select * into d from public.documentos where id = p_doc for update;
  if not found then raise exception 'Documento inexistente'; end if;
  select * into t from public.tipos_documento where id = d.tipo_id;
  if not public.tiene_rol(t.rol_validador) then raise exception 'Este documento lo valida el rol %', t.rol_validador; end if;
  if d.estado not in ('pendiente_validacion') then raise exception 'El documento no está pendiente'; end if;
  update public.documentos set estado = 'reemplazado'
   where personal_id = d.personal_id and tipo_id = d.tipo_id and estado = 'vigente';
  update public.documentos
     set estado = 'vigente', emitido = p_emitido, vence = p_vence, observacion = p_observacion,
         validado_por = auth.uid(), validado_en = now()
   where id = p_doc;
  perform public.auditar('validó documento', 'documento', p_doc::text,
          jsonb_build_object('tipo', t.nombre, 'personal', d.personal_id, 'vence', p_vence));
end $$;

create or replace function public.rechazar_documento(p_doc bigint, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documentos; t public.tipos_documento;
begin
  select * into d from public.documentos where id = p_doc for update;
  select * into t from public.tipos_documento where id = d.tipo_id;
  if not public.tiene_rol(t.rol_validador) then raise exception 'Este documento lo valida el rol %', t.rol_validador; end if;
  update public.documentos set estado = 'rechazado', observacion = p_motivo, validado_por = auth.uid(), validado_en = now()
   where id = p_doc and estado = 'pendiente_validacion';
  perform public.auditar('rechazó documento', 'documento', p_doc::text, jsonb_build_object('tipo', t.nombre, 'motivo', p_motivo));
end $$;

-- Cargar un documento ya revisado desde la web (queda vigente directamente)
create or replace function public.cargar_documento(p_personal uuid, p_tipo int, p_emitido date, p_vence date, p_archivo text, p_observacion text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare t public.tipos_documento; v_id bigint;
begin
  select * into t from public.tipos_documento where id = p_tipo;
  if not public.tiene_rol(t.rol_validador) then raise exception 'Este documento lo carga el rol %', t.rol_validador; end if;
  update public.documentos set estado = 'reemplazado' where personal_id = p_personal and tipo_id = p_tipo and estado = 'vigente';
  insert into public.documentos (personal_id, tipo_id, emitido, vence, archivo_path, estado, origen, observacion, cargado_por, validado_por, validado_en)
  values (p_personal, p_tipo, p_emitido, p_vence, p_archivo, 'vigente', 'web', p_observacion, auth.uid(), auth.uid(), now())
  returning id into v_id;
  perform public.auditar('cargó documento', 'documento', v_id::text, jsonb_build_object('tipo', t.nombre, 'personal', p_personal, 'vence', p_vence));
  return v_id;
end $$;

-- Cambiar roles de un usuario (solo admin; nadie se saca el admin a sí mismo)
create or replace function public.asignar_roles(p_usuario uuid, p_roles text[], p_activo boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.tiene_rol('admin') then raise exception 'Solo el administrador gestiona usuarios'; end if;
  if p_usuario = auth.uid() and not ('admin' = any(p_roles)) then raise exception 'No podés quitarte el rol de administrador'; end if;
  update public.profiles set roles = p_roles, activo = p_activo where id = p_usuario;
  perform public.auditar('cambió roles', 'usuario', p_usuario::text, jsonb_build_object('roles', p_roles, 'activo', p_activo));
end $$;

-- =====================================================================
-- Seguridad por filas (RLS)
-- Leer: cualquier usuario activo con rol. Escribir: según rol o vía funciones.
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.auditoria enable row level security;
alter table public.cuadrillas enable row level security;
alter table public.personal enable row level security;
alter table public.catalogo_items enable row level security;
alter table public.solicitudes enable row level security;
alter table public.solicitud_items enable row level security;
alter table public.solicitud_fotos enable row level security;
alter table public.entregas enable row level security;
alter table public.tipos_documento enable row level security;
alter table public.documentos enable row level security;
alter table public.avisos_enviados enable row level security;
alter table public.bot_sesiones enable row level security;      -- sin políticas: solo servidor
alter table public.whatsapp_mensajes enable row level security; -- sin políticas: solo servidor

create policy "ver mi perfil o todos si admin" on public.profiles for select
  using (id = auth.uid() or public.tiene_rol('admin'));
create policy "auditoria visible a usuarios" on public.auditoria for select using (public.es_usuario());

create policy "leer" on public.cuadrillas for select using (public.es_usuario());
create policy "admin escribe" on public.cuadrillas for all using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));

create policy "leer" on public.personal for select using (public.es_usuario());
create policy "admin/administración escriben" on public.personal for all
  using (public.tiene_rol('administracion')) with check (public.tiene_rol('administracion'));

create policy "leer" on public.catalogo_items for select using (public.es_usuario());
create policy "depósito escribe" on public.catalogo_items for all
  using (public.tiene_rol('deposito')) with check (public.tiene_rol('deposito'));

create policy "leer" on public.solicitudes for select using (public.es_usuario());
create policy "leer" on public.solicitud_items for select using (public.es_usuario());
create policy "leer" on public.solicitud_fotos for select using (public.es_usuario());
create policy "leer" on public.entregas for select using (public.es_usuario());

create policy "leer" on public.tipos_documento for select using (public.es_usuario());
create policy "admin escribe" on public.tipos_documento for all using (public.tiene_rol('admin')) with check (public.tiene_rol('admin'));

create policy "leer" on public.documentos for select using (public.es_usuario());
create policy "leer" on public.avisos_enviados for select using (public.es_usuario());

-- Las funciones de negocio solo las ejecutan usuarios logueados
revoke execute on function public.autorizar_solicitud, public.rechazar_solicitud, public.registrar_llegada_compra,
  public.registrar_entrega, public.validar_documento, public.rechazar_documento, public.cargar_documento,
  public.asignar_roles, public.auditar from public, anon;
grant execute on function public.autorizar_solicitud, public.rechazar_solicitud, public.registrar_llegada_compra,
  public.registrar_entrega, public.validar_documento, public.rechazar_documento, public.cargar_documento,
  public.asignar_roles, public.auditar to authenticated, service_role;

-- =====================================================================
-- Archivos (fotos de pedidos y documentos): buckets privados
-- =====================================================================
insert into storage.buckets (id, name, public) values ('solicitudes', 'solicitudes', false) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false) on conflict do nothing;

create policy "usuarios leen archivos" on storage.objects for select to authenticated
  using (bucket_id in ('solicitudes','documentos') and public.es_usuario());
create policy "validadores suben documentos" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.tiene_rol('ehs','administracion','deposito'));
