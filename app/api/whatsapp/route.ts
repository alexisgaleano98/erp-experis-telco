import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { firmaValida } from '@/lib/whatsapp/client';
import { procesarMensaje } from '@/lib/whatsapp/runner';
import { aEntrada, type MensajeWA } from '@/lib/whatsapp/entrada';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Meta llama a esto una sola vez para verificar el webhook. */
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(q.get('hub.challenge') ?? '', { status: 200 });
  }
  return new NextResponse('Token inválido', { status: 403 });
}

/** Mensajes entrantes. */
export async function POST(req: NextRequest) {
  const cuerpo = await req.text();
  if (!firmaValida(cuerpo, req.headers.get('x-hub-signature-256'))) {
    return new NextResponse('Firma inválida', { status: 401 });
  }
  let json: { entry?: { changes?: { value?: { messages?: MensajeWA[] } }[] }[] };
  try {
    json = JSON.parse(cuerpo);
  } catch {
    return NextResponse.json({ ok: true });
  }

  const mensajes = (json.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.messages ?? []);
  const db = supabaseAdmin();

  for (const m of mensajes) {
    // Meta a veces reenvía el mismo mensaje: si ya lo registramos, se ignora.
    const { error } = await db.from('whatsapp_mensajes').insert({ direccion: 'entrante', telefono: m.from, wa_id: m.id, contenido: m });
    if (error) continue;
    try {
      await procesarMensaje(m.from, aEntrada(m));
    } catch (err) {
      console.error('Error procesando mensaje de WhatsApp', err);
    }
  }
  // Siempre 200 para que Meta no reintente en loop.
  return NextResponse.json({ ok: true });
}
