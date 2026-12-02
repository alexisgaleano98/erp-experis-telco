import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPerfil, tiene, type Rol } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { CONDICION_DOC, diasTexto, fecha, fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { notificarDocumento } from '@/lib/notify';
import { Badge, Flash } from '@/components/ui';

const fechaONull = (v: FormDataEntryValue | null) => (v && String(v).trim() ? String(v) : null);

async function validar(form: FormData) {
  'use server';
  const doc = Number(form.get('doc'));
  const pid = String(form.get('pid'));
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
  const archivo = form.get('archivo') as File | null;
  const sb = await supabaseServer();
  let path: string | null = null;
  if (archivo && archivo.size > 0) {
    const ext = (archivo.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
    path = `${pid}/${tipo}-${Date.now()}.${ext}`;
    const { error: e1 } = await sb.storage.from('documentos').upload(path, archivo, { contentType: archivo.type || undefined });
    if (e1) volver(`/documentacion/${pid}`, { error: 'No se pudo subir el archivo: ' + errorTexto(e1) });
  }
  const { error } = await sb.rpc('cargar_documento', { p_personal: pid, p_tipo: tipo, p_emitido: fechaONull(form.get('emitido')), p_vence: fechaONull(form.get('vence')), p_archivo: path, p_observacion: String(form.get('obs') || '') || null });
  if (error) volver(`/documentacion/${pid}`, { error: errorTexto(error) });
  volver(`/documentacion/${pid}`, { ok: 'Documento cargado.' });
}

function sumarMeses(iso: string, meses: number) {
  const d = new Date(iso + 'T12:00:00');
  d.setMonth(d.getMonth() + meses);
  return d.toISOString().slice(0, 10);
}

type Estado = { tipo_id: number; tipo: string; orden: number; vence: string | null; emitido: string | null; dias: number | null; condicion: string; archivo_path: string | null; rol_validador: Rol; bloquea: boolean };
type Doc = { id: number; tipo_id: number; estado: string; origen: string; emitido: string | null; vence: string | null; archivo_path: string | null; observacion: string | null; creado_en: string; validado_en: string | null; tipos_documento: { nombre: string; vigencia_meses: number | null; rol_validador: Rol } };

export default async function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const perfil = await getPerfil();
  const { id } = await params;
  const q = await searchParams;
  const sb = await supabaseServer();
  const [{ data: p }, { data: estados }, { data: docs }] = await Promise.all([
    sb.from('personal').select('*,cuadrillas(nombre)').eq('id', id).maybeSingle(),
    sb.from('v_doc_estado').select('*').eq('personal_id', id).order('orden'),
    sb.from('documentos').select('*,tipos_documento(nombre,vigencia_meses,rol_validador)').eq('personal_id', id).order('creado_en', { ascending: false }),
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
                <thead><tr><th>Documento</th><th>Vencimiento</th><th>Estado</th><th>Archivo</th></tr></thead>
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
                      </tr>
                    );
                  })}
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
            <form action={cargar} className="et-card stack" style={{ gap: 12 }}>
              <input type="hidden" name="pid" value={id} />
              <div className="et-eyebrow">Cargar documento</div>
              <label className="et-field"><span className="et-field__label">Tipo</span><select className="et-select" name="tipo">{tiposCargables.map((e) => <option key={e.tipo_id} value={e.tipo_id}>{e.tipo}</option>)}</select></label>
              <div className="inline">
                <label className="et-field" style={{ flex: 1 }}><span className="et-field__label">Emisión</span><input className="et-input" type="date" name="emitido" /></label>
                <label className="et-field" style={{ flex: 1 }}><span className="et-field__label">Vence</span><input className="et-input" type="date" name="vence" /></label>
              </div>
              <label className="et-field"><span className="et-field__label">Archivo (foto o PDF)</span><input type="file" name="archivo" accept="image/*,application/pdf" /></label>
              <label className="et-field"><span className="et-field__label">Observación</span><input className="et-input" name="obs" /></label>
              <button className="et-btn et-btn--secondary" type="submit">Guardar documento</button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
