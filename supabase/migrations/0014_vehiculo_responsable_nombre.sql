-- Quién maneja el vehículo se escribe libre. Si coincide con alguien de Personal queda vinculado (responsable_id);
-- si no, se guarda solo el nombre escrito.
alter table public.vehiculos add column if not exists responsable_nombre text;
