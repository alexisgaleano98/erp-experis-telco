import { Fragment } from 'react';
import { CARGOS, CARGOS_CAMPO, CARGOS_ESTRUCTURA } from '@/lib/personal';
import { requireRol } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Badge, Flash, PageHead } from '@/components/ui';
import { BotonEliminar } from '@/components/BotonEliminar';
import { GuardarTodo } from '@/components/GuardarTodo';
import { filasDe } from '@/lib/filas';

const VALIDADORES = [['ehs', 'EHS'], ['administracion', 'Administración'], ['deposito', 'Depósito'], ['admin', 'Administrador']];

async function guardarTipo(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const id = form.get('id') ? Number(form.get('id')) : null;
  const cargos = CARGOS.filter((c) => form.get(`cargo_${c}`) === 'on');
  const datos = {
    nombre: String(form.get('nombre') || '').trim(),
    vigencia_meses: form.get('vigencia') ? Number(form.get('vigencia')) : null,
    avisos_dias: String(form.get('avisos') || '').split(/[,\s]+/).map(Number).filter((n) => n > 0).sort((a, b) => b - a),
    rol_validador: String(form.get('validador')),
    bloquea: form.get('bloquea') === 'on',
    activo: id ? form.get('activo') === 'on' : true,
    // Todos los de campo y ninguno de estructura = "para todos" (vacío). Depósito y Oficina solo si se tildan.
    aplica_a_cargos: cargos.length === 0 || (CARGOS_CAMPO.every((c) => cargos.includes(c)) && !cargos.some((c) => CARGOS_ESTRUCTURA.includes(c))) ? null : cargos,
  };
  const sb = await supabaseServer();
  const { error } = id ? await sb.from('tipos_documento').update(datos).eq('id', id) : await sb.from('tipos_documento').insert({ ...datos, orden: 99 });
  if (error) volver('/configuracion', { error: errorTexto(error) });
  await sb.rpc('auditar', { p_accion: id ? 'cambió tipo de documento' : 'agregó tipo de documento', p_entidad: 'configuración', p_entidad_id: datos.nombre, p_detalle: datos });
  volver('/configuracion', { ok: 'Guardado.' });
}

type SB = Awaited<ReturnType<typeof supabaseServer>>;

async function guardarUnaCuadrilla(sb: SB, form: FormData) {
  const id = form.get('id') ? Number(form.get('id')) : null;
  const nombre = String(form.get('nombre') || '').trim();
  if (!nombre) return { error: 'falta el nombre.', nombre: '(sin nombre)' };
  const proyecto_id = form.get('proyecto') ? Number(form.get('proyecto')) : null;
  const { error } = id
    ? await sb.from('cuadrillas').update({ nombre, proyecto_id, activa: form.get('activa') === 'on' }).eq('id', id)
    : await sb.from('cuadrillas').insert({ nombre, proyecto_id });
  if (error) return { error: error.code === '23505' ? 'ya existe una cuadrilla con ese nombre.' : errorTexto(error), nombre };
  await sb.rpc('auditar', { p_accion: id ? 'editó cuadrilla' : 'agregó cuadrilla', p_entidad: 'cuadrillas', p_entidad_id: nombre, p_detalle: { proyecto_id } });
  return { error: null, nombre };
}

async function guardarCuadrilla(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const r = await guardarUnaCuadrilla(await supabaseServer(), form);
  if (r.error) volver('/configuracion', { error: `${r.nombre}: ${r.error}` });
  volver('/configuracion', { ok: form.get('id') ? 'Guardado.' : `${r.nombre} agregada.` });
}

async function guardarTodoCuadrillas(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const filas = filasDe(form);
  if (!filas.length) volver('/configuracion', { error: 'No había cambios para guardar.' });
  const sb = await supabaseServer();
  let ok = 0;
  const errores: string[] = [];
  for (const f of filas) { const r = await guardarUnaCuadrilla(sb, f); if (r.error) errores.push(`${r.nombre}: ${r.error}`); else ok++; }
  const hecho = ok ? `Se guardaron ${ok} cuadrilla${ok > 1 ? 's' : ''}.` : '';
  if (errores.length) volver('/configuracion', { ok: hecho || undefined, error: `No se pudo guardar: ${errores.join(' · ')}`.slice(0, 600) });
  volver('/configuracion', { ok: hecho });
}

