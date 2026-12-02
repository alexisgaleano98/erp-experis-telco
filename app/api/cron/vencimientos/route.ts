import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { fecha } from '@/lib/format';
import { textoVencimiento, umbralDeAviso } from '@/lib/vencimientos';
import { enviarAviso } from '@/lib/whatsapp/client';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Corre todos los días a las 8:00 (Argentina). Avisa a la persona y, desde 7 días antes, a su team leader. */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse('No autorizado', { status: 401 });
  }
  const db = supabaseAdmin();
  const { data: filas, error } = await db
    .from('v_doc_estado')
    .select('personal_id,nombre,cuadrilla_id,tipo_id,tipo,vence,dias,avisos_dias,condicion,renovacion_pendiente')
    .in('condicion', ['por_vencer', 'vencido', 'vigente']);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: personas } = await db.from('personal').select('id,cargo,cuadrilla_id,telefono_whatsapp').eq('activo', true);
  const tel = new Map((personas ?? []).map((p) => [p.id, p.telefono_whatsapp as string | null]));
  const tlDe = new Map<number, string>();
  for (const p of personas ?? []) if (p.cargo === 'T. Leader' && p.cuadrilla_id && p.telefono_whatsapp) tlDe.set(p.cuadrilla_id, p.telefono_whatsapp);

  let enviados = 0;
  for (const f of filas ?? []) {
    if (f.renovacion_pendiente) continue; // ya mandó la renovación: falta validarla
    const umbral = umbralDeAviso(f.dias, f.avisos_dias ?? []);
    if (umbral == null) continue;
    // Registrar primero: si ya existía, este aviso ya salió otro día.
    const { error: dup } = await db.from('avisos_enviados').insert({ personal_id: f.personal_id, tipo_id: f.tipo_id, vence: f.vence, umbral });
    if (dup) continue;

    const venceTxt = fecha(f.vence);
    const texto = textoVencimiento(f.nombre, f.tipo, venceTxt, f.dias);
    const destino = tel.get(f.personal_id);
    if (destino) {
      await enviarAviso(destino, process.env.WHATSAPP_TEMPLATE_VENCIMIENTO, [f.nombre.split(' ')[0], f.tipo, venceTxt, f.dias <= 0 ? 'vencido' : `en ${f.dias} días`], texto);
      enviados++;
    }
    const tl = f.cuadrilla_id ? tlDe.get(f.cuadrilla_id) : undefined;
    if (tl && tl !== destino && umbral <= 7) {
      const aviso = umbral === 0 ? `${f.nombre}: ${f.tipo} vencido. No puede salir a campo hasta renovarlo.` : `${f.nombre}: ${f.tipo} vence el ${venceTxt}.`;
      await enviarAviso(tl, process.env.WHATSAPP_TEMPLATE_VENCIMIENTO, [f.nombre, f.tipo, venceTxt, f.dias <= 0 ? 'vencido' : `en ${f.dias} días`], aviso);
      enviados++;
    }
  }
  return NextResponse.json({ ok: true, revisados: filas?.length ?? 0, enviados });
}
