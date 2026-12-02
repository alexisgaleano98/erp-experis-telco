import crypto from 'node:crypto';
import { supabaseAdmin } from '../supabase/admin';

export type Boton = { id: string; titulo: string };
export type FilaLista = { id: string; titulo: string; descripcion?: string };
export type Salida =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'botones'; texto: string; botones: Boton[] }
  | { tipo: 'lista'; texto: string; boton: string; filas: FilaLista[] };

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function apiUrl(path: string) {
  const v = process.env.WHATSAPP_API_VERSION || 'v22.0';
  return `https://graph.facebook.com/${v}/${path}`;
}

/** Arma el cuerpo que espera la API de WhatsApp Cloud (respeta sus límites de largo). */
export function aPayload(to: string, s: Salida) {
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to };
  if (s.tipo === 'texto') return { ...base, type: 'text', text: { body: cut(s.texto, 4096), preview_url: false } };
  if (s.tipo === 'botones') {
    return {
      ...base,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: cut(s.texto, 1024) },
        action: { buttons: s.botones.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: cut(b.titulo, 20) } })) },
      },
    };
  }
  return {
    ...base,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: cut(s.texto, 1024) },
      action: {
        button: cut(s.boton, 20),
        sections: [{ title: 'Opciones', rows: s.filas.slice(0, 10).map((f) => ({ id: f.id, title: cut(f.titulo, 24), ...(f.descripcion ? { description: cut(f.descripcion, 72) } : {}) })) }],
      },
    },
  };
}

async function registrar(telefono: string, contenido: unknown, ok: boolean) {
  try {
    await supabaseAdmin().from('whatsapp_mensajes').insert({ direccion: 'saliente', telefono, contenido, ok });
  } catch {
    /* el registro nunca debe frenar el envío */
  }
}

async function post(body: object, telefono: string) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    await registrar(telefono, { error: 'WhatsApp no configurado', body }, false);
    return false;
  }
  const res = await fetch(apiUrl(`${phoneId}/messages`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  await registrar(telefono, { body, respuesta: json }, res.ok);
  return res.ok;
}

export async function enviar(to: string, s: Salida) {
  return post(aPayload(to, s), to);
}

/**
 * Aviso que puede llegar fuera de la ventana de 24 h: usa la plantilla aprobada
 * si está configurada; si no, manda texto común (solo llega si el contacto escribió hace poco).
 */
export async function enviarAviso(to: string, plantilla: string | undefined, parametros: string[], textoAlternativo: string) {
  if (plantilla) {
    return post(
      {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: plantilla,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'es_AR' },
          components: [{ type: 'body', parameters: parametros.map((p) => ({ type: 'text', text: cut(p || '—', 1000) })) }],
        },
      },
      to,
    );
  }
  return enviar(to, { tipo: 'texto', texto: textoAlternativo });
}

/** Baja una foto que mandaron por WhatsApp. */
export async function descargarMedia(mediaId: string): Promise<{ bytes: ArrayBuffer; mime: string }> {
  const token = process.env.WHATSAPP_TOKEN!;
  const meta = await fetch(apiUrl(mediaId), { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  if (!meta?.url) throw new Error('No se pudo obtener la foto');
  const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('No se pudo descargar la foto');
  return { bytes: await res.arrayBuffer(), mime: meta.mime_type || 'image/jpeg' };
}

/** Verifica que el mensaje venga de Meta (firma X-Hub-Signature-256). */
export function firmaValida(cuerpo: string, firma: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  // Sin secreto no se puede verificar: solo se acepta en desarrollo, nunca publicado.
  if (!secret) return process.env.NODE_ENV !== 'production';
  if (!firma?.startsWith('sha256=')) return false;
  const esperado = 'sha256=' + crypto.createHmac('sha256', secret).update(cuerpo).digest('hex');
  const a = Buffer.from(esperado), b = Buffer.from(firma);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
