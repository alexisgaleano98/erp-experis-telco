import Link from 'next/link';
import { CARGOS, esEstructura } from '@/lib/personal';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { normalizar, normalizarTelefono } from '@/lib/format';
import { Filtros } from '@/components/Filtros';
import { errorTexto, volver } from '@/lib/acciones';
import { Badge, Flash, PageHead } from '@/components/ui';
import { ImportarPlanilla } from '@/components/ImportarPlanilla';
import { BotonEliminar } from '@/components/BotonEliminar';
import { GuardarTodo } from '@/components/GuardarTodo';
import { filasDe } from '@/lib/filas';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { TableroCuadrillas } from './tablero';

// No hay choferes: manejan los mismos técnicos. 'Chofer' queda solo para quien ya lo tenga cargado.
const CLAVES_FILTRO = ['vista', 'q', 'proy', 'c', 'cargo', 'estado', 'doc'] as const;

/** Arma "/personal?..." con los filtros que estaban puestos, para volver a la misma vista después de guardar. */
function ruta(form: FormData) {
  const orig = new URLSearchParams(String(form.get('filtros') || ''));
  const p = new URLSearchParams({ vista: 'lista' }); // las acciones de la lista vuelven a la lista
  for (const k of CLAVES_FILTRO) { const v = orig.get(k); if (v && k !== 'vista') p.set(k, v); }
  return `/personal?${p.toString()}`;
}

type SB = Awaited<ReturnType<typeof supabaseServer>>;

/** Guarda (o agrega) una persona. Devuelve un error legible o null si salió bien. */
async function guardarUna(sb: SB, form: FormData): Promise<{ error: string | null; nombre: string; nuevo: boolean }> {
  const id = String(form.get('id') || '');
  const telRaw = String(form.get('telefono') || '').trim();
  const tel = telRaw ? normalizarTelefono(telRaw) : null;
  const nombre = String(form.get('nombre') || '').trim();
  if (!nombre) return { error: 'Falta el nombre.', nombre: '(sin nombre)', nuevo: !id };
  if (telRaw && !tel) return { error: `el celular “${telRaw}” no parece válido. Usá código de área + número, ej. 11 2345 6789.`, nombre, nuevo: !id };
  const datos = {
    nombre, cargo: String(form.get('cargo')),
    // Depósito y Oficina no van en cuadrillas.
    cuadrilla_id: form.get('cuadrilla') && !esEstructura(String(form.get('cargo'))) ? Number(form.get('cuadrilla')) : null, telefono_whatsapp: tel,
    legajo: String(form.get('legajo') || '') || null, activo: id ? form.get('activo') === 'on' : true,
  };
  const { error } = id ? await sb.from('personal').update(datos).eq('id', id) : await sb.from('personal').insert(datos);
  if (error) return { error: error.code === '23505' ? 'ese celular ya está cargado en otra persona.' : errorTexto(error), nombre, nuevo: !id };
  await sb.rpc('auditar', { p_accion: id ? 'editó persona' : 'agregó persona', p_entidad: 'personal', p_entidad_id: datos.nombre, p_detalle: {} });
  return { error: null, nombre, nuevo: !id };
}

async function guardar(form: FormData) {
  'use server';
  const sb = await supabaseServer();
  const r = await guardarUna(sb, form);
  if (r.error) volver(ruta(form), { error: r.error.charAt(0).toUpperCase() + r.error.slice(1) });
  volver(ruta(form), { ok: r.nuevo ? `${r.nombre} agregado.` : 'Guardado.' });
}

/** "Guardar todo": guarda de una todas las filas que se modificaron. */
async function guardarTodo(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion')) volver(ruta(form), { error: 'No tenés permiso para editar personal.' });
  const filas = filasDe(form);
  if (!filas.length) volver(ruta(form), { error: 'No había cambios para guardar.' });
  const sb = await supabaseServer();
  let ok = 0;
  const errores: string[] = [];
  for (const f of filas) {
    const r = await guardarUna(sb, f);
    if (r.error) errores.push(`${r.nombre}: ${r.error}`); else ok++;
  }
  const hecho = ok ? `Se guardaron ${ok} fila${ok > 1 ? 's' : ''}.` : '';
  if (errores.length) volver(ruta(form), { ok: hecho || undefined, error: `No se pudo guardar: ${errores.join(' · ')}`.slice(0, 600) });
  volver(ruta(form), { ok: hecho });
}

