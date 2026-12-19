import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { notificarSolicitud } from '@/lib/notify';
import { Badge, Empty, Flash, PageHead } from '@/components/ui';
import { SubirRemito } from '@/components/SubirRemito';

/** Paso 1: arma el remito con lo que está listo y lo abre para imprimir. Todavía no entrega nada. */
async function generarRemito(form: FormData) {
  'use server';
  const id = Number(form.get('id'));
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('generar_remito_entrega', { p_solicitud: id, p_retiro: String(form.get('retiro') || '').trim(), p_observacion: String(form.get('obs') || '') || null });
  if (error) volver('/deposito', { error: errorTexto(error) });
  redirect(`/remito/${data}`);
}

/** Paso 2: con el remito firmado subido se registra la entrega y se cierra la solicitud. */
async function cerrarRemito(form: FormData) {
  'use server';
  const remito = Number(form.get('remito'));
  const sb = await supabaseServer();
  const { data: r } = await sb.from('remitos_entrega').select('numero,solicitud_id').eq('id', remito).maybeSingle();
  const { data, error } = await sb.rpc('cerrar_remito_entrega', { p_remito: remito, p_archivo: String(form.get('archivo_path') || '') });
  if (error) volver('/deposito', { error: errorTexto(error) });
  if (r) await notificarSolicitud(r.solicitud_id);
  volver('/deposito', { ok: `Remito ${r?.numero ?? ''} subido. Entrega registrada${data === 'entregada' ? ' y solicitud cerrada' : ''}.` });
}

/** Anula un remito sin firmar (si se cargó mal), para generar otro. */
async function anularRemito(form: FormData) {
  'use server';
  const sb = await supabaseServer();
  const { error } = await sb.rpc('anular_remito_entrega', { p_remito: Number(form.get('remito')) });
  if (error) volver('/deposito', { error: errorTexto(error) });
  volver('/deposito', { ok: 'Remito anulado. Podés generar uno nuevo.' });
}

async function llego(form: FormData) {
  'use server';
  const item = Number(form.get('item'));
  const sol = Number(form.get('sol'));
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('registrar_llegada_compra', { p_item: item });
  if (error) volver('/deposito', { error: errorTexto(error) });
  if (data === 'lista_para_retirar') await notificarSolicitud(sol);
  volver('/deposito', { ok: data === 'lista_para_retirar' ? 'Llegó todo: avisamos al team leader que puede retirar.' : 'Llegada registrada.' });
}

type Sol = {
  id: number; numero: string; estado: string; resuelta_en: string | null; comentario_resolucion: string | null;
  personal: { nombre: string } | null; cuadrillas: { nombre: string } | null; resolvio: { nombre: string | null; email: string } | null;
  solicitud_items: { id: number; descripcion: string; talle: string | null; cantidad_autorizada: number | null; origen: string | null; listo: boolean; entregado: boolean; catalogo_items: { ubicacion: string | null } | null }[];
};

