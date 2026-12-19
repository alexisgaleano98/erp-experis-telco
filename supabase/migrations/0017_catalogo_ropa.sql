-- La ropa de trabajo se separa en tres ítems con talle.
insert into public.catalogo_items (nombre, tipo, talles) values
  ('Botín punta plástica', 'EPP', '{38,39,40,41,42,43,44,45}'),
  ('Remera', 'EPP', '{S,M,L,XL,XXL}'),
  ('Pantalón', 'EPP', '{S,M,L,XL,XXL}')
on conflict (nombre, tipo) do update set talles = excluded.talles, activo = true;
update public.catalogo_items set activo = false where nombre = 'Ropa de trabajo (conjunto)';
