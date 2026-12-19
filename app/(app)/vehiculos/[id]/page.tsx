import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Badge, Flash, PageHead } from '@/components/ui';
import { ESTADOS_VEHICULO, TIPOS_NOVEDAD, conLicenciaVigente, verPatente } from '@/lib/vehiculos';
import { fecha } from '@/lib/format';

type Novedad = { id: number; tipo: string; fecha: string; cuadrilla_id: number | null; conductor_id: string | null; descripcion: string; cerrada: boolean; cerrada_en: string | null };

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());

async function permiso(ruta: string) {
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion', 'deposito')) volver(ruta, { error: 'No tenés permiso para editar vehículos.' });
}

/** Carga una novedad (taller, siniestro, multa u otro). Un ingreso a taller deja el vehículo "En taller". */
async function cargarNovedad(form: FormData) {
  'use server';
  const vid = Number(form.get('vehiculo'));
  const ruta = `/vehiculos/${vid}`;
  await permiso(ruta);
  const descripcion = String(form.get('descripcion') || '').trim();
  if (!descripcion) volver(ruta, { error: 'Contá brevemente qué pasó.' });
  const tipo = String(form.get('tipo') || 'otro');
  const sb = await supabaseServer();
  const { data: v } = await sb.from('vehiculos').select('patente,cuadrilla_id,estado').eq('id', vid).maybeSingle();
  if (!v) volver('/vehiculos', { error: 'Ese vehículo ya no existe.' });
  const { error } = await sb.from('vehiculo_novedades').insert({
    vehiculo_id: vid, tipo, descripcion,
    fecha: String(form.get('fecha') || '') || hoy(),
    cuadrilla_id: v!.cuadrilla_id,
    conductor_id: String(form.get('conductor') || '') || null,
    // Una multa o un "otro" se registran ya resueltos; taller y siniestros quedan abiertos hasta cerrarlos.
    cerrada: tipo === 'multa' || tipo === 'otro',
    cerrada_en: tipo === 'multa' || tipo === 'otro' ? hoy() : null,
  });
  if (error) volver(ruta, { error: errorTexto(error) });
  let extra = '';
  if (tipo === 'taller' && v!.estado === 'operativo') {
    await sb.from('vehiculos').update({ estado: 'en_taller' }).eq('id', vid);
    extra = ' El vehículo quedó “En taller”.';
  }
  await sb.rpc('auditar', { p_accion: `cargó ${TIPOS_NOVEDAD[tipo]?.toLowerCase() ?? tipo}`, p_entidad: 'vehiculos', p_entidad_id: v!.patente, p_detalle: { descripcion } });
  volver(ruta, { ok: `Novedad cargada.${extra}` });
}

/** Cierra una novedad. Si era de taller y no queda otra abierta, el vehículo vuelve a "Operativo". */
async function cerrarNovedad(form: FormData) {
  'use server';
  const vid = Number(form.get('vehiculo'));
  const ruta = `/vehiculos/${vid}`;
  await permiso(ruta);
  const nid = Number(form.get('novedad'));
  const sb = await supabaseServer();
  const { data: n } = await sb.from('vehiculo_novedades').select('tipo').eq('id', nid).eq('vehiculo_id', vid).maybeSingle();
  if (!n) volver(ruta, { error: 'Esa novedad ya no existe.' });
  const { error } = await sb.from('vehiculo_novedades').update({ cerrada: true, cerrada_en: hoy() }).eq('id', nid);
  if (error) volver(ruta, { error: errorTexto(error) });
  const { data: v } = await sb.from('vehiculos').select('patente,estado').eq('id', vid).maybeSingle();
  let extra = '';
  if (n!.tipo === 'taller' && v?.estado === 'en_taller') {
    const { count } = await sb.from('vehiculo_novedades').select('id', { count: 'exact', head: true }).eq('vehiculo_id', vid).eq('tipo', 'taller').eq('cerrada', false);
    if (!count) { await sb.from('vehiculos').update({ estado: 'operativo' }).eq('id', vid); extra = ' El vehículo volvió a “Operativo”.'; }
  }
  await sb.rpc('auditar', { p_accion: 'cerró novedad de vehículo', p_entidad: 'vehiculos', p_entidad_id: v?.patente ?? String(vid), p_detalle: { novedad: nid } });
  volver(ruta, { ok: `Novedad cerrada.${extra}` });
}

