-- Quién maneja (y es responsable de) cada vehículo. Por lo general el team leader de la cuadrilla.
alter table public.vehiculos add column if not exists responsable_id uuid references public.personal(id) on delete set null;

-- Para los vehículos ya cargados, se propone como responsable al team leader de su cuadrilla (se puede cambiar).
update public.vehiculos v
set responsable_id = (
  select p.id from public.personal p
  where p.cuadrilla_id = v.cuadrilla_id and p.activo and p.cargo = 'T. Leader'
  order by p.nombre limit 1)
where v.responsable_id is null and v.cuadrilla_id is not null;
