-- Stock por talle para la ropa (botín, remera, pantalón, chaleco).
-- stock_talles guarda cuántos hay de cada talle: {"39": 2, "41": 1}. El stock total es la suma y se calcula solo.
-- Al autorizar, la ropa se reserva del talle pedido; si de ese talle no hay, va a compra.

alter table public.catalogo_items add column if not exists stock_talles jsonb not null default '{}'::jsonb;

create or replace function public.catalogo_stock_por_talle() returns trigger language plpgsql as $$
declare t text; v jsonb := '{}'::jsonb; n int; total int := 0;
begin
  if coalesce(array_length(new.talles, 1), 0) = 0 then
    new.stock_talles := '{}'::jsonb;
    return new;
  end if;
  -- Solo quedan los talles de la lista; los negativos o vacíos cuentan como 0.
  foreach t in array new.talles loop
    n := greatest(coalesce((new.stock_talles ->> t)::int, 0), 0);
    v := v || jsonb_build_object(t, n);
    total := total + n;
  end loop;
  new.stock_talles := v;
  new.stock := total;
  return new;
end $$;
drop trigger if exists catalogo_stock_por_talle on public.catalogo_items;
create trigger catalogo_stock_por_talle before insert or update on public.catalogo_items
  for each row execute function public.catalogo_stock_por_talle();

-- Recalcula los que ya tienen talles (hoy todos en 0).
update public.catalogo_items set stock_talles = stock_talles where coalesce(array_length(talles, 1), 0) > 0;

create or replace function public.autorizar_solicitud(p_solicitud bigint, p_items jsonb, p_comentario text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  s public.solicitudes;
  it record;
  v_cant int;
  v_stock int;
  v_talle text;
  v_talles text[];
  v_por_talle jsonb;
  v_todo_stock boolean := true;
  v_alguno boolean := false;
  v_estado text;
begin
  if not public.tiene_rol('aprobador') then raise exception 'Solo un aprobador puede autorizar'; end if;
  select * into s from public.solicitudes where id = p_solicitud for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if s.estado <> 'pendiente' then raise exception 'La solicitud ya fue resuelta (%).', s.estado; end if;

  for it in select * from public.solicitud_items where solicitud_id = p_solicitud for update loop
    v_cant := coalesce((select (e->>'cantidad')::int from jsonb_array_elements(p_items) e where (e->>'id')::bigint = it.id), it.cantidad_pedida);
    if v_cant < 0 then raise exception 'Cantidad inválida'; end if;
    if v_cant = 0 then
      update public.solicitud_items set cantidad_autorizada = 0, origen = null where id = it.id;
      continue;
    end if;
    v_alguno := true;
    v_stock := null;
    v_talle := null;
    if it.item_id is not null then
      select c.stock, c.talles, c.stock_talles into v_stock, v_talles, v_por_talle from public.catalogo_items c where c.id = it.item_id for update;
      -- Ropa: el stock que cuenta es el del talle pedido.
      if coalesce(array_length(v_talles, 1), 0) > 0 then
        v_talle := upper(trim(coalesce(it.talle, '')));
        v_stock := case when v_talle <> '' and v_talle = any(v_talles) then coalesce((v_por_talle ->> v_talle)::int, 0) else 0 end;
      end if;
    end if;
    if v_stock is not null and v_stock >= v_cant then
      if v_talle is not null then
        update public.catalogo_items
           set stock_talles = jsonb_set(stock_talles, array[v_talle], to_jsonb(v_stock - v_cant))
         where id = it.item_id;   -- reserva del talle (el total se recalcula solo)
      else
        update public.catalogo_items set stock = stock - v_cant where id = it.item_id;   -- reserva
      end if;
      update public.solicitud_items set cantidad_autorizada = v_cant, origen = 'stock', listo = true where id = it.id;
    else
      v_todo_stock := false;
      update public.solicitud_items set cantidad_autorizada = v_cant, origen = 'compra', listo = false where id = it.id;
    end if;
  end loop;

  if not v_alguno then raise exception 'Autorizá al menos un ítem o rechazá la solicitud'; end if;
  v_estado := case when v_todo_stock then 'lista_para_retirar' else 'en_compra' end;
  update public.solicitudes
     set estado = v_estado, resuelta_por = auth.uid(), resuelta_en = now(), comentario_resolucion = p_comentario
   where id = p_solicitud;
  perform public.auditar('autorizó', 'solicitud', s.numero, jsonb_build_object('estado', v_estado, 'comentario', p_comentario));
  return v_estado;
end $$;
