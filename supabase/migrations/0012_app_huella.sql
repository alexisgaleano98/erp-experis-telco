-- App de técnicos: ingreso con huella (o cara / PIN del celular).
-- El celular guarda la llave privada; acá solo queda la llave pública para comprobar la firma.
-- Nunca se guarda ni se recibe la huella: el celular solo confirma "es el dueño".
-- Una llave por acceso: si el técnico cambia de celular o le dan un código nuevo, la huella se vuelve a activar.

alter table public.app_accesos
  add column if not exists bio_credencial_id text,
  add column if not exists bio_clave_publica text,     -- base64url
  add column if not exists bio_contador bigint not null default 0,
  add column if not exists bio_activada_en timestamptz,
  add column if not exists bio_reto text,              -- desafío pendiente (dura 5 minutos)
  add column if not exists bio_reto_vence timestamptz,
  add column if not exists desbloqueo_hash text,       -- desbloqueo vigente de la app (solo la huella del token)
  add column if not exists desbloqueo_vence timestamptz;
