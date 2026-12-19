import { supabaseAdmin } from './supabase/admin';
import { fecha } from './format';
import { enviarAviso } from './whatsapp/client';
import { avisarPersona, avisoPedido } from './push';

type Item = { descripcion: string; talle: string | null; cantidad_autorizada: number | null; origen: string | null; listo: boolean; entregado: boolean };

/** Arma el texto del aviso al team leader según cómo quedó la solicitud. */
export function textoSolicitud(numero: string, estado: string, items: Item[], comentario: string | null, quien: string | null) {
  const aut = items.filter((i) => (i.cantidad_autorizada ?? 0) > 0);
  const linea = (i: Item) => `${i.descripcion}${i.talle ? ` (${i.talle})` : ''} ×${i.cantidad_autorizada}`;
  let detalle = '';
  let titulo = '';
  if (estado === 'rechazada') {
    titulo = 'rechazada';
    detalle = `Motivo: ${comentario ?? '—'}`;
  } else if (estado === 'lista_para_retirar') {
    titulo = 'lista para retirar';
    detalle = `Retirá en depósito: ${aut.filter((i) => !i.entregado).map(linea).join(', ')}.${comentario ? ` Nota: ${comentario}` : ''}`;
  } else if (estado === 'en_compra') {
    titulo = 'autorizada';
    const ya = aut.filter((i) => i.listo && !i.entregado).map(linea);
    const compra = aut.filter((i) => !i.listo).map(linea);
    detalle = `${ya.length ? `Para retirar: ${ya.join(', ')}. ` : ''}En compra: ${compra.join(', ')} (te aviso cuando llegue).${comentario ? ` Nota: ${comentario}` : ''}`;
  } else if (estado === 'entregada') {
    titulo = 'entregada';
    detalle = 'Gracias.';
  } else {
    titulo = estado;
  }
  const por = quien && estado !== 'entregada' ? ` por ${quien}` : '';
  return { titulo, detalle, texto: `${numero} ${titulo}${por}.\n${detalle}` };
}

/** Avisa al que hizo el pedido cómo quedó: al celular (app de técnicos) y, si está configurado, por WhatsApp. */
export async function notificarSolicitud(solicitudId: number) {
  try {
    const db = supabaseAdmin();
    const { data: s } = await db
      .from('solicitudes')
      .select('numero,estado,comentario_resolucion,solicitante_id,personal:solicitante_id(telefono_whatsapp),resolvio:resuelta_por(nombre,email),solicitud_items(descripcion,talle,cantidad_autorizada,origen,listo,entregado)')
      .eq('id', solicitudId)
      .single();
    if (!s) return;
    const items = s.solicitud_items as Item[];
    const push = avisoPedido(s.numero, s.estado, items, s.comentario_resolucion);
    if (push && s.solicitante_id) await avisarPersona(s.solicitante_id, push);
    const tel = (s.personal as unknown as { telefono_whatsapp: string | null } | null)?.telefono_whatsapp;
    if (!tel || !process.env.WHATSAPP_TOKEN) return;
    const r = (s.resolvio as unknown as { nombre: string | null; email: string } | null);
    const t = textoSolicitud(s.numero, s.estado, items, s.comentario_resolucion, r ? r.nombre ?? r.email : null);
    await enviarAviso(tel, process.env.WHATSAPP_TEMPLATE_SOLICITUD, [s.numero, t.titulo, t.detalle], t.texto);
  } catch (err) {
    console.error('No se pudo avisar del pedido', err);
  }
}

export async function notificarDocumento(docId: number, validado: boolean, motivo?: string) {
  try {
    const db = supabaseAdmin();
    const { data: d } = await db
      .from('documentos')
      .select('vence,personal(nombre,telefono_whatsapp),tipos_documento(nombre)')
      .eq('id', docId)
      .single();
    const per = d?.personal as unknown as { nombre: string; telefono_whatsapp: string | null } | null;
    const tipo = (d?.tipos_documento as unknown as { nombre: string } | null)?.nombre ?? 'documento';
    if (!d || !per?.telefono_whatsapp) return;
    const texto = validado
      ? `✅ Validamos tu ${tipo}. Vence el ${fecha(d.vence)}.`
      : `Tu ${tipo} no se pudo validar: ${motivo ?? 'revisá la foto'}. Mandá una foto nueva por acá (opción "Enviar documento").`;
    await enviarAviso(per.telefono_whatsapp, undefined, [], texto);
  } catch (err) {
    console.error('No se pudo avisar por WhatsApp', err);
  }
}
