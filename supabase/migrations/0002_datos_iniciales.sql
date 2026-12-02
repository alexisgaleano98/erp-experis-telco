-- Datos iniciales: se pueden cambiar después desde la app.

insert into public.tipos_documento (nombre, aplica_a_cargos, vigencia_meses, avisos_dias, rol_validador, bloquea, orden) values
  ('DNI',                     null,            null, '{60,30}',    'administracion', true, 1),
  ('Apto médico',             null,            12,   '{30,15,7}',  'ehs',            true, 2),
  ('Constancia de EPP',       null,            12,   '{30,7}',     'deposito',       true, 3),
  ('Capacitación en altura',  null,            12,   '{30,15,7}',  'ehs',            true, 4),
  ('Planilla de torrista',    '{Torrista}',    12,   '{30,15,7}',  'ehs',            true, 5);

insert into public.cuadrillas (nombre)
select 'Cuadrilla ' || lpad(n::text, 2, '0') from generate_series(1, 15) n;

insert into public.catalogo_items (nombre, tipo, talles, stock_minimo) values
  ('Arnés de cuerpo completo',          'EPP', '{S,M,L,XL}', 2),
  ('Cabo de vida doble',                'EPP', '{}',         2),
  ('Casco con barbijo',                 'EPP', '{}',         2),
  ('Guantes dieléctricos',              'EPP', '{8,9,10,11}', 6),
  ('Guantes de trabajo',                'EPP', '{8,9,10,11}', 10),
  ('Botín dieléctrico',                 'EPP', '{38,39,40,41,42,43,44,45}', 2),
  ('Anteojos de seguridad',             'EPP', '{}',         5),
  ('Ropa de trabajo (conjunto)',        'EPP', '{S,M,L,XL,XXL}', 2),
  ('Amoladora angular 115 mm',          'Herramienta', '{}', 1),
  ('Taladro percutor',                  'Herramienta', '{}', 1),
  ('Torquímetro 1/2"',                  'Herramienta', '{}', 1),
  ('Juego de llaves',                   'Herramienta', '{}', 1),
  ('Multímetro',                        'Herramienta', '{}', 1),
  ('Pinza crimpeadora',                 'Herramienta', '{}', 1);
