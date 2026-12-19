-- Prueba de punta a punta de las reglas de negocio y permisos.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','alexis@x.com'),
 ('00000000-0000-0000-0000-00000000000b','marcelo@x.com'),
 ('00000000-0000-0000-0000-00000000000c','deposito@x.com'),
 ('00000000-0000-0000-0000-00000000000d','ehs@x.com'),
 ('00000000-0000-0000-0000-00000000000e','sinrol@x.com');
update profiles set roles='{admin,aprobador}' where email='alexis@x.com';
update profiles set roles='{aprobador}' where email='marcelo@x.com';
update profiles set roles='{deposito}' where email='deposito@x.com';
update profiles set roles='{ehs}' where email='ehs@x.com';
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;

insert into personal (nombre,cargo,cuadrilla_id,telefono_whatsapp) values ('Ramiro Godoy','T. Leader',3,'5491100000001'),('Diego Salas','Torrista',2,'5491100000002');
update catalogo_items set stock_talles='{"L":3}' where nombre='Arnés de cuerpo completo';  -- stock por talle: 3 del L
insert into solicitudes (solicitante_id,cuadrilla_id,motivo) select id,3,'Rotura' from personal where nombre='Ramiro Godoy';
insert into solicitud_items (solicitud_id,item_id,descripcion,talle,cantidad_pedida) values
 (1,(select id from catalogo_items where nombre='Arnés de cuerpo completo'),'Arnés de cuerpo completo','L',1),
 (1,(select id from catalogo_items where nombre='Cabo de vida doble'),'Cabo de vida doble',null,1);
insert into solicitudes (solicitante_id,cuadrilla_id,motivo) select id,3,'Desgaste' from personal where nombre='Ramiro Godoy';
insert into solicitud_items (solicitud_id,item_id,descripcion,cantidad_pedida) values (2,null,'Taladro percutor',1);

create or replace function pg_temp.como(email text) returns void language plpgsql security definer as $$
begin perform set_config('request.jwt.claim.sub', (select id::text from profiles p where p.email=como.email), false); end $$;

-- 1) Depósito NO puede autorizar
set role authenticated; select pg_temp.como('deposito@x.com');
do $$ begin perform autorizar_solicitud(1,'[]'); raise exception 'FALLO: depósito autorizó'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 1: depósito no autoriza (%)', sqlerrm; end $$;
-- 2) Depósito NO puede entregar algo pendiente
do $$ begin perform generar_remito_entrega(1,'Ramiro'); raise exception 'FALLO: entregó pendiente'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 2: no se entrega lo pendiente (%)', sqlerrm; end $$;
-- 3) Marcelo autoriza: arnés sale de stock, cabo a compra
select pg_temp.como('marcelo@x.com');
do $$ declare e text; begin e := autorizar_solicitud(1,'[]','retirá mañana'); if e<>'en_compra' then raise exception 'FALLO estado %',e; end if; raise notice 'OK 3: estado %', e; end $$;
do $$ begin if (select stock from catalogo_items where nombre='Arnés de cuerpo completo')<>2 then raise exception 'FALLO stock'; end if; raise notice 'OK 4: stock reservado (3→2)'; end $$;
-- 5) No se puede autorizar dos veces
do $$ begin perform autorizar_solicitud(1,'[]'); raise exception 'FALLO doble'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 5: %', sqlerrm; end $$;
-- 6) Depósito entrega lo listo (arnés), queda en compra el cabo
select pg_temp.como('deposito@x.com');
-- 6a) Sin remito ya no se puede entregar directo
do $$ begin perform registrar_entrega(1,'Ramiro Godoy'); raise exception 'FALLO: entregó sin remito'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 6a: sin remito no se entrega (%)', sqlerrm; end $$;
-- 6b) Generar el remito no entrega nada todavía
do $$ declare r bigint; begin r := generar_remito_entrega(1,'Ramiro Godoy');
  if (select count(*) from solicitud_items where solicitud_id=1 and entregado)<>0 then raise exception 'FALLO: entregó al generar'; end if;
  if (select numero from remitos_entrega where id=r)<>'REM-0001' then raise exception 'FALLO numero'; end if;
  if jsonb_array_length((select items from remitos_entrega where id=r))<>1 then raise exception 'FALLO items'; end if;
  raise notice 'OK 6b: remito REM-0001 generado, nada entregado'; end $$;
-- 6c) Generar otro anula el anterior sin firmar
do $$ declare r bigint; begin r := generar_remito_entrega(1,'Ramiro Godoy','con casco');
  if (select count(*) from remitos_entrega where solicitud_id=1 and anulado_en is null)<>1 then raise exception 'FALLO anular'; end if;
  raise notice 'OK 6c: el anterior quedó anulado'; end $$;
-- 6d) No se cierra sin archivo; con el remito anulado tampoco
do $$ begin perform cerrar_remito_entrega((select max(id) from remitos_entrega),''); raise exception 'FALLO sin archivo'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 6d: %', sqlerrm; end $$;
do $$ begin perform cerrar_remito_entrega((select min(id) from remitos_entrega),'remitos/1/x.jpg'); raise exception 'FALLO anulado'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 6e: %', sqlerrm; end $$;
-- 6) Con el remito firmado: entrega lo listo (arnés), queda en compra el cabo
do $$ declare e text; begin e := cerrar_remito_entrega((select max(id) from remitos_entrega),'remitos/1/REM-0002.jpg'); if e<>'en_compra' then raise exception 'FALLO %',e; end if;
  if (select entrega_id from remitos_entrega where numero='REM-0002') is null then raise exception 'FALLO entrega_id'; end if;
  raise notice 'OK 6: entrega parcial con remito, sigue %', e; end $$;
