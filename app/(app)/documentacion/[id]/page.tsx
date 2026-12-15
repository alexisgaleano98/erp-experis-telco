import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPerfil, tiene, type Rol } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { CONDICION_DOC, diasTexto, fecha, fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { notificarDocumento } from '@/lib/notify';
import { Badge, Flash } from '@/components/ui';
import { CargarDocumentoForm } from '@/components/CargarDocumentoForm';

const fechaONull = (v: FormDataEntryValue | null) => (v && String(v).trim() ? String(v) : null);

async function validar(form: FormData) {
  'use server';
  const doc = Number(form.get('doc'));
  const pid = String(form.get('pid'));
  if (!fechaONull(form.get('vence'))) volver(`/documentacion/${pid}`, { error: 'Falta la fecha de vencimiento: no se validó.' });
  const sb = await supabaseServer();
  const { error } = await sb.rpc('validar_documento', { p_doc: doc, p_emitido: fechaONull(form.get('emitido')), p_vence: fechaONull(form.get('vence')), p_observacion: String(form.get('obs') || '') || null });
  if (error) volver(`/documentacion/${pid}`, { error: errorTexto(error) });
  await notificarDocumento(doc, true);
  volver(`/documentacion/${pid}`, { ok: 'Validado. Le confirmamos por WhatsApp.' });
}

async function rechazar(form: FormData) {
  'use server';
  const doc = Number(form.get('doc'));
  const pid = String(form.get('pid'));
  const motivo = String(form.get('motivo') || '').trim() || 'La foto no se lee bien';
  const sb = await supabaseServer();
  const { error } = await sb.rpc('rechazar_documento', { p_doc: doc, p_motivo: motivo });
  if (error) volver(`/documentacion/${pid}`, { error: errorTexto(error) });
  await notificarDocumento(doc, false, motivo);
  volver(`/documentacion/${pid}`, { ok: 'Rechazado. Le pedimos una foto nueva por WhatsApp.' });
}

async function cargar(form: FormData) {
  'use server';
  const pid = String(form.get('pid'));
  const tipo = Number(form.get('tipo'));
  const vence = fechaONull(form.get('vence'));
  if (!vence) volver(`/documentacion/${pid}`, { error: 'Falta la fecha de vencimiento: el documento no se guardó.' });
  const sb = await supabaseServer();
  // El archivo ya lo subió el navegador directo a Supabase; acá solo llega su ubicación.
  const recibido = String(form.get('archivo_path') || '').trim();
  const path = recibido && recibido.startsWith(`${pid}/`) && !recibido.includes('..') ? recibido : null;
  const { error } = await sb.rpc('cargar_documento', { p_personal: pid, p_tipo: tipo, p_emitido: fechaONull(form.get('emitido')), p_vence: vence, p_archivo: path, p_observacion: String(form.get('obs') || '') || null });
  if (error) volver(`/documentacion/${pid}`, { error: errorTexto(error) });
  volver(`/documentacion/${pid}`, { ok: 'Documento cargado.' });
}

/** Marca un documento como "No aplica" para esta persona (ej.: no maneja → sin licencia de conducir). */
async function marcarNA(form: FormData) {
  'use server';
  const pid = String(form.get('pid'));
  const tipo = Number(form.get('tipo'));
  const nombre = String(form.get('tipo_nombre') || 'documento');
  const sb = await supabaseServer();
  const { error } = await sb.from('documentos_no_aplica').insert({ personal_id: pid, tipo_id: tipo, motivo: String(form.get('motivo') || '').trim() || null });
  if (error && error.code !== '23505') volver(`/documentacion/${pid}`, { error: error.code === '42501' ? 'No tenés permiso para marcar ese documento como N/A.' : errorTexto(error) });
  const { data: p } = await sb.from('personal').select('nombre').eq('id', pid).maybeSingle();
  await sb.rpc('auditar', { p_accion: 'marcó N/A', p_entidad: 'documentación', p_entidad_id: `${p?.nombre ?? pid} · ${nombre}`, p_detalle: {} });
  volver(`/documentacion/${pid}`, { ok: `${nombre}: marcado como N/A. Ya no se le exige ni bloquea.` });
}

async function quitarNA(form: FormData) {
  'use server';
  const pid = String(form.get('pid'));
  const tipo = Number(form.get('tipo'));
  const nombre = String(form.get('tipo_nombre') || 'documento');
  const sb = await supabaseServer();
  const { error, count } = await sb.from('documentos_no_aplica').delete({ count: 'exact' }).eq('personal_id', pid).eq('tipo_id', tipo);
  if (error) volver(`/documentacion/${pid}`, { error: errorTexto(error) });
  if (!count) volver(`/documentacion/${pid}`, { error: 'No tenés permiso para quitar el N/A de ese documento.' });
  const { data: p } = await sb.from('personal').select('nombre').eq('id', pid).maybeSingle();
  await sb.rpc('auditar', { p_accion: 'quitó N/A', p_entidad: 'documentación', p_entidad_id: `${p?.nombre ?? pid} · ${nombre}`, p_detalle: {} });
  volver(`/documentacion/${pid}`, { ok: `${nombre}: se le vuelve a exigir.` });
}

function sumarMeses(iso: string, meses: number) {
  const d = new Date(iso + 'T12:00:00');
  d.setMonth(d.getMonth() + meses);
  return d.toISOString().slice(0, 10);
}

type Estado = { tipo_id: number; tipo: string; orden: number; vence: string | null; emitido: string | null; dias: number | null; condicion: string; archivo_path: string | null; rol_validador: Rol; bloquea: boolean };
type NA = { tipo_id: number; motivo: string | null; creado_en: string; tipos_documento: { nombre: string; rol_validador: Rol; orden: number; activo: boolean; aplica_a_cargos: string[] | null } };
type Doc = { id: number; tipo_id: number; estado: string; origen: string; emitido: string | null; vence: string | null; archivo_path: string | null; observacion: string | null; creado_en: string; validado_en: string | null; tipos_documento: { nombre: string; vigencia_meses: number | null; rol_validador: Rol } };

export default async function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const perfil = await getPerfil();
  const { id } = await params;
  const q = await searchParams;
  const sb = await supabaseServer();
  const [{ data: p }, { data: estados }, { data: docs }, { data: noAplica }] = await Promise.all([
    sb.from('personal').select('*,cuadrillas(nombre)').eq('id', id).maybeSingle(),
    sb.from('v_doc_estado').select('*').eq('personal_id', id).order('orden'),
    sb.from('documentos').select('*,tipos_documento(nombre,vigencia_meses,rol_validador)').eq('personal_id', id).order('creado_en', { ascending: false }),
    sb.from('documentos_no_aplica').select('tipo_id,motivo,creado_en,tipos_documento(nombre,rol_validador,orden,activo,aplica_a_cargos)').eq('personal_id', id),
  ]);
  if (!p) notFound();
  const est = (estados ?? []) as Estado[];
  const historial = (docs ?? []) as Doc[];
  const pendientes = historial.filter((d) => d.estado === 'pendiente_validacion');
  const url = async (path: string | null, bucket = 'documentos') => (path ? (await sb.storage.from(bucket).createSignedUrl(path, 3600)).data?.signedUrl : undefined);
  const links = new Map(await Promise.all(historial.map(async (d) => [d.id, await url(d.archivo_path)] as const)));
  const bloqueos = est.filter((e) => e.bloquea && (e.condicion === 'vencido' || e.condicion === 'sin_dato'));
  const hoy = new Date().toISOString().slice(0, 10);
  const tiposCargables = est.filter((e) => tiene(perfil, e.rol_validador));
  const puedeNA = (rol: Rol) => tiene(perfil, rol, 'administracion');
  // Solo los N/A de documentos que hoy se le exigirían por su cargo (si cambia de cargo, el resto no se muestra).
  const na = ((noAplica ?? []) as unknown as NA[])
    .filter((n) => n.tipos_documento?.activo && (!n.tipos_documento.aplica_a_cargos || n.tipos_documento.aplica_a_cargos.includes(p.cargo)))
    .sort((a, b) => a.tipos_documento.orden - b.tipos_documento.orden);

  return (
    <>
      <div><Link href="/documentacion" className="small" style={{ textDecoration: 'none' }}>← Documentación y vencimientos</Link></div>
      <div className="et-pagehead" style={{ flexWrap: 'wrap' }}>
        <div>
          <div className="et-eyebrow">{(p.cuadrillas as { nombre: string } | null)?.nombre ?? 'Sin cuadrilla'} · {p.cargo}</div>
          <div className="inline"><h1>{p.nombre}</h1>{bloqueos.length ? <Badge tono="crit">Bloqueado para campo</Badge> : <Badge tono="ok">Habilitado</Badge>}</div>
          <div className="muted small" style={{ marginTop: 4 }}>Legajo {p.legajo ?? '—'} · Ingreso {fecha(p.fecha_ingreso)} · WhatsApp {p.telefono_whatsapp ? `+${p.telefono_whatsapp}` : 'sin cargar'}</div>
        </div>
      </div>
      <Flash ok={q.ok} error={q.error} />
      {bloqueos.length > 0 && (
        <div className="et-alert et-alert--crit"><div><div className="et-alert__title">No se puede asignar a campo</div><div className="et-alert__body">{bloqueos.map((b) => `${b.tipo}: ${b.condicion === 'sin_dato' ? 'sin cargar' : diasTexto(b.dias, b.condicion).toLowerCase()}`).join(' · ')}</div></div></div>
      )}

      <div className="row">
        <div className="grow stack">
          <section className="et-card" style={{ padding: 0 }}>
            <div className="et-card__head" style={{ padding: 16, marginBottom: 0 }}><h2 className="et-card__title">Documentos</h2></div>
            <div className="et-table-wrap" style={{ border: 0 }}>
              <table className="et-table">
                <thead><tr><th>Documento</th><th>Vencimiento</th><th>Estado</th><th>Archivo</th><th></th></tr></thead>
                <tbody>
                  {est.map((e) => {
                    const c = CONDICION_DOC[e.condicion];
                    const vigente = historial.find((d) => d.tipo_id === e.tipo_id && d.estado === 'vigente');
                    return (
                      <tr key={e.tipo_id}>
                        <td style={{ fontWeight: 600 }}>{e.tipo}</td>
                        <td><div className={`et-expiry et-expiry--${c.tono}`}><span className="et-expiry__date">{e.vence ? fecha(e.vence) : '—'}</span><span className="et-expiry__left">{diasTexto(e.dias, e.condicion)}</span></div></td>
                        <td><Badge tono={c.tono}>{c.label}</Badge></td>
                        <td>{vigente && links.get(vigente.id) ? <a href={links.get(vigente.id)} target="_blank" rel="noreferrer">Ver archivo</a> : <span className="muted">—</span>}</td>
                        <td style={{ textAlign: 'right' }}>{puedeNA(e.rol_validador) && (
                          <form action={marcarNA}>
                            <input type="hidden" name="pid" value={id} /><input type="hidden" name="tipo" value={e.tipo_id} /><input type="hidden" name="tipo_nombre" value={e.tipo} />
                            <button className="et-btn et-btn--ghost et-btn--sm" type="submit" title="No corresponde para esta persona: deja de exigirse y no bloquea">Marcar N/A</button>
                          </form>
                        )}</td>
                      </tr>
                    );
                  })}
                  {na.map((n) => (
                    <tr key={`na-${n.tipo_id}`} style={{ opacity: 0.7 }}>
                      <td style={{ fontWeight: 600 }}>{n.tipos_documento.nombre}</td>
                      <td className="muted">—</td>
                      <td><Badge tono="neutral">N/A</Badge></td>
                      <td className="muted small">No corresponde · desde {fecha(n.creado_en)}</td>
                      <td style={{ textAlign: 'right' }}>{puedeNA(n.tipos_documento.rol_validador) && (
                        <form action={quitarNA}>
                          <input type="hidden" name="pid" value={id} /><input type="hidden" name="tipo" value={n.tipo_id} /><input type="hidden" name="tipo_nombre" value={n.tipos_documento.nombre} />
                          <button className="et-btn et-btn--ghost et-btn--sm" type="submit">Quitar N/A</button>
                        </form>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="et-card">
            <h2 className="et-card__title" style={{ marginBottom: 12 }}>Historial</h2>
            <div className="stack" style={{ gap: 8, fontSize: 13 }}>
              {historial.length === 0 && <span className="muted">Sin documentos cargados.</span>}
              {historial.map((d) => (
                <div key={d.id} style={{ display: 'grid', gridTemplateColumns: '96px 1fr auto', gap: 12 }}>
                  <span className="muted">{fechaHora(d.creado_en)}</span>
                  <span><b>{d.tipos_documento.nombre}</b> · {d.origen === 'whatsapp' ? 'por WhatsApp' : d.origen === 'importacion' ? 'importado' : 'web'}{d.vence ? ` · vence ${fecha(d.vence)}` : ''}{d.observacion ? ` · “${d.observacion}”` : ''}</span>
                  <Badge tono={d.estado === 'vigente' ? 'ok' : d.estado === 'pendiente_validacion' ? 'warn' : d.estado === 'rechazado' ? 'crit' : 'neutral'}>{d.estado.replace('_', ' ')}</Badge>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="side stack" id="pendientes">
          {pendientes.map((d) => {
            const puede = tiene(perfil, d.tipos_documento.rol_validador);
            const link = links.get(d.id);
            return (
              <div key={d.id} className="et-card stack" style={{ gap: 12 }}>
                <div><div className="et-eyebrow">Validar renovación</div><h2 className="et-card__title" style={{ marginTop: 4 }}>{d.tipos_documento.nombre} · recibido {fechaHora(d.creado_en)}</h2></div>
                {link ? (d.archivo_path?.endsWith('.pdf') ? <a href={link} target="_blank" rel="noreferrer">Abrir PDF</a> : <a href={link} target="_blank" rel="noreferrer"><img className="foto" src={link} alt={`Foto de ${d.tipos_documento.nombre}`} /></a>) : <span className="muted">Sin archivo</span>}
                {puede ? (
                  <>
                    <form action={validar} className="stack" style={{ gap: 12 }}>
                      <input type="hidden" name="doc" value={d.id} /><input type="hidden" name="pid" value={id} />
                      <label className="et-field"><span className="et-field__label">Fecha de emisión</span><input className="et-input" type="date" name="emitido" defaultValue={hoy} /></label>
                      <label className="et-field"><span className="et-field__label">Vence</span><input className="et-input" type="date" name="vence" required defaultValue={d.tipos_documento.vigencia_meses ? sumarMeses(hoy, d.tipos_documento.vigencia_meses) : ''} /><span className="et-field__help">Revisá la fecha que dice el documento.</span></label>
                      <label className="et-field"><span className="et-field__label">Observación</span><input className="et-input" name="obs" placeholder="Opcional" /></label>
                      <button className="et-btn et-btn--primary" type="submit" style={{ justifyContent: 'center' }}>Validar</button>
                    </form>
                    <form action={rechazar} className="inline">
                      <input type="hidden" name="doc" value={d.id} /><input type="hidden" name="pid" value={id} />
                      <input className="et-input" name="motivo" placeholder="Motivo del rechazo" style={{ flex: 1 }} aria-label="Motivo del rechazo" />
                      <button className="et-btn et-btn--danger" type="submit">Rechazar</button>
                    </form>
                  </>
                ) : <p className="muted small">Lo valida el rol {d.tipos_documento.rol_validador}.</p>}
              </div>
            );
          })}

          {tiposCargables.length > 0 && (
            <CargarDocumentoForm pid={id} tipos={tiposCargables.map((e) => ({ id: e.tipo_id, nombre: e.tipo }))} action={cargar} />
          )}
        </aside>
      </div>
    </>
  );
}