type P = { id: string; nombre: string; cargo: string; cuadrilla_id: number | null; telefono_whatsapp: string | null; legajo: string | null; activo: boolean };

/** Elimina a una persona (renuncias o duplicados). Si tiene solicitudes cargadas, no se puede borrar y queda inactiva. */
async function eliminar(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion')) volver(ruta(form), { error: 'No tenés permiso para eliminar personal.' });
  const id = String(form.get('id') || '');
  const sb = await supabaseServer();
  const { data: p } = await sb.from('personal').select('nombre').eq('id', id).maybeSingle();
  if (!p) volver(ruta(form), { error: 'Esa persona ya no existe.' });
  const { data: docs } = await sb.from('documentos').select('archivo_path').eq('personal_id', id);
  const { error } = await sb.from('personal').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      await sb.from('personal').update({ activo: false }).eq('id', id);
      await sb.rpc('auditar', { p_accion: 'dio de baja persona', p_entidad: 'personal', p_entidad_id: p!.nombre, p_detalle: {} });
      volver(ruta(form), { ok: `${p!.nombre} tiene solicitudes cargadas, así que no se puede borrar: la dejé como inactiva.` });
    }
    volver(ruta(form), { error: errorTexto(error) });
  }
  const archivos = (docs ?? []).map((d) => d.archivo_path).filter((x): x is string => !!x);
  if (archivos.length) await supabaseAdmin().storage.from('documentos').remove(archivos);
  await sb.rpc('auditar', { p_accion: 'eliminó persona', p_entidad: 'personal', p_entidad_id: p!.nombre, p_detalle: { documentos: docs?.length ?? 0 } });
  volver(ruta(form), { ok: `${p!.nombre} eliminado.` });
}

