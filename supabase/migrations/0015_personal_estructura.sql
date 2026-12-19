-- Personal de estructura (Depósito, Oficina): no va en cuadrillas y no se le exige la documentación de campo.
-- Un tipo de documento "para todos" (aplica_a_cargos vacío) ahora es para todos los de campo;
-- a Depósito u Oficina solo se le pide si el tipo lo nombra a propósito.

alter table public.personal drop constraint if exists personal_cargo_check;
alter table public.personal add constraint personal_cargo_check
  check (cargo in ('T. Leader','Torrista','Installer','Chofer','Otro','Depósito','Oficina'));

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
join public.tipos_documento t on t.activo and (
       (t.aplica_a_cargos is null and p.cargo not in ('Depósito','Oficina'))
       or p.cargo = any(t.aplica_a_cargos))
left join public.documentos d on d.personal_id = p.id and d.tipo_id = t.id and d.estado = 'vigente'
where p.activo
  and not exists (select 1 from public.documentos_no_aplica n where n.personal_id = p.id and n.tipo_id = t.id);

-- Los de estructura no quedan en ninguna cuadrilla.
create or replace function public.estructura_sin_cuadrilla() returns trigger language plpgsql as $$
begin
  if new.cargo in ('Depósito','Oficina') then new.cuadrilla_id := null; end if;
  return new;
end $$;
drop trigger if exists personal_estructura_sin_cuadrilla on public.personal;
create trigger personal_estructura_sin_cuadrilla before insert or update on public.personal
  for each row execute function public.estructura_sin_cuadrilla();

-- Los de Depósito manejan: se les pide la licencia de conducir.
update public.tipos_documento
   set aplica_a_cargos = array_append(aplica_a_cargos, 'Depósito')
 where aplica_a_cargos is not null and not ('Depósito' = any(aplica_a_cargos))
   and (lower(nombre) like '%licencia%' or lower(nombre) like '%conducir%');