/** Cambia quién maneja (es responsable de) el vehículo. Tiene que ser de la cuadrilla que lo tiene. */
async function cambiarResponsable(form: FormData) {
  'use server';
  const vid = Number(form.get('vehiculo'));
  const ruta = `/vehiculos/${vid}`;
  await permiso(ruta);
  const pid = String(form.get('responsable') || '');
  const sb = await supabaseServer();
  const { data: v } = await sb.from('vehiculos').select('patente,cuadrilla_id').eq('id', vid).maybeSingle();
  if (!v) volver('/vehiculos', { error: 'Ese vehículo ya no existe.' });
  const { data: p } = pid ? await sb.from('personal').select('nombre,cuadrilla_id').eq('id', pid).maybeSingle() : { data: null };
  if (pid && (!p || p.cuadrilla_id !== v!.cuadrilla_id)) volver(ruta, { error: 'Tiene que ser alguien de la cuadrilla que tiene el vehículo.' });
  const { error } = await sb.from('vehiculos').update({ responsable_id: pid || null, responsable_nombre: null }).eq('id', vid);
  if (error) volver(ruta, { error: errorTexto(error) });
  await sb.rpc('auditar', { p_accion: 'cambió responsable de vehículo', p_entidad: 'vehiculos', p_entidad_id: v!.patente, p_detalle: { responsable: p?.nombre ?? null } });
  volver(ruta, { ok: p ? `Ahora lo maneja ${p.nombre}.` : 'El vehículo quedó sin responsable.' });
}

/** Devuelve el vehículo a la rentadora (o lo vuelve a poner en uso). */
async function cambiarActivo(form: FormData) {
  'use server';
  const vid = Number(form.get('vehiculo'));
  const ruta = `/vehiculos/${vid}`;
  await permiso(ruta);
  const activo = form.get('activo') === '1';
  const sb = await supabaseServer();
  const { data: v } = await sb.from('vehiculos').select('patente').eq('id', vid).maybeSingle();
  if (!v) volver('/vehiculos', { error: 'Ese vehículo ya no existe.' });
  const { error } = await sb.from('vehiculos').update(activo ? { activo: true, estado: 'operativo' } : { activo: false, cuadrilla_id: null, asignado_desde: null, responsable_id: null, responsable_nombre: null }).eq('id', vid);
  if (error) volver(ruta, { error: errorTexto(error) });
  await sb.rpc('auditar', { p_accion: activo ? 'reactivó vehículo' : 'devolvió vehículo', p_entidad: 'vehiculos', p_entidad_id: v!.patente, p_detalle: {} });
  volver(activo ? ruta : '/vehiculos', { ok: activo ? `${verPatente(v!.patente)} vuelve a estar en uso.` : `${verPatente(v!.patente)} quedó como devuelto a la rentadora.` });
}

