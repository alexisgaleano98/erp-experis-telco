-- Avisos al celular (notificaciones push) para la app de técnicos.
-- Cada celular que acepta los avisos guarda acá su "dirección" de notificaciones.
-- Solo el servidor (clave de servicio) lee y escribe estas tablas: no hay políticas para usuarios.

create table if not exists public.push_suscripciones (
  id bigint generated always as identity primary key,
  acceso_id bigint not null references public.app_accesos(id) on delete cascade,
  personal_id uuid not null references public.personal(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  dispositivo text,
  creado_en timestamptz not null default now(),
  ultimo_envio timestamptz,
  ultimo_error text
);
create index if not exists push_suscripciones_personal_idx on public.push_suscripciones (personal_id);
alter table public.push_suscripciones enable row level security;

-- Claves del servidor para firmar los avisos (se generan solas la primera vez).
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  vapid_publica text not null,
  vapid_privada text not null,
  creado_en timestamptz not null default now()
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;
revoke all on public.push_suscripciones from anon, authenticated;
