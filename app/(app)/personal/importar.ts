'use server';

import { revalidatePath } from 'next/cache';
import { getPerfil } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { normalizarTelefono } from '@/lib/format';
import { errorTexto } from '@/lib/acciones';
import { clave, parseFecha, normalizarCargo } from '@/lib/importar';

export type ResultadoLote = { personas: number; docs: number; errores: string[] };

async function soloAdmin() {
  const perfil = await getPerfil();
  if (!perfil.roles.includes('admin')) throw new Error('Solo el administrador importa.');
  return perfil;
}

/** Importa un tramo de filas de la planilla (ya leídas en el navegador). `desde` es el número de fila de Excel de la primera. */
export async function importarLote(filas: Record<string, string>[], desde: number): Promise<ResultadoLote> {
  await soloAdmin();
  const db = supabaseAdmin();
  const [{ data: cuadrillas }, { data: tipos }] = await Promise.all([db.from('cuadrillas').select('id,nombre'), db.from('tipos_documento').select('id,nombre')]);
  const cuadrillaPorNombre = new Map((cuadrillas ?? []).map((c) => [c.nombre.toLowerCase(), c.id]));
  let personas = 0, docs = 0;
  const errores: string[] = [];
  for (const [n, f] of filas.entries()) {
    const nombre = (f['nombre'] ?? '').replace(/\*/g, '').trim();
    if (!nombre) continue;
    const cuadrillaTxt = (f['cuadrilla'] ?? '').trim();
    const cuadrillaId = cuadrillaTxt ? cuadrillaPorNombre.get(cuadrillaTxt.toLowerCase()) ?? cuadrillaPorNombre.get(`cuadrilla ${cuadrillaTxt.padStart(2, '0')}`) ?? null : null;
    const tel = f['telefono'] ? normalizarTelefono(f['telefono']) : null;
    const { data: existente } = await db.from('personal').select('id').ilike('nombre', nombre).maybeSingle();
    const datos = { nombre, cargo: normalizarCargo(f['cargo'] ?? ''), cuadrilla_id: cuadrillaId, legajo: f['legajo'] || null, fecha_ingreso: parseFecha(f['ingreso']), ...(tel ? { telefono_whatsapp: tel } : {}) };
    const r = existente ? await db.from('personal').update(datos).eq('id', existente.id).select('id').single() : await db.from('personal').insert(datos).select('id').single();
    if (r.error || !r.data) { errores.push(`Fila ${desde + n} (${nombre}): ${errorTexto(r.error)}`); continue; }
    personas++;
    for (const t of tipos ?? []) {
      const vence = parseFecha(f[clave(t.nombre)]);
      if (!vence) continue;
      await db.from('documentos').update({ estado: 'reemplazado' }).eq('personal_id', r.data.id).eq('tipo_id', t.id).eq('estado', 'vigente');
      const { error } = await db.from('documentos').insert({ personal_id: r.data.id, tipo_id: t.id, vence, estado: 'vigente', origen: 'importacion', observacion: 'Importado de la planilla: revisar' });
      if (!error) docs++;
    }
  }
  return { personas, docs, errores };
}

/** Deja registro en auditoría al terminar y refresca la lista. */
export async function cerrarImportacion(archivo: string, total: { personas: number; docs: number; errores: number }) {
  const perfil = await soloAdmin();
  await supabaseAdmin().from('auditoria').insert({ usuario_id: perfil.id, actor: perfil.nombre ?? perfil.email, accion: 'importó planilla', entidad: 'personal', entidad_id: archivo, detalle: total });
  revalidatePath('/personal');
}
