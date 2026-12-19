import webpush from 'web-push';
import { supabaseAdmin } from './supabase/admin';

/**
 * Avisos al celular (push) para la app de técnicos. Sin costo: usa el servicio de notificaciones
 * del propio celular (Google en Android, Apple en iPhone). Las claves se generan solas la primera vez.
 */

let claves: { publica: string; privada: string } | null = null;

export async function clavesPush() {
  if (claves) return claves;
  const db = supabaseAdmin();
  let { data } = await db.from('push_config').select('vapid_publica,vapid_privada').eq('id', 1).maybeSingle();
  if (!data) {
    const k = webpush.generateVAPIDKeys();
    await db.from('push_config').upsert({ id: 1, vapid_publica: k.publicKey, vapid_privada: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    ({ data } = await db.from('push_config').select('vapid_publica,vapid_privada').eq('id', 1).maybeSingle());
  }
  if (!data) throw new Error('No se pudieron crear las claves de avisos');
  claves = { publica: data.vapid_publica, privada: data.vapid_privada };
  return claves;
}

export type Aviso = { titulo: string; cuerpo: string; url?: string; tag?: string };

/** Manda un aviso a todos los celulares de una persona. Borra los que ya no existen (desinstaló, revocó el permiso). */
export async function avisarPersona(personalId: string, aviso: Aviso) {
  try {
    const db = supabaseAdmin();
    const { data: subs } = await db.from('push_suscripciones').select('id,endpoint,p256dh,auth').eq('personal_id', personalId);
    if (!subs?.length) return 0;
    const k = await clavesPush();
    webpush.setVapidDetails('mailto:alexis.galeano@experis.com.ar', k.publica, k.privada);
    const payload = JSON.stringify({ titulo: aviso.titulo, cuerpo: aviso.cuerpo, url: aviso.url ?? '/t', tag: aviso.tag });
    let ok = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 * 3, urgency: 'high' });
        ok++;
        await db.from('push_suscripciones').update({ ultimo_envio: new Date().toISOString(), ultimo_error: null }).eq('id', s.id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_suscripciones').delete().eq('id', s.id);
        else await db.from('push_suscripciones').update({ ultimo_error: String((e as Error).message ?? e).slice(0, 300) }).eq('id', s.id);
      }
    }));
    return ok;
  } catch (err) {
    console.error('No se pudo mandar el aviso push', err);
    return 0;
  }
}

type ItemAviso = { descripcion: string; talle: string | null; cantidad_autorizada: number | null; listo: boolean; entregado: boolean };

/** Texto del aviso según cómo quedó el pedido. null = no se avisa (por ejemplo, al entregarlo en el depósito). */
export function avisoPedido(numero: string, estado: string, items: ItemAviso[], comentario: string | null): Aviso | null {
  const aut = items.filter((i) => (i.cantidad_autorizada ?? 0) > 0);
  const linea = (i: ItemAviso) => `${i.descripcion}${i.talle ? ` (${i.talle})` : ''}`;
  const tag = `pedido-${numero}`;
  if (estado === 'rechazada') return { titulo: `Pedido ${numero} rechazado`, cuerpo: comentario ? `Motivo: ${comentario}` : 'Entrá a la app para ver el detalle.', tag };
  if (estado === 'lista_para_retirar') return { titulo: `Pedido ${numero} listo para retirar`, cuerpo: `Ya podés retirarlo en el depósito: ${aut.filter((i) => !i.entregado).map(linea).join(', ')}.`, tag };
  if (estado === 'en_compra') {
    const ya = aut.filter((i) => i.listo && !i.entregado).map(linea);
    const compra = aut.filter((i) => !i.listo).map(linea);
    return { titulo: `Pedido ${numero} autorizado`, cuerpo: `${ya.length ? `Para retirar: ${ya.join(', ')}. ` : ''}Va a compra: ${compra.join(', ')}. Te avisamos cuando llegue.`, tag };
  }
  return null;
}
