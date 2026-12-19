import Link from 'next/link';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Flash, PageHead } from '@/components/ui';
import { esEstructura } from '@/lib/personal';
import { coincidencia, conLicenciaVigente, esLicencia, normalizarPatente, verPatente } from '@/lib/vehiculos';
import { fecha } from '@/lib/format';
import { VehiculoPersona, type CuadrillaVeh, type PersonaVeh } from '@/components/VehiculoPersona';

type Vehiculo = { id: number; patente: string; descripcion: string | null; rentadora: string | null; cuadrilla_id: number | null; asignado_desde: string | null; estado: string; activo: boolean; responsable_id: string | null; responsable_nombre: string | null };
type Cuadrilla = { id: number; nombre: string; activa: boolean; proyecto_id: number | null };
type Persona = { id: string; nombre: string; cargo: string; cuadrilla_id: number | null };

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());

/** Guarda (o agrega) un vehículo. Si la cuadrilla elegida ya tenía otro, ese queda sin cuadrilla. */
async function guardar(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion', 'deposito')) volver('/vehiculos', { error: 'No tenés permiso para editar vehículos.' });
  const id = Number(form.get('id') || 0) || null;
  const patente = normalizarPatente(String(form.get('patente') || ''));
  if (!patente) volver('/vehiculos', { error: `La patente “${String(form.get('patente') || '').trim()}” no parece válida (ej. AE 123 KD o ABC 123).` });
  let cuadrilla = form.get('cuadrilla') ? Number(form.get('cuadrilla')) : null;
  const nombre = String(form.get('responsable_nombre') || '').trim().replace(/\s+/g, ' ');
  const sb = await supabaseServer();
  // Quién lo maneja: se escribe libre. Si coincide con alguien de Personal queda vinculado; si no, se guarda el nombre.
  let responsable: string | null = null;
  if (nombre) {
    const { data: gente } = await sb.from('personal').select('id,nombre,cargo,cuadrilla_id').eq('activo', true);
    const lista = (gente ?? []).map((p) => ({ ...p, licencia: false }));
    const elegido = String(form.get('responsable') || '');
    const p = lista.find((x) => x.id === elegido && coincidencia(nombre, [x])) ?? coincidencia(nombre, lista);
    if (p) {
      responsable = p.id;
      if (!cuadrilla && p.cuadrilla_id) cuadrilla = p.cuadrilla_id;
    }
  }

  const { data: antes } = id ? await sb.from('vehiculos').select('cuadrilla_id,asignado_desde').eq('id', id).maybeSingle() : { data: null };
  const cambiaCuadrilla = (antes?.cuadrilla_id ?? null) !== cuadrilla;
  let aviso = '';
  if (cuadrilla && cambiaCuadrilla) {
    const { data: otro } = await sb.from('vehiculos').select('id,patente').eq('cuadrilla_id', cuadrilla).neq('id', id ?? -1).maybeSingle();
    if (otro) {
      await sb.from('vehiculos').update({ cuadrilla_id: null, asignado_desde: null }).eq('id', otro.id);
      await sb.rpc('auditar', { p_accion: 'desasignó vehículo', p_entidad: 'vehiculos', p_entidad_id: otro.patente, p_detalle: { cuadrilla_id: cuadrilla } });
      aviso = ` La ${verPatente(otro.patente)} quedó sin cuadrilla.`;
    }
  }
  const datos = {
    patente, cuadrilla_id: cuadrilla, responsable_id: responsable, responsable_nombre: responsable ? null : nombre || null,
    descripcion: String(form.get('descripcion') || '').trim() || null,
    rentadora: String(form.get('rentadora') || '').trim() || null,
    asignado_desde: cuadrilla ? (cambiaCuadrilla ? hoy() : antes?.asignado_desde ?? hoy()) : null,
  };
  const { error } = id ? await sb.from('vehiculos').update(datos).eq('id', id) : await sb.from('vehiculos').insert(datos);
  if (error) volver('/vehiculos', { error: error.code === '23505' ? `La patente ${verPatente(patente)} ya está cargada.` : errorTexto(error) });
  await sb.rpc('auditar', { p_accion: id ? 'editó vehículo' : 'agregó vehículo', p_entidad: 'vehiculos', p_entidad_id: patente, p_detalle: { cuadrilla_id: cuadrilla, responsable: responsable ?? (nombre || null) } });
  volver('/vehiculos', { ok: (id ? `${verPatente(patente)} guardado.` : `${verPatente(patente)} agregado.`) + aviso });
}

