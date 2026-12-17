-- Vehículos (alquilados) asignados a las cuadrillas, y su historial de taller y siniestros.
-- Solo agrega tablas nuevas: no toca datos existentes.

create table if not exists public.vehiculos (
  id int generated always as identity primary key,
  patente text not null unique check (patente = upper(patente) and length(patente) between 5 and 10),
  descripcion text,                                   -- marca y modelo, ej. "Toyota Hilux 2.4"
  rentadora text,                                     -- empresa a la que se alquila
  cuadrilla_id int unique references public.cuadrillas(id) on delete set null,  -- una camioneta fija por cuadrilla
  asignado_desde date,
  estado text not null default 'operativo' check (estado in ('operativo', 'en_taller', 'fuera_de_servicio')),
  activo boolean not null default true,               -- false = devuelto a la rentadora
  notas text,
  creado_en timestamptz not null default now()
);

create table if not exists public.vehiculo_novedades (
  id bigint generated always as identity primary key,
  vehiculo_id int not null references public.vehiculos(id) on delete cascade,
  tipo text not null check (tipo in ('taller', 'siniestro', 'multa', 'otro')),
  fecha date not null default current_date,
  cuadrilla_id int references public.cuadrillas(id) on delete set null,   -- la cuadrilla que lo tenía ese día
  conductor_id uuid references public.personal(id) on delete set null,    -- quién manejaba
  descripcion text not null,
  cerrada boolean not null default false,
  cerrada_en date,
  creado_por uuid references public.profiles(id) default auth.uid(),
  creado_en timestamptz not null default now()
);
create index if not exists vehiculo_novedades_vehiculo_idx on public.vehiculo_novedades (vehiculo_id, fecha desc);

alter table public.vehiculos enable row level security;
alter table public.vehiculo_novedades enable row level security;

drop policy if exists "leer" on public.vehiculos;
create policy "leer" on public.vehiculos for select using (public.es_usuario());
drop policy if exists "administracion o deposito escribe" on public.vehiculos;
create policy "administracion o deposito escribe" on public.vehiculos for all
  using (public.tiene_rol('administracion', 'deposito')) with check (public.tiene_rol('administracion', 'deposito'));

drop policy if exists "leer" on public.vehiculo_novedades;
create policy "leer" on public.vehiculo_novedades for select using (public.es_usuario());
drop policy if exists "administracion o deposito escribe" on public.vehiculo_novedades;
create policy "administracion o deposito escribe" on public.vehiculo_novedades for all
  using (public.tiene_rol('administracion', 'deposito')) with check (public.tiene_rol('administracion', 'deposito'));

grant select, insert, update, delete on public.vehiculos to authenticated;
grant select, insert, update, delete on public.vehiculo_novedades to authenticated;
