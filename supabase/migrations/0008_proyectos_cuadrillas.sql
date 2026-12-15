-- Proyectos (SWAP, TSS y los que vengan) y a qué proyecto pertenece cada cuadrilla.
create table if not exists public.proyectos (
  id int generated always as identity primary key,
  nombre text not null unique,
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now()
);
insert into public.proyectos (nombre, orden) values ('SWAP', 1), ('TSS', 2) on conflict (nombre) do nothing;

alter table public.proyectos enable row level security;
drop policy if exists "leer" on public.proyectos;
create policy "leer" on public.proyectos for select using (public.es_usuario());
drop policy if exists "admin o administracion escribe" on public.proyectos;
create policy "admin o administracion escribe" on public.proyectos for all
  using (public.tiene_rol('administracion')) with check (public.tiene_rol('administracion'));
grant select, insert, update, delete on public.proyectos to authenticated;

alter table public.cuadrillas add column if not exists proyecto_id int references public.proyectos(id) on delete set null;
create index if not exists cuadrillas_proyecto_idx on public.cuadrillas (proyecto_id);
