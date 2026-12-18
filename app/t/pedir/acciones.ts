'use server';

import { tecnicoActual } from '@/lib/app-tecnico';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { FOTO_OPCIONAL, MOTIVOS_APP } from '@/lib/pedido-app';

type ItemEnviado = { itemId: number | null; descripcion: string; talle: string | null; cantidad: number };

/** Crea un pedido de EPP/herramientas desde la app. Queda pendiente de autorización, igual que los del bot. */
export async function crearPedido(form: FormData): Promise<{ numero: string } | { error: string }> {
  const yo = await tecnicoActual();
  if (!yo) return { error: 'Tu sesión se cerró. Volvé a entrar a la app.' };
  const db = supabaseAdmin();

  let items: ItemEnviado[];
  try { items = JSON.parse(String(form.get('items') || '[]')); } catch { return { error: 'El pedido llegó incompleto. Probá de nuevo.' }; }
  if (!Array.isArray(items) || !items.length) return { error: 'Agregá al menos un ítem.' };
  if (items.length > 10) return { error: 'Máximo 10 ítems por pedido.' };

  const motivo = String(form.get('motivo') || '');
  if (!MOTIVOS_APP.some((m) => m.valor === motivo)) return { error: 'Elegí el motivo.' };

  // Para quién: el torrista pide para él; el TL, para él o para alguien de su cuadrilla.
  let destinatario: string | null = null;
  const para = String(form.get('para') || '');
  if (para && para !== yo.id) {
    if (yo.cargo !== 'T. Leader' || !yo.cuadrilla_id) return { error: 'Solo podés pedir para vos.' };
    const { data: p } = await db.from('personal').select('nombre').eq('id', para).eq('cuadrilla_id', yo.cuadrilla_id).eq('activo', true).maybeSingle();
    if (!p) return { error: 'Esa persona no está en tu cuadrilla.' };
    destinatario = p.nombre;
  }

  // Ítems: los del catálogo se validan contra el catálogo (nombre y talle); "Otro" es texto libre.
  const ids = items.map((i) => i.itemId).filter((x): x is number => Number.isInteger(x));
  const { data: cat } = ids.length ? await db.from('catalogo_items').select('id,nombre,talles,activo').in('id', ids) : { data: [] };
  const catalogo = new Map((cat ?? []).map((c) => [c.id, c]));
  const filas = [];
  for (const i of items) {
    const cantidad = Number(i.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) return { error: 'Las cantidades van de 1 a 50.' };
    if (i.itemId != null) {
      const c = catalogo.get(i.itemId);
      if (!c?.activo) return { error: 'Uno de los ítems ya no está en el catálogo. Sacalo y elegí otro.' };
      if (c.talles.length && !c.talles.includes(String(i.talle))) return { error: `Elegí el talle de ${c.nombre}.` };
      filas.push({ item_id: c.id, descripcion: c.nombre, talle: c.talles.length ? i.talle : null, cantidad_pedida: cantidad });
    } else {
      const d = String(i.descripcion || '').trim().slice(0, 120);
      if (d.length < 3) return { error: 'Escribí qué necesitás (al menos 3 letras).' };
      filas.push({ item_id: null, descripcion: d, talle: i.talle ? String(i.talle).slice(0, 20) : null, cantidad_pedida: cantidad });
    }
  }

  const fotos = form.getAll('fotos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3);
  if (!fotos.length && !FOTO_OPCIONAL.includes(motivo)) return { error: 'Sacale una foto a lo que hay que reponer (por ejemplo, el guante roto).' };
  for (const f of fotos) {
    if (!f.type.startsWith('image/')) return { error: 'Las fotos tienen que ser imágenes.' };
    if (f.size > 6 * 1024 * 1024) return { error: 'Una de las fotos es muy pesada. Sacala de nuevo.' };
  }

  const { data: s, error } = await db.from('solicitudes')
    .insert({ origen: 'web', solicitante_id: yo.id, cuadrilla_id: yo.cuadrilla_id, motivo, destinatario })
    .select('id,numero').single();
  if (error || !s) return { error: 'No se pudo cargar el pedido. Probá de nuevo en un rato.' };
  const { error: e2 } = await db.from('solicitud_items').insert(filas.map((f) => ({ ...f, solicitud_id: s.id })));
  if (e2) {
    await db.from('solicitudes').delete().eq('id', s.id);
    return { error: 'No se pudo cargar el pedido. Probá de nuevo en un rato.' };
  }
  for (const [n, f] of fotos.entries()) {
    const path = `${s.id}/${n + 1}.jpg`;
    const { error: e3 } = await db.storage.from('solicitudes').upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: true });
    if (!e3) await db.from('solicitud_fotos').insert({ solicitud_id: s.id, storage_path: path });
  }
  await db.from('auditoria').insert({ actor: yo.nombre, accion: 'creó desde la app', entidad: 'solicitud', entidad_id: s.numero, detalle: { destinatario, items: filas.length, fotos: fotos.length } });
  return { numero: s.numero };
}
