-- App de técnicos: accesos por celular.
-- Desde el ERP se genera un código de un solo uso por persona (link o QR). Al usarlo, ese celular queda vinculado
-- con una sesión propia. Solo se guardan huellas (hash) de códigos y sesiones, nunca el valor real.
-- La app lee y escribe a través del servidor (clave de servicio); el ERP solo consulta el estado.

create table if not exists public.app_accesos (
  id bigint generated always as identity primary key,
  personal_id uuid not null references public.personal(id) on delete cascade,
  codigo_hash text unique,              -- código de vinculación pendiente (se borra al usarlo)
  codigo_vence timestamptz,
  token_hash text unique,               -- sesión del celular ya vinculado
  vinculado_en timestamptz,
  ultimo_uso timestamptz,
  revocado_en timestamptz,
  dispositivo text,
  creado_por uuid references public.profiles(id),
  creado_en timestamptz not null default now()
);
create index if not exists app_accesos_personal_idx on public.app_accesos (personal_id);

alter table public.app_accesos enable row level security;
drop policy if exists "administracion lee" on public.app_accesos;
create policy "administracion lee" on public.app_accesos for select using (public.tiene_rol('administracion'));
grant select on public.app_accesos to authenticated;
