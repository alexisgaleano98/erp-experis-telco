import { supabaseAdmin } from '../supabase/admin';
import { ESTADOS_SOLICITUD, fecha } from '../format';
import { paso, type Accion, type Contexto, type Datos, type Entrada, type Persona } from './bot';
import { descargarMedia, enviar, type Salida } from './client';

const VENCE_SESION_MIN = 30;

/** Procesa un mensaje entrante de WhatsApp de punta a punta. */
export async function procesarMensaje(telefono: string, entrada: Entrada) {
  const db = supabaseAdmin();

  const { data: p } = await db
    .from('personal')
    .select('id,nombre,cargo,cuadrilla_id,cuadrillas(nombre)')
    .eq('telefono_whatsapp', telefono)
    .eq('activo', true)
    .maybeSingle();

  if (!p) {
    await enviar(telefono, { tipo: 'texto', texto: 'Hola. Este número no está registrado en el sistema de Experis Telco. Pedile a tu supervisor que lo cargue.' });
    return;
  }

  const persona: Persona = {
    id: p.id, nombre: p.nombre, cargo: p.cargo, cuadrillaId: p.cuadrilla_id,
    cuadrilla: (p.cuadrillas as unknown as { nombre: string } | null)?.nombre ?? null,
  };

  const [{ data: catalogo }, { data: tipos }, { data: sesion }] = await Promise.all([
    db.from('catalogo_items').select('id,nombre,tipo,talles').eq('activo', true).order('nombre'),
    db.from('tipos_documento').select('id,nombre,aplica_a_cargos').eq('activo', true).order('orden'),
    db.from('bot_sesiones').select('*').eq('telefono', telefono).maybeSingle(),
  ]);

  const ctx: Contexto = {
    persona,
    catalogo: (catalogo ?? []) as Contexto['catalogo'],
    tiposDoc: (tipos ?? []).filter((t) => !t.aplica_a_cargos || t.aplica_a_cargos.includes(persona.cargo)).map((t) => ({ id: t.id, nombre: t.nombre })),
  };

  const vencida = !sesion || Date.now() - new Date(sesion.actualizado_en).getTime() > VENCE_SESION_MIN * 60000;
  const estado = vencida ? 'inicio' : sesion.estado;
  const datos = (vencida ? {} : sesion.datos) as Datos;

  const r = paso(estado, datos, entrada, ctx);

  await db.from('bot_sesiones').upsert({ telefono, estado: r.estado, datos: r.datos, actualizado_en: new Date().toISOString() });

  const salidas: Salida[] = [...r.salidas];
  for (const a of r.acciones) {
    try {
      salidas.push(...(await ejecutar(a, persona)));
    } catch (err) {
      console.error('Acción del bot falló', a.tipo, err);
      salidas.push({ tipo: 'texto', texto: 'Uy, no pude guardar eso. Probá de nuevo en un rato o avisale a tu supervisor.' });
    }
  }
  for (const s of salidas) await enviar(telefono, s);
}

async function subirFoto(bucket: string, ruta: string, mediaId: string) {
  const { bytes, mime } = await descargarMedia(mediaId);
  const ext = mime.includes('png') ? 'png' : mime.includes('pdf') ? 'pdf' : 'jpg';
  const path = `${ruta}.${ext}`;
  const { error } = await supabaseAdmin().storage.from(bucket).upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw error;
  return path;
}

async function ejecutar(a: Accion, persona: Persona): Promise<Salida[]> {
  const db = supabaseAdmin();

  if (a.tipo === 'crear_solicitud') {
    const { data: s, error } = await db
      .from('solicitudes')
      .insert({ origen: 'whatsapp', solicitante_id: persona.id, cuadrilla_id: persona.cuadrillaId, motivo: a.motivo, destinatario: a.destinatario })
      .select('id,numero')
      .single();
    if (error || !s) throw error;
    const { error: e2 } = await db.from('solicitud_items').insert(
      a.items.map((i) => ({ solicitud_id: s.id, item_id: i.itemId, descripcion: i.descripcion, talle: i.talle, cantidad_pedida: i.cantidad })),
    );
    if (e2) throw e2;
    for (const [n, mediaId] of a.fotos.entries()) {
      try {
        const path = await subirFoto('solicitudes', `${s.id}/${n + 1}`, mediaId);
        await db.from('solicitud_fotos').insert({ solicitud_id: s.id, storage_path: path });
      } catch (err) {
        console.error('No se pudo guardar una foto', err);
      }
    }
    await db.rpc('auditar', { p_accion: 'creó por WhatsApp', p_entidad: 'solicitud', p_entidad_id: s.numero, p_detalle: { solicitante: persona.nombre } });
    return [{ tipo: 'texto', texto: `✅ ${s.numero} cargada.\nQueda pendiente de autorización. Te aviso por acá cuando la resuelvan.` }];
  }

  if (a.tipo === 'listar_pedidos') {
    const desde = new Date(Date.now() - 30 * 86400000).toISOString();
    const { data } = await db
      .from('solicitudes')
      .select('numero,estado,creada_en,comentario_resolucion,solicitud_items(descripcion,cantidad_pedida)')
      .eq('solicitante_id', persona.id)
      .or(`estado.neq.entregada,creada_en.gte.${desde}`)
      .order('creada_en', { ascending: false })
      .limit(6);
    if (!data?.length) return [{ tipo: 'texto', texto: 'No tenés pedidos abiertos ni recientes.' }];
    const lineas = data.map((s) => {
      const items = (s.solicitud_items as { descripcion: string; cantidad_pedida: number }[]).map((i) => `${i.descripcion} ×${i.cantidad_pedida}`).join(', ');
      return `• ${s.numero} (${fecha(s.creada_en)}): *${ESTADOS_SOLICITUD[s.estado]?.label ?? s.estado}*\n  ${items}${s.estado === 'rechazada' && s.comentario_resolucion ? `\n  Motivo: ${s.comentario_resolucion}` : ''}`;
    });
    return [{ tipo: 'texto', texto: `Tus pedidos:\n${lineas.join('\n')}` }];
  }

  if (a.tipo === 'guardar_documento') {
    const path = await subirFoto('documentos', `${persona.id}/${a.tipoDocId}-${Date.now()}`, a.mediaId);
    const { data: d, error } = await db
      .from('documentos')
      .insert({ personal_id: persona.id, tipo_id: a.tipoDocId, archivo_path: path, estado: 'pendiente_validacion', origen: 'whatsapp' })
      .select('id')
      .single();
    if (error || !d) throw error;
    await db.rpc('auditar', { p_accion: 'envió documento por WhatsApp', p_entidad: 'documento', p_entidad_id: String(d.id), p_detalle: { personal: persona.nombre } });
    return [{ tipo: 'texto', texto: 'Recibido 👍 Queda pendiente de validación. Te confirmo por acá cuando lo validen.' }];
  }

  return [];
}