/** Elimina una cuadrilla vacía. Si tiene gente activa no deja; si tiene historial (solicitudes o gente dada de baja) queda inactiva. */
async function eliminarCuadrilla(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const id = Number(form.get('id'));
  const sb = await supabaseServer();
  const { data: c } = await sb.from('cuadrillas').select('nombre').eq('id', id).maybeSingle();
  if (!c) volver('/configuracion', { error: 'Esa cuadrilla ya no existe.' });
  const { count } = await sb.from('personal').select('id', { count: 'exact', head: true }).eq('cuadrilla_id', id).eq('activo', true);
  if (count) volver('/configuracion', { error: `${c!.nombre} tiene ${count} persona${count > 1 ? 's' : ''} activa${count > 1 ? 's' : ''}. Pasalas a otra cuadrilla en Personal y después eliminala.` });
  const { error } = await sb.from('cuadrillas').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      await sb.from('cuadrillas').update({ activa: false }).eq('id', id);
      await sb.rpc('auditar', { p_accion: 'desactivó cuadrilla', p_entidad: 'cuadrillas', p_entidad_id: c!.nombre, p_detalle: {} });
      volver('/configuracion', { ok: `${c!.nombre} tiene historial (solicitudes o gente dada de baja), así que no se borra: la dejé inactiva y ya no aparece para elegir.` });
    }
    volver('/configuracion', { error: errorTexto(error) });
  }
  await sb.rpc('auditar', { p_accion: 'eliminó cuadrilla', p_entidad: 'cuadrillas', p_entidad_id: c!.nombre, p_detalle: {} });
  volver('/configuracion', { ok: `${c!.nombre} eliminada.` });
}

async function guardarProyecto(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const id = form.get('id') ? Number(form.get('id')) : null;
  const nombre = String(form.get('nombre') || '').trim();
  if (!nombre) volver('/configuracion', { error: 'Falta el nombre del proyecto.' });
  const sb = await supabaseServer();
  const { error } = id
    ? await sb.from('proyectos').update({ nombre, activo: form.get('activo') === 'on' }).eq('id', id)
    : await sb.from('proyectos').insert({ nombre, orden: 99 });
  if (error) volver('/configuracion', { error: error.code === '23505' ? 'Ya existe un proyecto con ese nombre.' : errorTexto(error) });
  await sb.rpc('auditar', { p_accion: id ? 'editó proyecto' : 'agregó proyecto', p_entidad: 'proyectos', p_entidad_id: nombre, p_detalle: {} });
  volver('/configuracion', { ok: id ? 'Proyecto guardado.' : `Proyecto ${nombre} agregado.` });
}

async function eliminarProyecto(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const id = Number(form.get('id'));
  const sb = await supabaseServer();
  const { data: pr } = await sb.from('proyectos').select('nombre').eq('id', id).maybeSingle();
  if (!pr) volver('/configuracion', { error: 'Ese proyecto ya no existe.' });
  const { count } = await sb.from('cuadrillas').select('id', { count: 'exact', head: true }).eq('proyecto_id', id);
  if (count) volver('/configuracion', { error: `${pr!.nombre} tiene ${count} cuadrilla${count > 1 ? 's' : ''}. Pasalas a otro proyecto o eliminalas primero.` });
  const { error } = await sb.from('proyectos').delete().eq('id', id);
  if (error) volver('/configuracion', { error: errorTexto(error) });
  await sb.rpc('auditar', { p_accion: 'eliminó proyecto', p_entidad: 'proyectos', p_entidad_id: pr!.nombre, p_detalle: {} });
  volver('/configuracion', { ok: `Proyecto ${pr!.nombre} eliminado.` });
}

type Cuad = { id: number; nombre: string; activa: boolean; proyecto_id: number | null };
type Proy = { id: number; nombre: string; activo: boolean };

type T = { id: number; nombre: string; aplica_a_cargos: string[] | null; vigencia_meses: number | null; avisos_dias: number[]; rol_validador: string; bloquea: boolean; activo: boolean };