export default async function Vehiculo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const vid = Number(id);
  if (!Number.isInteger(vid)) notFound();
  const perfil = await getPerfil();
  const puede = tiene(perfil, 'administracion', 'deposito');
  const sb = await supabaseServer();
  const { data: v } = await sb.from('vehiculos').select('*').eq('id', vid).maybeSingle();
  if (!v) notFound();
  const [{ data: nRaw }, { data: cuadrillas }, { data: gente }, { data: docs }] = await Promise.all([
    sb.from('vehiculo_novedades').select('id,tipo,fecha,cuadrilla_id,conductor_id,descripcion,cerrada,cerrada_en').eq('vehiculo_id', vid).order('fecha', { ascending: false }).order('id', { ascending: false }),
    sb.from('cuadrillas').select('id,nombre'),
    sb.from('personal').select('id,nombre,cargo,cuadrilla_id'),
    sb.from('v_doc_estado').select('personal_id,tipo,condicion'),
  ]);
  const novedades = (nRaw ?? []) as Novedad[];
  const nombreCuadrilla = new Map((cuadrillas ?? []).map((c) => [c.id, c.nombre]));
  const nombrePersona = new Map((gente ?? []).map((p) => [p.id, p.nombre]));
  const habilitados = conLicenciaVigente((docs ?? []) as { personal_id: string; tipo: string; condicion: string }[]);
  const equipo = (gente ?? []).filter((p) => v.cuadrilla_id && p.cuadrilla_id === v.cuadrilla_id);
  const abiertas = novedades.filter((n) => !n.cerrada).length;
  const estado = ESTADOS_VEHICULO[v.estado] ?? { label: v.estado, tono: 'neutral' };
  const responsable = v.responsable_id ? (gente ?? []).find((p) => p.id === v.responsable_id) : undefined;
  const responsableOk = !!responsable && responsable.cuadrilla_id === v.cuadrilla_id;

  return (
    <>
      <div className="muted small" style={{ marginBottom: 8 }}><Link href="/vehiculos">← Vehículos</Link></div>
      <PageHead eyebrow={v.activo ? 'Vehículo' : 'Vehículo · devuelto'} title={<span className="inline" style={{ gap: 12 }}><span className="veh-chapa veh-chapa--lg">{verPatente(v.patente)}</span>{v.descripcion ?? ''}</span>}
        sub={`${v.rentadora ? `Alquilado a ${v.rentadora}` : 'Rentadora sin cargar'} · ${v.cuadrilla_id ? `${nombreCuadrilla.get(v.cuadrilla_id)} desde ${fecha(v.asignado_desde)}` : 'Sin cuadrilla'}${responsableOk ? ` · Lo maneja ${responsable!.nombre}` : ''}`}>
        <Badge tono={estado.tono}>{estado.label}</Badge>
      </PageHead>
      <Flash ok={q.ok} error={q.error} />

      <div className="row">
        <div className="grow stack">
          <section className="et-card" style={{ padding: 0 }}>
            <div className="et-card__head" style={{ padding: 16, marginBottom: 0 }}><h2 className="et-card__title">Taller y siniestros</h2>{abiertas > 0 && <Badge tono="warn">{abiertas} abierta{abiertas > 1 ? 's' : ''}</Badge>}</div>
            <div className="et-table-wrap" style={{ border: 0, borderTop: '1px solid var(--border)' }}>
              <table className="et-table">
                <thead><tr><th>Fecha</th><th>Tipo</th><th>Cuadrilla</th><th>Manejaba</th><th>Qué pasó</th><th>Estado</th></tr></thead>
                <tbody>
                  {novedades.map((n) => (
                    <tr key={n.id}>
                      <td>{fecha(n.fecha)}</td>
                      <td><Badge tono={n.tipo === 'siniestro' ? 'crit' : n.tipo === 'taller' ? 'warn' : 'neutral'}>{TIPOS_NOVEDAD[n.tipo] ?? n.tipo}</Badge></td>
                      <td>{n.cuadrilla_id ? nombreCuadrilla.get(n.cuadrilla_id) : '—'}</td>
                      <td>{n.conductor_id ? <Link href={`/documentacion/${n.conductor_id}`}>{nombrePersona.get(n.conductor_id) ?? '—'}</Link> : '—'}</td>
                      <td style={{ whiteSpace: 'normal', minWidth: 160 }}>{n.descripcion}</td>
                      <td>{n.cerrada ? <span className="muted small">Cerrada {fecha(n.cerrada_en)}</span> : puede ? (
                        <form action={cerrarNovedad}><input type="hidden" name="vehiculo" value={vid} /><input type="hidden" name="novedad" value={n.id} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Cerrar</button></form>
                      ) : <Badge tono="warn">Abierta</Badge>}</td>
                    </tr>
                  ))}
                  {!novedades.length && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 16 }}>Sin novedades cargadas.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="side stack">
          {puede && v.activo && (
            <form action={cargarNovedad} className="et-card stack" style={{ gap: 12 }}>
              <h2 className="et-card__title">Cargar novedad</h2>
              <input type="hidden" name="vehiculo" value={vid} />
              <div className="inline" style={{ gap: 8, flexWrap: 'nowrap' }}>
                <label className="et-field" style={{ flex: 1 }}><span className="et-field__label">Tipo</span>
                  <select className="et-select" name="tipo" defaultValue="taller">{Object.entries(TIPOS_NOVEDAD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label className="et-field" style={{ flex: 1 }}><span className="et-field__label">Fecha</span>
                  <input className="et-input" type="date" name="fecha" defaultValue={hoy()} /></label>
              </div>
              <label className="et-field"><span className="et-field__label">Quién manejaba</span>
                <select className="et-select" name="conductor" defaultValue={responsableOk ? responsable!.id : ''}>
                  <option value="">No corresponde / no se sabe</option>
                  {equipo.length > 0 && <optgroup label={nombreCuadrilla.get(v.cuadrilla_id!) ?? 'Cuadrilla'}>{equipo.map((p) => <option key={p.id} value={p.id}>{p.nombre}{habilitados.has(p.id) ? '' : ' (sin licencia vigente)'}</option>)}</optgroup>}
                </select></label>
              <label className="et-field"><span className="et-field__label">Qué pasó</span>
                <textarea className="et-input" name="descripcion" required rows={3} placeholder="Ej.: cambio de pastillas de freno; choque leve en Av. Mitre, sin heridos…" style={{ height: 'auto', padding: 8 }} /></label>
              <div className="muted small">Un ingreso a taller pasa el vehículo a “En taller” y vuelve a “Operativo” al cerrarlo. Taller y siniestros quedan abiertos hasta que los cerrás.</div>
              <button className="et-btn et-btn--primary" type="submit">Cargar</button>
            </form>
          )}

          <section className="et-card stack" style={{ gap: 10 }}>
            <h2 className="et-card__title">Quién lo maneja</h2>
            {!v.cuadrilla_id ? <div className="muted small">No está asignado a ninguna cuadrilla.</div> : (
              <>
                {responsableOk ? (
                  <div className="inline" style={{ justifyContent: 'space-between' }}>
                    <span><Link href={`/documentacion/${responsable!.id}`}><b>{responsable!.nombre}</b></Link><span className="muted small"> · {responsable!.cargo}</span></span>
                    {habilitados.has(responsable!.id) ? <Badge tono="ok">Licencia vigente</Badge> : <Badge tono="crit">Sin licencia vigente</Badge>}
                  </div>
                ) : <div className="small" style={{ color: 'var(--status-warn)', fontWeight: 600 }}>{responsable ? `${responsable.nombre} ya no está en la cuadrilla.` : 'Todavía no tiene responsable.'}</div>}
                {puede && v.activo && (
                  <form action={cambiarResponsable} className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <input type="hidden" name="vehiculo" value={vid} />
                    <select className="et-select" name="responsable" defaultValue={responsableOk ? responsable!.id : ''} style={{ height: 32, flex: 1, minWidth: 0 }} aria-label="Responsable">
                      <option value="">— Sin responsable</option>
                      {equipo.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.cargo === 'T. Leader' ? 'TL' : p.cargo}{habilitados.has(p.id) ? '' : ' (sin licencia)'}</option>)}
                    </select>
                    <button className="et-btn et-btn--secondary et-btn--sm" type="submit">Cambiar</button>
                  </form>
                )}
                <div className="muted small">Con licencia vigente en {nombreCuadrilla.get(v.cuadrilla_id)}: {equipo.filter((p) => habilitados.has(p.id)).map((p) => p.nombre).join(', ') || 'nadie'}.</div>
              </>
            )}
          </section>

          {puede && (
            <form action={cambiarActivo} className="et-card stack" style={{ gap: 8 }}>
              <input type="hidden" name="vehiculo" value={vid} />
              <input type="hidden" name="activo" value={v.activo ? '0' : '1'} />
              <div className="muted small">{v.activo ? 'Si el vehículo se devolvió a la rentadora, sacalo de la flota. El historial se conserva.' : 'Este vehículo figura como devuelto a la rentadora.'}</div>
              <button className="et-btn et-btn--ghost et-btn--sm" type="submit" style={{ alignSelf: 'flex-start' }}>{v.activo ? 'Devolver a la rentadora' : 'Volver a ponerlo en uso'}</button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
