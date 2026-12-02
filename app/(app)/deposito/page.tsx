import Link from 'next/link';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { notificarSolicitud } from '@/lib/notify';
import { Badge, Empty, Flash, PageHead } from '@/components/ui';

async function entregar(form: FormData) {
  'use server';
  const id = Number(form.get('id'));
  const sb = await supabaseServer();
  const { error } = await sb.rpc('registrar_entrega', { p_solicitud: id, p_retiro: String(form.get('retiro') || '').trim(), p_observacion: String(form.get('obs') || '') || null });
  if (error) volver('/deposito', { error: errorTexto(error) });
  await notificarSolicitud(id);
  volver('/deposito', { ok: 'Entrega registrada.' });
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
  const enCompra = sols.flatMap((s) => (s.estado === 'en_compra' ? aut(s).filter((i) => !i.listo).map((i) => ({ s, i })) : []));
  const bloqueadas = sols.filter((s) => s.estado === 'pendiente');

  return (
    <>
      <PageHead eyebrow="Depósito" title="Entregas de EPP y herramientas" />
      <div className="et-alert et-alert--info"><div><div className="et-alert__title">Solo se entrega lo autorizado</div><div className="et-alert__body">Lo que está pendiente de autorización aparece bloqueado y sin botón de entrega.</div></div></div>
      <Flash ok={q.ok} error={q.error} />
      <div className="row">
        <section className="grow stack">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Para entregar <span className="muted" style={{ fontWeight: 500 }}>· {paraEntregar.length}</span></h2>
          {paraEntregar.length === 0 && <Empty>No hay nada listo para retirar.</Empty>}
          {paraEntregar.map((s) => (
            <form key={s.id} action={entregar} className="et-card stack" style={{ padding: 16, gap: 12, borderTop: '3px solid var(--status-ok)' }}>
              <input type="hidden" name="id" value={s.id} />
              <div className="inline" style={{ justifyContent: 'space-between' }}>
                <div><Link href={`/solicitudes/${s.id}`} className="et-code">{s.numero}</Link><div style={{ fontWeight: 600, fontSize: 15 }}>{s.cuadrillas?.nombre} · {s.personal?.nombre}</div></div>
                <Badge tono="info">{s.estado === 'en_compra' ? 'Parte en compra' : 'Lista para retirar'}</Badge>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
                {aut(s).filter((i) => i.listo && !i.entregado).map((i) => <li key={i.id}>{i.descripcion}{i.talle ? ` · talle ${i.talle}` : ''} · <b>×{i.cantidad_autorizada}</b>{i.catalogo_items?.ubicacion ? <span className="muted"> · {i.catalogo_items.ubicacion}</span> : null}</li>)}
              </ul>
              <div className="muted small">Autorizó {s.resolvio?.nombre ?? s.resolvio?.email} · {fechaHora(s.resuelta_en)}{s.comentario_resolucion ? ` · “${s.comentario_resolucion}”` : ''}</div>
              {puede && (
                <div className="inline">
                  <label className="et-field" style={{ flex: 1, minWidth: 200 }}><span className="et-field__label">Quién retira</span><input className="et-input" name="retiro" required defaultValue={s.personal?.nombre ?? ''} style={{ height: 44 }} /></label>
                  <label className="et-field" style={{ flex: 1, minWidth: 200 }}><span className="et-field__label">Observación</span><input className="et-input" name="obs" style={{ height: 44 }} /></label>
                  <button className="et-btn et-btn--primary" type="submit" style={{ height: 44, alignSelf: 'flex-end' }}>Registrar entrega</button>
                </div>
              )}
            </form>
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