export default async function Vehiculos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams;
  const perfil = await getPerfil();
  const puede = tiene(perfil, 'administracion', 'deposito');
  const sb = await supabaseServer();
  const [{ data: vRaw }, { data: cRaw }, { data: proyectos }, { data: gente }, { data: docs }, { data: abiertas }] = await Promise.all([
    sb.from('vehiculos').select('id,patente,descripcion,rentadora,cuadrilla_id,asignado_desde,estado,activo,responsable_id,responsable_nombre').order('activo', { ascending: false }).order('patente'),
    sb.from('cuadrillas').select('id,nombre,activa,proyecto_id').order('nombre'),
    sb.from('proyectos').select('id,nombre').order('orden').order('nombre'),
    sb.from('personal').select('id,nombre,cargo,cuadrilla_id').eq('activo', true),
    sb.from('v_doc_estado').select('personal_id,tipo,condicion'),
    sb.from('vehiculo_novedades').select('vehiculo_id').eq('cerrada', false),
  ]);
  const vehiculos = (vRaw ?? []) as Vehiculo[];
  const activos = vehiculos.filter((v) => v.activo);
  const devueltos = vehiculos.filter((v) => !v.activo);
  const cuadrillas = (cRaw ?? []) as Cuadrilla[];
  const nombreCuadrilla = new Map(cuadrillas.map((c) => [c.id, c.nombre]));
  const personas = (gente ?? []) as Persona[];
  const docsLista = (docs ?? []) as { personal_id: string; tipo: string; condicion: string }[];
  const hayTipoLicencia = docsLista.some((d) => esLicencia(d.tipo));
  const habilitados = conLicenciaVigente(docsLista);
  const abiertasDe = new Map<number, number>();
  for (const a of abiertas ?? []) abiertasDe.set(a.vehiculo_id, (abiertasDe.get(a.vehiculo_id) ?? 0) + 1);

  const miembros = (cid: number) => personas.filter((p) => p.cuadrilla_id === cid);
  const conductores = (cid: number | null) => (cid ? miembros(cid).filter((p) => habilitados.has(p.id)) : []);
  const cuadrillasActivas = cuadrillas.filter((c) => c.activa && miembros(c.id).length > 0);
  const sinConductor = hayTipoLicencia ? cuadrillasActivas.filter((c) => conductores(c.id).length === 0) : [];
  const conVehiculo = new Set(activos.map((v) => v.cuadrilla_id).filter(Boolean));
  const sinVehiculo = cuadrillasActivas.filter((c) => !conVehiculo.has(c.id));
  const persona = new Map(personas.map((p) => [p.id, p]));
  /** Problema con quien maneja el vehículo (null si está todo bien). */
  const problemaResponsable = (v: Vehiculo): { tono: 'crit' | 'warn'; texto: string } | null => {
    const r = v.responsable_id ? persona.get(v.responsable_id) : undefined;
    if (!r && v.responsable_nombre) return { tono: 'warn', texto: `${v.responsable_nombre} no está en Personal` };
    if (!r) return v.cuadrilla_id ? { tono: 'warn', texto: 'Sin responsable' } : null;
    if (hayTipoLicencia && !habilitados.has(r.id)) return { tono: 'crit', texto: 'Sin licencia vigente' };
    // Alguien de Depósito u Oficina puede tener un vehículo sin estar en una cuadrilla.
    if (v.cuadrilla_id && r.cuadrilla_id !== v.cuadrilla_id && !esEstructura(r.cargo)) return { tono: 'warn', texto: `${r.nombre} ya no está en ${nombreCuadrilla.get(v.cuadrilla_id)}` };
    return null;
  };
  const conProblema = activos.map((v) => ({ v, pr: problemaResponsable(v) })).filter((x) => x.pr);

  // Datos para escribir quién maneja y completar la cuadrilla sola.
  const vehiculoDeCuadrilla = new Map(activos.filter((v) => v.cuadrilla_id).map((v) => [v.cuadrilla_id!, v]));
  const cuadrillasPara = (actual: number | null): CuadrillaVeh[] =>
    cuadrillas.filter((c) => c.activa || c.id === actual).map((c) => ({ id: c.id, nombre: c.nombre, vehiculo: vehiculoDeCuadrilla.has(c.id) ? verPatente(vehiculoDeCuadrilla.get(c.id)!.patente) : null, vehiculoId: vehiculoDeCuadrilla.get(c.id)?.id ?? null }));
  const personasVeh: PersonaVeh[] = personas.map((p) => ({ id: p.id, nombre: p.nombre, cargo: p.cargo, cuadrilla_id: p.cuadrilla_id, licencia: habilitados.has(p.id) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const nombreResponsable = (v: Vehiculo) => (v.responsable_id ? persona.get(v.responsable_id)?.nombre : null) ?? v.responsable_nombre ?? '';

  const botonHistorial = (v: Vehiculo) => (
    <Link className="et-btn et-btn--ghost et-btn--sm" href={`/vehiculos/${v.id}`} title={abiertasDe.get(v.id) ? `${abiertasDe.get(v.id)} novedad(es) abierta(s)` : undefined}>
      Historial{abiertasDe.get(v.id) ? <span className="et-nav__count" style={{ marginLeft: 4, background: 'var(--status-warn)' }}>{abiertasDe.get(v.id)}</span> : null}
    </Link>
  );

  /** Celda "Maneja" (solo lectura): el responsable y si puede manejar. */
  const celdaResponsable = (v: Vehiculo) => {
    const pr = problemaResponsable(v);
    const n = nombreResponsable(v);
    return (
      <>
        <span style={{ fontWeight: 600 }}>{n || '—'}</span>
        {(n || v.cuadrilla_id) && <div className="small" style={{ color: pr ? `var(--status-${pr.tono})` : 'var(--status-ok)', fontWeight: pr ? 600 : 400 }}>{pr ? pr.texto : hayTipoLicencia ? 'Licencia vigente' : ''}</div>}
      </>
    );
  };

  return (
    <>
      <PageHead eyebrow="Flota" title="Vehículos" sub="Cargá la patente, la marca y modelo, y quién lo maneja: si está en Personal, la cuadrilla se completa sola." />
      <Flash ok={q.ok} error={q.error} />

      <div className="grid-kpi" style={{ marginTop: 16 }}>
        <div className="et-kpi"><div className="et-kpi__label">Vehículos en uso</div><div className="et-kpi__value">{activos.length}</div><div className="et-kpi__foot">{activos.filter((v) => v.cuadrilla_id).length} asignados a cuadrillas</div></div>
        <div className={`et-kpi ${sinVehiculo.length ? 'et-kpi--warn' : ''}`}><div className="et-kpi__label">Cuadrillas sin vehículo</div><div className="et-kpi__value">{sinVehiculo.length}</div><div className="et-kpi__foot">De {cuadrillasActivas.length} con gente</div></div>
        <div className={`et-kpi ${conProblema.length ? 'et-kpi--crit' : 'et-kpi--ok'}`}><div className="et-kpi__label">Responsable con problemas</div><div className="et-kpi__value" style={conProblema.length ? { color: 'var(--status-crit)' } : undefined}>{conProblema.length}</div><div className="et-kpi__foot">Sin responsable, no está en Personal, sin licencia o cambió de cuadrilla</div></div>
      </div>

      {sinConductor.length > 0 && (
        <div className="et-alert et-alert--crit" style={{ marginTop: 16 }}><div>
          <div className="et-alert__title">{sinConductor.length === 1 ? `${sinConductor[0].nombre} no tiene a nadie con licencia de conducir vigente` : `${sinConductor.length} cuadrillas no tienen a nadie con licencia de conducir vigente`}</div>
          <div className="et-alert__body">{sinConductor.length > 1 && <>{sinConductor.map((c, i) => <span key={c.id}>{i ? ' · ' : ''}<Link href={`/documentacion?c=${c.id}`}>{c.nombre}</Link></span>)}. </>}<Link href={`/documentacion?c=${sinConductor[0].id}`}>Revisá la documentación</Link>: sin un conductor habilitado la cuadrilla no debería salir con el vehículo.</div>
        </div></div>
      )}
      {conProblema.length > 0 && (
        <div className={`et-alert et-alert--${conProblema.some((x) => x.pr!.tono === 'crit') ? 'crit' : 'warn'}`} style={{ marginTop: 16 }}><div>
          <div className="et-alert__title">Revisá quién maneja {conProblema.length === 1 ? 'este vehículo' : `estos ${conProblema.length} vehículos`}</div>
          <div className="et-alert__body">{conProblema.map(({ v, pr }, i) => <span key={v.id}>{i ? ' · ' : ''}<b>{verPatente(v.patente)}</b> {v.cuadrilla_id ? `(${nombreCuadrilla.get(v.cuadrilla_id)})` : ''}: {pr!.tono === 'crit' ? `${persona.get(v.responsable_id!)?.nombre} no tiene la licencia vigente` : pr!.texto === 'Sin responsable' ? 'no tiene responsable' : pr!.texto}</span>)}</div>
        </div></div>
      )}
      {!hayTipoLicencia && (
        <div className="et-alert et-alert--info" style={{ marginTop: 16 }}><div>
          <div className="et-alert__title">No encontré la licencia de conducir en la documentación</div>
          <div className="et-alert__body">Para controlar quién puede manejar, tiene que existir un tipo de documento llamado “Licencia de conducir” en <Link href="/configuracion">Configuración</Link>.</div>
        </div></div>
      )}
      {sinVehiculo.length > 0 && (
        <div className="et-alert et-alert--warn" style={{ marginTop: 16 }}><div>
          <div className="et-alert__title">Cuadrillas sin vehículo asignado</div>
          <div className="et-alert__body">{sinVehiculo.map((c) => c.nombre).join(' · ')}</div>
        </div></div>
      )}

      <div className="et-table-wrap" style={{ marginTop: 16 }}>
        <table className="et-table">
          <thead><tr><th>Patente</th><th>Marca y modelo · rentadora</th><th>Maneja (responsable)</th><th>Cuadrilla</th><th></th></tr></thead>
          <tbody>
            {activos.map((v) => puede ? (
              <tr key={v.id}>
                <td><input form={`v-${v.id}`} className="et-input veh-pat" name="patente" required defaultValue={verPatente(v.patente)} aria-label="Patente" /></td>
                <td><input form={`v-${v.id}`} className="et-input" name="descripcion" defaultValue={v.descripcion ?? ''} placeholder="Marca y modelo" style={{ height: 30, width: 150, display: 'block' }} aria-label="Vehículo" /><input form={`v-${v.id}`} className="et-input" name="rentadora" defaultValue={v.rentadora ?? ''} placeholder="Rentadora" style={{ height: 26, width: 150, marginTop: 4, fontSize: 12, display: 'block' }} aria-label="Rentadora" /></td>
                <VehiculoPersona form={`v-${v.id}`} vehiculoId={v.id} personas={personasVeh} cuadrillas={cuadrillasPara(v.cuadrilla_id)} nombreInicial={nombreResponsable(v)} cuadrillaInicial={v.cuadrilla_id} desde={v.asignado_desde ? fecha(v.asignado_desde) : null} controlaLicencias={hayTipoLicencia} />
                <td><div className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}><form id={`v-${v.id}`} action={guardar}><input type="hidden" name="id" value={v.id} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button></form>{botonHistorial(v)}</div></td>
              </tr>
            ) : (
              <tr key={v.id}>
                <td><span className="veh-chapa">{verPatente(v.patente)}</span></td>
                <td>{v.descripcion ?? '—'}<div className="muted small">{v.rentadora ?? ''}</div></td>
                <td style={{ whiteSpace: 'normal', minWidth: 150 }}>{celdaResponsable(v)}</td>
                <td style={{ fontWeight: 600 }}>{v.cuadrilla_id ? nombreCuadrilla.get(v.cuadrilla_id) : '—'}{v.asignado_desde && <div className="muted small" style={{ fontWeight: 400 }}>desde {fecha(v.asignado_desde)}</div>}</td>
                <td>{botonHistorial(v)}</td>
              </tr>
            ))}
            {activos.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 16 }}>Todavía no hay vehículos cargados.{puede ? ' Agregá el primero en la fila de abajo.' : ''}</td></tr>}
            {puede && (
              <tr style={{ background: 'var(--surface-page)' }}>
                <td><input form="nuevo" className="et-input veh-pat" name="patente" required placeholder="AE 123 KD" aria-label="Patente" /></td>
                <td><input form="nuevo" className="et-input" name="descripcion" placeholder="Marca y modelo" style={{ height: 30, width: 150, display: 'block' }} aria-label="Vehículo" /><input form="nuevo" className="et-input" name="rentadora" placeholder="Rentadora" style={{ height: 26, width: 150, marginTop: 4, fontSize: 12, display: 'block' }} aria-label="Rentadora" /></td>
                <VehiculoPersona form="nuevo" vehiculoId={null} personas={personasVeh} cuadrillas={cuadrillasPara(null)} nombreInicial="" cuadrillaInicial={null} desde={null} controlaLicencias={hayTipoLicencia} />
                <td><form id="nuevo" action={guardar}><button className="et-btn et-btn--primary et-btn--sm" type="submit">Agregar</button></form></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {devueltos.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary className="muted small" style={{ cursor: 'pointer' }}>Devueltos a la rentadora ({devueltos.length})</summary>
          <div className="inline" style={{ marginTop: 8 }}>
            {devueltos.map((v) => <Link key={v.id} href={`/vehiculos/${v.id}`} className="et-btn et-btn--ghost et-btn--sm">{verPatente(v.patente)}{v.descripcion ? ` · ${v.descripcion}` : ''}</Link>)}
          </div>
        </details>
      )}
    </>
  );
}