export default async function Personal({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; vista?: string; editar?: string; proy?: string; c?: string; q?: string; cargo?: string; estado?: string; doc?: string }> }) {
  const q = await searchParams;
  // Por defecto se ve el tablero de cuadrillas; la lista completa queda en su pestaña.
  const enLista = q.vista === 'lista' || (!q.vista && ['q', 'proy', 'c', 'cargo', 'estado', 'doc'].some((k) => q[k as keyof typeof q]));
  const pestanas = (
    <nav className="cq-tabs" aria-label="Vistas de personal">
      <Link href="/personal" className={enLista ? '' : 'is-on'}>Cuadrillas</Link>
      <Link href="/personal?vista=lista" className={enLista ? 'is-on' : ''}>Lista de personal</Link>
    </nav>
  );
  if (!enLista) {
    return (
      <>
        <PageHead eyebrow="Personal" title="Personal y cuadrillas" sub="Cada cuadrilla con su team leader, su gente y si está en orden. Tocá un nombre para ver su documentación." />
        <Flash ok={q.ok} error={q.error} />
        {pestanas}
        <TableroCuadrillas editar={q.editar} />
      </>
    );
  }
  const perfil = await getPerfil();
  const puede = tiene(perfil, 'administracion');
  const sb = await supabaseServer();
  const [{ data: personas }, { data: cuadrillas }, { data: hab }, { data: proyectos }] = await Promise.all([
    sb.from('personal').select('*').order('activo', { ascending: false }).order('cuadrilla_id').order('cargo').order('nombre'),
    sb.from('cuadrillas').select('id,nombre,activa,proyecto_id').order('nombre'),
    sb.from('v_personal_habilitacion').select('personal_id,bloqueado'),
    sb.from('proyectos').select('id,nombre').order('orden').order('nombre'),
  ]);
  const proyectoDe = new Map((cuadrillas ?? []).map((c) => [c.id, c.proyecto_id as number | null]));
  const nombreProyecto = new Map((proyectos ?? []).map((pr) => [pr.id, pr.nombre]));
  // Desplegable de cuadrilla agrupado por proyecto; las inactivas solo aparecen si la persona ya está en una.
  const opcionesCuadrilla = (actual?: number | null) => {
    const visibles = (cuadrillas ?? []).filter((c) => c.activa || c.id === actual);
    const grupos = [
      ...(proyectos ?? []).map((pr) => ({ key: String(pr.id), label: pr.nombre, items: visibles.filter((c) => c.proyecto_id === pr.id) })),
      { key: 'sin', label: 'Sin proyecto', items: visibles.filter((c) => !c.proyecto_id || !nombreProyecto.has(c.proyecto_id)) },
    ].filter((g) => g.items.length);
    return grupos.map((g) => <optgroup key={g.key} label={g.label}>{g.items.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.activa ? '' : ' (inactiva)'}</option>)}</optgroup>);
  };
  const bloqueado = new Map((hab ?? []).map((h) => [h.personal_id, h.bloqueado]));
  const filtros = new URLSearchParams(Object.fromEntries(CLAVES_FILTRO.flatMap((k) => (q[k] ? [[k, q[k]!]] : [])))).toString();
  const todas = (personas ?? []) as P[];
  const busca = normalizar(q.q).trim();
  const buscaNum = busca.replace(/\D/g, '');
  const lista = todas.filter((p) =>
    (!q.proy || (q.proy === 'sin' ? !(p.cuadrilla_id && proyectoDe.get(p.cuadrilla_id)) : String(p.cuadrilla_id ? proyectoDe.get(p.cuadrilla_id) ?? '' : '') === q.proy)) &&
    (!q.c || (q.c === 'sin' ? !p.cuadrilla_id : String(p.cuadrilla_id) === q.c)) &&
    (!q.cargo || p.cargo === q.cargo) &&
    (!q.estado || (q.estado === 'activos' ? p.activo : !p.activo)) &&
    (!q.doc || (q.doc === 'bloqueados' ? !!bloqueado.get(p.id) && !esEstructura(p.cargo) : !bloqueado.get(p.id) && !esEstructura(p.cargo))) &&
    (!busca || normalizar(p.nombre).includes(busca) || normalizar(p.legajo).includes(busca) ||
      (buscaNum.length >= 3 && (p.telefono_whatsapp ?? '').includes(buscaNum))));
  const nombreCuadrilla = new Map((cuadrillas ?? []).map((c) => [c.id, c.nombre]));
  const tlSinCelular = lista.filter((p) => p.activo && p.cargo === 'T. Leader' && !p.telefono_whatsapp).length;

  const fila = (p?: P) => (
    <>
      <td><input form={p ? `p-${p.id}` : 'nuevo'} className="et-input" name="nombre" required defaultValue={p?.nombre} placeholder="Nombre y apellido" style={{ height: 32, minWidth: 180 }} aria-label="Nombre" /></td>
      <td><select form={p ? `p-${p.id}` : 'nuevo'} className="et-select" name="cargo" defaultValue={p?.cargo ?? 'Installer'} style={{ height: 32 }} aria-label="Cargo">{CARGOS.filter((c) => c !== 'Chofer' || p?.cargo === 'Chofer').map((c) => <option key={c}>{c}</option>)}</select></td>
      <td>{p && esEstructura(p.cargo) ? <span className="muted small">No va en cuadrilla</span> : <select form={p ? `p-${p.id}` : 'nuevo'} className="et-select" name="cuadrilla" defaultValue={p?.cuadrilla_id ?? ''} style={{ height: 32 }} aria-label="Cuadrilla"><option value="">—</option>{opcionesCuadrilla(p?.cuadrilla_id)}</select>}</td>
      <td><input form={p ? `p-${p.id}` : 'nuevo'} className="et-input" name="telefono" defaultValue={p?.telefono_whatsapp ? `+${p.telefono_whatsapp}` : ''} placeholder="11 2345 6789" style={{ height: 32, width: 150 }} aria-label="Celular de WhatsApp" /></td>
      <td><input form={p ? `p-${p.id}` : 'nuevo'} className="et-input" name="legajo" defaultValue={p?.legajo ?? ''} style={{ height: 32, width: 100 }} aria-label="Legajo" /></td>
    </>
  );

  return (
    <>
      <PageHead eyebrow="Personal" title="Personal y cuadrillas" sub="El celular de WhatsApp es lo que usa el bot para reconocer a cada persona." />
      <Flash ok={q.ok} error={q.error} />
      {pestanas}
      {tlSinCelular > 0 && <div className="et-alert et-alert--warn"><div><div className="et-alert__title">{tlSinCelular} team leader{tlSinCelular > 1 ? 's' : ''} sin celular</div><div className="et-alert__body">Sin el celular no pueden usar el bot.</div></div></div>}
      <Filtros
        placeholder="Buscar por nombre, legajo o celular…"
        total={todas.length} visibles={lista.length}
        selects={[
          { name: 'proy', label: 'Proyecto', opciones: [...(proyectos ?? []).map((pr) => ({ value: String(pr.id), label: pr.nombre })), { value: 'sin', label: 'Sin proyecto' }] },
          { name: 'c', label: 'Cuadrilla', opciones: [...(cuadrillas ?? []).filter((c) => (c.activa || todas.some((p) => p.cuadrilla_id === c.id)) && (!q.proy || String(c.proyecto_id ?? 'sin') === q.proy)).map((c) => ({ value: String(c.id), label: c.nombre })), { value: 'sin', label: 'Sin cuadrilla' }] },
          { name: 'cargo', label: 'Cargo', opciones: CARGOS.filter((c) => c !== 'Chofer' || todas.some((p) => p.cargo === 'Chofer')).map((c) => ({ value: c, label: c })) },
          { name: 'estado', label: 'Estado', opciones: [{ value: 'activos', label: 'Activos' }, { value: 'inactivos', label: 'Inactivos' }] },
          { name: 'doc', label: 'Documentación', opciones: [{ value: 'habilitados', label: 'Habilitados' }, { value: 'bloqueados', label: 'Bloqueados' }] },
        ]}
      />
      <div className="et-table-wrap">
        <table className="et-table">
          <thead><tr><th>Nombre</th><th>Cargo</th><th>Cuadrilla</th><th>Celular WhatsApp</th><th>Legajo</th><th>Activo</th><th>Documentación</th><th></th></tr></thead>
          <tbody>
            {lista.map((p) => puede ? (
              <tr key={p.id} style={p.activo ? undefined : { opacity: 0.55 }}>
                {fila(p)}
                <td><input form={`p-${p.id}`} type="checkbox" name="activo" defaultChecked={p.activo} aria-label="Activo" /></td>
                <td>{esEstructura(p.cargo) ? <Badge tono="neutral">No requiere</Badge> : <Link href={`/documentacion/${p.id}`}>{bloqueado.get(p.id) ? <Badge tono="crit">Bloqueado</Badge> : <Badge tono="ok">Habilitado</Badge>}</Link>}</td>
                <td><div className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}><form id={`p-${p.id}`} data-fila={p.id} action={guardar}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="filtros" value={filtros} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button></form><Link className="et-btn et-btn--ghost et-btn--sm" href={`/documentacion/${p.id}`}>Ver</Link><BotonEliminar id={p.id} nombre={p.nombre} action={eliminar} filtros={filtros} /></div></td>
              </tr>
            ) : (
              <tr key={p.id}><td style={{ fontWeight: 600 }}>{p.nombre}</td><td>{p.cargo}</td><td>{p.cuadrilla_id ? nombreCuadrilla.get(p.cuadrilla_id) : '—'}{p.cuadrilla_id && proyectoDe.get(p.cuadrilla_id) ? <div className="muted small">{nombreProyecto.get(proyectoDe.get(p.cuadrilla_id)!)}</div> : null}</td><td>{p.telefono_whatsapp ? `+${p.telefono_whatsapp}` : '—'}</td><td>{p.legajo ?? '—'}</td><td>{p.activo ? 'Sí' : 'No'}</td><td>{esEstructura(p.cargo) ? <Badge tono="neutral">No requiere</Badge> : <Link href={`/documentacion/${p.id}`}>{bloqueado.get(p.id) ? <Badge tono="crit">Bloqueado</Badge> : <Badge tono="ok">Habilitado</Badge>}</Link>}</td><td><Link className="et-btn et-btn--ghost et-btn--sm" href={`/documentacion/${p.id}`}>Ver</Link></td></tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 16 }}>Nadie coincide con la búsqueda.</td></tr>}
            {puede && (
              <tr style={{ background: 'var(--surface-page)' }}>
                {fila()}
                <td colSpan={2} className="muted small">Nueva persona</td>
                <td><form id="nuevo" data-fila="nuevo" action={guardar}><input type="hidden" name="filtros" value={filtros} /><button className="et-btn et-btn--primary et-btn--sm" type="submit">Agregar</button></form></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {puede && <GuardarTodo action={guardarTodo} filtros={filtros} marca={Date.now()} />}
      {perfil.roles.includes('admin') && (
        <ImportarPlanilla />
      )}
    </>
  );
}
