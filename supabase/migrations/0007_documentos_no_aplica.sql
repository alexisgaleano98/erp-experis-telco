-- "N/A": documentos que no corresponden a una persona puntual
-- (ej.: alguien que no maneja no necesita licencia de conducir).
-- Un documento marcado N/A deja de exigirse: no bloquea, no genera avisos y figura como "No aplica".
create table if not exists public.documentos_no_aplica (
  personal_id uuid not null references public.personal(id) on delete cascade,
  tipo_id int not null references public.tipos_documento(id) on delete cascade,
  motivo text,
  marcado_por uuid references public.profiles(id) default auth.uid(),
  creado_en timestamptz not null default now(),
  primary key (personal_id, tipo_id)
);

alter table public.documentos_no_aplica enable row level security;

drop policy if exists "leer" on public.documentos_no_aplica;
create policy "leer" on public.documentos_no_aplica for select using (public.es_usuario());

-- Lo marca o lo quita quien valida ese tipo de documento, el rol Administración o el Administrador.
drop policy if exists "validador marca" on public.documentos_no_aplica;
create policy "validador marca" on public.documentos_no_aplica for insert to authenticated
  with check (public.tiene_rol('administracion', (select t.rol_validador from public.tipos_documento t where t.id = tipo_id)));
drop policy if exists "validador quita" on public.documentos_no_aplica;
create policy "validador quita" on public.documentos_no_aplica for delete to authenticated
  using (public.tiene_rol('administracion', (select t.rol_validador from public.tipos_documento t where t.id = tipo_id)));

grant select, insert, delete on public.documentos_no_aplica to authenticated;

-- La vista de estado deja afuera los documentos marcados N/A (mismas columnas que antes).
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
where p.activo
  and not exists (select 1 from public.documentos_no_aplica n where n.personal_id = p.id and n.tipo_id = t.id);