export default async function Configuracion({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireRol('admin', 'administracion');
  const q = await searchParams;
  const sb = await supabaseServer();
  const [{ data: tipos }, { data: cuadrillasRaw }, { data: proyectosRaw }, { data: gente }] = await Promise.all([
    sb.from('tipos_documento').select('*').order('orden'),
    sb.from('cuadrillas').select('id,nombre,activa,proyecto_id').order('nombre'),
    sb.from('proyectos').select('id,nombre,activo').order('orden').order('nombre'),
    sb.from('personal').select('cuadrilla_id').eq('activo', true),
  ]);
  const cuadrillas = (cuadrillasRaw ?? []) as Cuad[];
  const proyectos = (proyectosRaw ?? []) as Proy[];
  const integrantes = new Map<number, number>();
  for (const g of gente ?? []) if (g.cuadrilla_id) integrantes.set(g.cuadrilla_id, (integrantes.get(g.cuadrilla_id) ?? 0) + 1);
  const grupos = [
    ...proyectos.map((pr) => ({ id: pr.id as number | null, titulo: pr.nombre, lista: cuadrillas.filter((c) => c.proyecto_id === pr.id) })),
    { id: null, titulo: 'Sin proyecto asignado', lista: cuadrillas.filter((c) => !c.proyecto_id || !proyectos.some((pr) => pr.id === c.proyecto_id)) },
  ].filter((g) => g.id !== null || g.lista.length > 0);
  const selProyecto = (formId: string, valor: number | null) => (
    <select form={formId} className="et-select" name="proyecto" defaultValue={valor ?? ''} style={{ height: 32 }} aria-label="Proyecto">
      <option value="">Sin proyecto</option>
      {proyectos.map((pr) => <option key={pr.id} value={pr.id}>{pr.nombre}</option>)}
    </select>
  );
  const formTipo = (t?: T) => (
    <form key={t?.id ?? 'nuevo'} action={guardarTipo} className="et-card stack" style={{ gap: 10, padding: 16 }}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="inline" style={{ alignItems: 'flex-end' }}>
        <label className="et-field" style={{ flex: 2, minWidth: 180 }}><span className="et-field__label">{t ? 'Documento' : 'Nuevo tipo de documento'}</span><input className="et-input" name="nombre" required defaultValue={t?.nombre} placeholder="Ej.: Licencia de conducir" /></label>
        <label className="et-field"><span className="et-field__label">Vigencia (meses)</span><input className="et-input" name="vigencia" type="number" min={1} defaultValue={t?.vigencia_meses ?? ''} style={{ width: 110 }} /></label>
        <label className="et-field"><span className="et-field__label">Avisar (días antes)</span><input className="et-input" name="avisos" defaultValue={(t?.avisos_dias ?? [30, 15, 7]).join(', ')} style={{ width: 130 }} /></label>
        <label className="et-field"><span className="et-field__label">Valida</span><select className="et-select" name="validador" defaultValue={t?.rol_validador ?? 'ehs'}>{VALIDADORES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="inline small" style={{ gap: 12 }}>
        <span className="muted">Aplica a:</span>
        {CARGOS.map((c) => <label key={c} className="inline" style={{ gap: 4 }}><input type="checkbox" name={`cargo_${c}`} defaultChecked={t?.aplica_a_cargos ? t.aplica_a_cargos.includes(c) : !CARGOS_ESTRUCTURA.includes(c)} />{c}</label>)}
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <label className="inline" style={{ gap: 4 }}><input type="checkbox" name="bloquea" defaultChecked={t?.bloquea ?? true} />Vencido bloquea para campo</label>
        {t && <label className="inline" style={{ gap: 4 }}><input type="checkbox" name="activo" defaultChecked={t.activo} />Activo</label>}
        <button className="et-btn et-btn--secondary et-btn--sm" type="submit" style={{ marginLeft: 'auto' }}>{t ? 'Guardar' : 'Agregar'}</button>
      </div>
    </form>
  );
  return (
    <>
      <PageHead eyebrow="Personal · documentación" title="Configuración" sub="Tipos de documento (licencias, aptos, capacitaciones), sus vencimientos y avisos, y las cuadrillas." />
      <Flash ok={q.ok} error={q.error} />
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Tipos de documento y avisos</h2>
      <div className="stack" style={{ gap: 12 }}>{((tipos ?? []) as T[]).map((t) => formTipo(t))}{formTipo()}</div>
      <h2 id="cuadrillas" style={{ fontSize: 16, fontWeight: 600 }}>Proyectos</h2>
      <div className="et-card inline" style={{ gap: 8 }}>
        {proyectos.map((pr) => (
          <div key={pr.id} className="inline" style={{ gap: 4, padding: '4px 8px', border: '1px solid var(--border)', borderRadius: 8 }}>
            <form action={guardarProyecto} className="inline" style={{ gap: 4 }}>
              <input type="hidden" name="id" value={pr.id} />
              <input className="et-input" name="nombre" required defaultValue={pr.nombre} style={{ height: 32, width: 110 }} aria-label="Nombre del proyecto" />
              <label className="inline small" style={{ gap: 4 }}><input type="checkbox" name="activo" defaultChecked={pr.activo} />Activo</label>
              <button className="et-btn et-btn--ghost et-btn--sm" type="submit">Guardar</button>
            </form>
            <BotonEliminar id={pr.id} nombre={pr.nombre} action={eliminarProyecto} mensaje={`¿Eliminar el proyecto ${pr.nombre}?\n\nSolo se puede si no tiene cuadrillas.`} />
          </div>
        ))}
        <form action={guardarProyecto} className="inline" style={{ gap: 4 }}>
          <input className="et-input" name="nombre" required placeholder="Nuevo proyecto" style={{ height: 32, width: 140 }} aria-label="Nuevo proyecto" />
          <button className="et-btn et-btn--secondary et-btn--sm" type="submit">Agregar proyecto</button>
        </form>
      </div>

      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Cuadrillas por proyecto</h2>
      <div className="et-table-wrap">
        <table className="et-table">
          <thead><tr><th>Cuadrilla</th><th>Proyecto</th><th className="is-num">Integrantes</th><th>Activa</th><th></th></tr></thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.id ?? 'sin'}>
                <tr><td colSpan={5} style={{ background: 'var(--surface-sunken)', fontWeight: 700, fontSize: 12, letterSpacing: '.06em', textTransform: 'uppercase' }}>{g.titulo} <span className="muted" style={{ fontWeight: 500 }}>· {g.lista.length} cuadrilla{g.lista.length === 1 ? '' : 's'}</span></td></tr>
                {g.lista.length === 0 && <tr><td colSpan={5} className="muted small">Todavía no tiene cuadrillas. Elegí este proyecto en una cuadrilla o agregá una nueva abajo.</td></tr>}
                {g.lista.map((c) => {
                  const n = integrantes.get(c.id) ?? 0;
                  return (
                    <tr key={c.id} style={c.activa ? undefined : { opacity: 0.55 }}>
                      <td><input form={`cq-${c.id}`} className="et-input" name="nombre" required defaultValue={c.nombre} style={{ height: 32, width: 160 }} aria-label="Nombre de la cuadrilla" /></td>
                      <td>{selProyecto(`cq-${c.id}`, c.proyecto_id)}</td>
                      <td className="is-num">{n ? n : <Badge tono="neutral">Vacía</Badge>}</td>
                      <td><input form={`cq-${c.id}`} type="checkbox" name="activa" defaultChecked={c.activa} aria-label="Activa" /></td>
                      <td><div className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <form id={`cq-${c.id}`} data-fila={c.id} action={guardarCuadrilla}><input type="hidden" name="id" value={c.id} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button></form>
                        <BotonEliminar id={c.id} nombre={c.nombre} action={eliminarCuadrilla} mensaje={n ? `${c.nombre} tiene ${n} persona${n > 1 ? 's' : ''} activa${n > 1 ? 's' : ''}.\n\nNo se puede eliminar hasta que las pases a otra cuadrilla en Personal.` : `¿Eliminar ${c.nombre}?\n\nNo tiene gente asignada. Si tiene historial de solicitudes, queda inactiva en vez de borrarse.`} />
                      </div></td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
            <tr style={{ background: 'var(--surface-page)' }}>
              <td><input form="cq-nueva" className="et-input" name="nombre" placeholder="Nueva cuadrilla" style={{ height: 32, width: 160 }} aria-label="Nueva cuadrilla" /></td>
              <td>{selProyecto('cq-nueva', null)}</td>
              <td colSpan={2} className="muted small">Nueva cuadrilla</td>
              <td><form id="cq-nueva" data-fila="nuevo" action={guardarCuadrilla}><button className="et-btn et-btn--primary et-btn--sm" type="submit">Agregar</button></form></td>
            </tr>
          </tbody>
        </table>
      </div>
      <GuardarTodo action={guardarTodoCuadrillas} marca={Date.now()} />
    </>
  );
}
