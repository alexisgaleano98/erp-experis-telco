-- Remito firmado de cada entrega de EPP/herramientas (foto o PDF, guardado en el bucket privado "solicitudes").
alter table public.entregas add column if not exists remito_path text;