export default async function Deposito({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const perfil = await getPerfil();
  const q = await searchParams;
  const puede = tiene(perfil, 'deposito');
  const sb = await supabaseServer();
  const { data } = await sb
    .from('solicitudes')
    .select('id,numero,estado,resuelta_en,comentario_resolucion,personal:solicitante_id(nombre),cuadrillas(nombre),resolvio:resuelta_por(nombre,email),solicitud_items(id,descripcion,talle,cantidad_autorizada,origen,listo,entregado,catalogo_items(ubicacion))')
    .in('estado', ['lista_para_retirar', 'en_compra', 'pendiente'])
    .order('resuelta_en', { ascending: true });
  const sols = (data ?? []) as unknown as Sol[];
  const aut = (s: Sol) => s.solicitud_items.filter((i) => (i.cantidad_autorizada ?? 0) > 0);
  const paraEntregar = sols.filter((s) => s.estado !== 'pendiente' && aut(s).some((i) => i.listo && !i.entregado));
  const { data: rems } = paraEntregar.length
    ? await sb.from('remitos_entrega').select('id,numero,solicitud_id,retiro_nombre,creado_en').is('archivo_path', null).is('anulado_en', null).in('solicitud_id', paraEntregar.map((s) => s.id))
    : { data: [] };
  const remitoDe = new Map((rems ?? []).map((r) => [r.solicitud_id, r]));
  const enCompra = sols.flatMap((s) => (s.estado === 'en_compra' ? aut(s).filter((i) => !i.listo).map((i) => ({ s, i })) : []));
  const bloqueadas = sols.filter((s) => s.estado === 'pendiente');

  return (
    <>
      <PageHead eyebrow="Depósito" title="Entregas de EPP y herramientas" />
      <div className="et-alert et-alert--info"><div><div className="et-alert__title">Solo se entrega lo autorizado, y con remito firmado</div><div className="et-alert__body">1) Generá el remito y imprimilo. 2) Que lo firme quien retira. 3) Subí la foto o el escaneo: ahí se registra la entrega y se cierra la solicitud.</div></div></div>
      <Flash ok={q.ok} error={q.error} />
      <div className="row">
        <section className="grow stack">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Para entregar <span className="muted" style={{ fontWeight: 500 }}>· {paraEntregar.length}</span></h2>
          {paraEntregar.length === 0 && <Empty>No hay nada listo para retirar.</Empty>}
          {paraEntregar.map((s) => (
            <div key={s.id} className="et-card stack" style={{ padding: 16, gap: 12, borderTop: `3px solid var(--status-${remitoDe.has(s.id) ? 'warn' : 'ok'})` }}>
              <div className="inline" style={{ justifyContent: 'space-between' }}>
                <div><Link href={`/solicitudes/${s.id}`} className="et-code">{s.numero}</Link><div style={{ fontWeight: 600, fontSize: 15 }}>{s.cuadrillas?.nombre} · {s.personal?.nombre}</div></div>
                {remitoDe.has(s.id) ? <Badge tono="warn">Falta remito firmado</Badge> : <Badge tono="info">{s.estado === 'en_compra' ? 'Parte en compra' : 'Lista para retirar'}</Badge>}
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
                {aut(s).filter((i) => i.listo && !i.entregado).map((i) => <li key={i.id}>{i.descripcion}{i.talle ? ` · talle ${i.talle}` : ''} · <b>×{i.cantidad_autorizada}</b>{i.catalogo_items?.ubicacion ? <span className="muted"> · {i.catalogo_items.ubicacion}</span> : null}</li>)}
              </ul>
              <div className="muted small">Autorizó {s.resolvio?.nombre ?? s.resolvio?.email} · {fechaHora(s.resuelta_en)}{s.comentario_resolucion ? ` · “${s.comentario_resolucion}”` : ''}</div>
              {puede && (() => {
                const r = remitoDe.get(s.id);
                if (r) return (
                  <div className="stack" style={{ gap: 10, background: 'var(--status-warn-bg)', borderRadius: 10, padding: 12 }}>
                    <div style={{ fontSize: 14 }}>
                      <b>Remito <span className="et-code">{r.numero}</span></b> generado {fechaHora(r.creado_en)} · retira {r.retiro_nombre}.<br />
                      <span className="muted small">Imprimilo, que lo firme quien retira y subí la foto o el escaneo. Recién ahí se registra la entrega.</span>
                    </div>
                    <div className="inline" style={{ alignItems: 'flex-start' }}>
                      <Link href={`/remito/${r.id}`} className="et-btn et-btn--secondary" style={{ height: 44 }}>Imprimir remito</Link>
                      <SubirRemito remitoId={r.id} solicitudId={s.id} numero={r.numero} action={cerrarRemito} />
                      <form action={anularRemito}><input type="hidden" name="remito" value={r.id} /><button className="et-btn et-btn--ghost" type="submit" style={{ height: 44 }}>Anular remito</button></form>
                    </div>
                  </div>
                );
                return (
                  <form action={generarRemito} className="inline">
                    <input type="hidden" name="id" value={s.id} />
                    <label className="et-field" style={{ flex: 1, minWidth: 200 }}><span className="et-field__label">Quién retira</span><input className="et-input" name="retiro" required defaultValue={s.personal?.nombre ?? ''} style={{ height: 44 }} /></label>
                    <label className="et-field" style={{ flex: 1, minWidth: 200 }}><span className="et-field__label">Observación</span><input className="et-input" name="obs" style={{ height: 44 }} /></label>
                    <button className="et-btn et-btn--primary" type="submit" style={{ height: 44, alignSelf: 'flex-end' }}>Generar remito</button>
                  </form>
                );
              })()}
            </div>
          ))}
        </section>
        <aside className="side stack">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>En compra <span className="muted" style={{ fontWeight: 500 }}>· {enCompra.length}</span></h2>
          <div className="et-table-wrap"><table className="et-table"><tbody>
            {enCompra.length === 0 && <tr><td className="muted">Nada en compra.</td></tr>}
            {enCompra.map(({ s, i }) => (
              <tr key={i.id}><td className="is-code">{s.numero}</td><td>{i.descripcion} ×{i.cantidad_autorizada}</td>
                <td>{puede && <form action={llego}><input type="hidden" name="item" value={i.id} /><input type="hidden" name="sol" value={s.id} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Llegó</button></form>}</td></tr>
            ))}
          </tbody></table></div>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Bloqueadas: esperan autorización <span className="muted" style={{ fontWeight: 500 }}>· {bloqueadas.length}</span></h2>
          <div className="et-table-wrap"><table className="et-table"><tbody>
            {bloqueadas.length === 0 && <tr><td className="muted">Ninguna.</td></tr>}
            {bloqueadas.map((s) => (
              <tr key={s.id}><td className="is-code"><Link href={`/solicitudes/${s.id}`}>{s.numero}</Link></td><td>{s.cuadrillas?.nombre}</td><td><Badge tono="warn">Sin autorizar</Badge></td></tr>
            ))}
          </tbody></table></div>
        </aside>
      </div>
    </>
  );
}