do $$ begin perform cerrar_remito_entrega((select max(id) from remitos_entrega),'remitos/1/otra.jpg'); raise exception 'FALLO doble'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 6f: %', sqlerrm; end $$;
do $$ declare e text; begin e := registrar_llegada_compra((select id from solicitud_items where descripcion='Cabo de vida doble')); if e<>'lista_para_retirar' then raise exception 'FALLO %',e; end if; raise notice 'OK 7: llegó la compra → %', e; end $$;
do $$ declare e text; r bigint; begin r := generar_remito_entrega(1,'Ramiro Godoy'); e := cerrar_remito_entrega(r,'remitos/1/REM-0003.jpg'); if e<>'entregada' then raise exception 'FALLO %',e; end if; raise notice 'OK 8: %', e; end $$;
-- 8b) Un aprobador sin rol de depósito no genera remitos
select pg_temp.como('marcelo@x.com');
do $$ begin perform generar_remito_entrega(1,'X'); raise exception 'FALLO'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 8b: %', sqlerrm; end $$;
-- 9) Alexis rechaza la 2
select pg_temp.como('alexis@x.com');
select rechazar_solicitud(2,'Va a service');
do $$ begin if (select estado from solicitudes where id=2)<>'rechazada' then raise exception 'FALLO'; end if; raise notice 'OK 9: rechazada'; end $$;
-- 10) Usuario sin rol no ve nada
select pg_temp.como('sinrol@x.com');
do $$ begin if (select count(*) from solicitudes)<>0 then raise exception 'FALLO: sin rol ve solicitudes'; end if; raise notice 'OK 10: sin rol no ve datos'; end $$;
-- 11) Documentos: renovación por WhatsApp (pendiente) → depósito no valida apto, EHS sí
reset role;
insert into documentos (personal_id,tipo_id,vence,estado,origen) select id,(select id from tipos_documento where nombre='Apto médico'),'2026-01-10','vigente','importacion' from personal where nombre='Diego Salas';
insert into documentos (personal_id,tipo_id,estado,origen) select id,(select id from tipos_documento where nombre='Apto médico'),'pendiente_validacion','whatsapp' from personal where nombre='Diego Salas';
set role authenticated; select pg_temp.como('alexis@x.com');
do $$ begin if not (select bloqueado from v_personal_habilitacion where nombre='Diego Salas') then raise exception 'FALLO: debería estar bloqueado'; end if; raise notice 'OK 11: Diego bloqueado'; end $$;
select pg_temp.como('deposito@x.com');
do $$ begin perform validar_documento((select max(id) from documentos),'2026-11-26','2027-11-26'); raise exception 'FALLO depósito validó'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 12: %', sqlerrm; end $$;
select pg_temp.como('ehs@x.com');
select validar_documento((select max(id) from documentos),'2026-11-26','2027-11-26','ok');
do $$ begin if (select count(*) from documentos where estado='vigente' and tipo_id=(select id from tipos_documento where nombre='Apto médico'))<>1 then raise exception 'FALLO vigentes'; end if; raise notice 'OK 13: un solo apto vigente, anterior reemplazado'; end $$;
select tipo, condicion from v_doc_estado where nombre='Diego Salas' order by orden;
-- 14) Roles: Marcelo no puede darse admin
select pg_temp.como('marcelo@x.com');
do $$ begin perform asignar_roles(auth.uid(),'{admin}'); raise exception 'FALLO'; exception when others then
  if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK 14: %', sqlerrm; end $$;
reset role;
select actor, accion, entidad_id from auditoria order by id;
-- 20) Ropa: el stock es por talle. Botín 39 hay, Remera M no hay.
reset role;
update catalogo_items set stock_talles='{"39":2,"41":1,"99":5}' where nombre='Botín punta plástica';
do $$ begin if (select stock from catalogo_items where nombre='Botín punta plástica')<>3 then raise exception 'FALLO total por talle'; end if; raise notice 'OK 20: total = suma de talles (3), talle inexistente ignorado'; end $$;
insert into solicitudes (solicitante_id,cuadrilla_id,motivo) select id,3,'Rotura' from personal where nombre='Ramiro Godoy';
insert into solicitud_items (solicitud_id,item_id,descripcion,talle,cantidad_pedida) values
 ((select max(id) from solicitudes),(select id from catalogo_items where nombre='Botín punta plástica'),'Botín punta plástica','39',1),
 ((select max(id) from solicitudes),(select id from catalogo_items where nombre='Remera'),'Remera','M',1);
set role authenticated; select pg_temp.como('alexis@x.com');
do $$ declare e text; begin e := autorizar_solicitud((select max(id) from solicitudes),'[]');
  if (select origen from solicitud_items where descripcion='Botín punta plástica' and solicitud_id=(select max(id) from solicitudes))<>'stock' then raise exception 'FALLO botín 39'; end if;
  if (select origen from solicitud_items where descripcion='Remera' and solicitud_id=(select max(id) from solicitudes))<>'compra' then raise exception 'FALLO remera M'; end if;
  if (select (stock_talles->>'39')::int from catalogo_items where nombre='Botín punta plástica')<>1 then raise exception 'FALLO reserva talle'; end if;
  if (select stock from catalogo_items where nombre='Botín punta plástica')<>2 then raise exception 'FALLO total'; end if;
  raise notice 'OK 21: botín 39 sale de stock (2→1), remera M a compra (%)', e; end $$;
