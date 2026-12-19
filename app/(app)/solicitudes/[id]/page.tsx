import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { ESTADOS_SOLICITUD, fecha, fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { notificarSolicitud } from '@/lib/notify';
import { Badge, Flash } from '@/components/ui';

async function autorizar(form: FormData) {
  'use server';
  const id = Number(form.get('id'));
  const items = [...form.entries()].filter(([k]) => k.startsWith('cant_')).map(([k, v]) => ({ id: Number(k.slice(5)), cantidad: Number(v) }));
  const sb = await supabaseServer();
  const { error } = await sb.rpc('autorizar_solicitud', { p_solicitud: id, p_items: items, p_comentario: String(form.get('comentario') || '') || null });
  if (error) volver(`/solicitudes/${id}`, { error: errorTexto(error) });
  await notificarSolicitud(id);
  volver(`/solicitudes/${id}`, { ok: 'Autorizada. El team leader lo ve en la app.' });
}

async function rechazar(form: FormData) {
  'use server';
  const id = Number(form.get('id'));
  const sb = await supabaseServer();
  const { error } = await sb.rpc('rechazar_solicitud', { p_solicitud: id, p_motivo: String(form.get('motivo') || '') });
  if (error) volver(`/solicitudes/${id}`, { error: errorTexto(error) });
  await notificarSolicitud(id);
  volver(`/solicitudes/${id}`, { ok: 'Rechazada. El team leader lo ve en la app.' });
}

type Item = { id: number; item_id: number | null; descripcion: string; talle: string | null; cantidad_pedida: number; cantidad_autorizada: number | null; origen: string | null; listo: boolean; entregado: boolean; catalogo_items: { stock: number; ubicacion: string | null; talles: string[]; stock_talles: Record<string, number> } | null };

export default async function Solicitud({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const perfil = await getPerfil();
  const { id } = await params;
  const q = await searchParams;
  const sb = await supabaseServer();
  const { data: s } = await sb
    .from('solicitudes')
    .select('*,personal:solicitante_id(id,nombre,telefono_whatsapp),cuadrillas(nombre),resolvio:resuelta_por(nombre,email),solicitud_items(id,item_id,descripcion,talle,cantidad_pedida,cantidad_autorizada,origen,listo,entregado,catalogo_items(stock,ubicacion,talles,stock_talles)),solicitud_fotos(storage_path),entregas(retiro_nombre,entregado_en,observacion,remitos_entrega(id,numero))')
    .eq('id', Number(id))
    .maybeSingle();
  if (!s) notFound();
  const items = (s.solicitud_items as Item[]).sort((a, b) => a.id - b.id);
  const persona = s.personal as { id: string; nombre: string } | null;
  const resolvio = s.resolvio as { nombre: string | null; email: string } | null;

  // Última entrega a esta persona de cada ítem (para evitar pedidos repetidos)
  const itemIds = items.map((i) => i.item_id).filter(Boolean) as number[];
  const { data: previas } = itemIds.length
    ? await sb.from('solicitud_items').select('item_id,solicitudes!inner(numero,entregada_en,solicitante_id,estado)').in('item_id', itemIds).eq('solicitudes.solicitante_id', persona?.id ?? '').eq('solicitudes.estado', 'entregada').neq('solicitud_id', s.id)
    : { data: [] };
  const ultima = new Map<number, string>();
  for (const p of (previas ?? []) as unknown as { item_id: number; solicitudes: { entregada_en: string } }[]) {
    const prev = ultima.get(p.item_id);
    if (!prev || p.solicitudes.entregada_en > prev) ultima.set(p.item_id, p.solicitudes.entregada_en);
  }

  const fotos = await Promise.all(((s.solicitud_fotos ?? []) as { storage_path: string }[]).map(async (f) => (await sb.storage.from('solicitudes').createSignedUrl(f.storage_path, 3600)).data?.signedUrl));
  const est = ESTADOS_SOLICITUD[s.estado];
  const puedeResolver = s.estado === 'pendiente' && tiene(perfil, 'aprobador');

  return (
    <>
      <div><Link href="/solicitudes" className="small" style={{ textDecoration: 'none' }}>← Solicitudes</Link></div>
      <div className="et-pagehead" style={{ flexWrap: 'wrap' }}>
        <div>
          <div className="et-eyebrow">Solicitud <span className="et-code">{s.numero}</span> · {s.origen === 'whatsapp' ? 'por WhatsApp' : 'desde la app de técnicos'}</div>
          <div className="inline"><h1>{(s.cuadrillas as { nombre: string } | null)?.nombre ?? '—'} · {persona?.nombre}</h1><Badge tono={est.tono}>{est.label}</Badge></div>
          <div className="muted small" style={{ marginTop: 4 }}>Recibida {fechaHora(s.creada_en)} · Motivo: {s.motivo}{s.destinatario ? ` · Para: ${s.destinatario}` : ''}</div>
        </div>
      </div>
      <Flash ok={q.ok} error={q.error} />

      <div className="row">
        <div className="grow stack">
          <form action={autorizar} id="form-autorizar" className="et-card stack" style={{ padding: 0 }}>
            <input type="hidden" name="id" value={s.id} />
            <div className="et-table-wrap" style={{ border: 0 }}>
              <table className="et-table">
                <thead><tr><th>Ítem</th><th className="is-num">Pedido</th><th>Stock</th><th>Última entrega</th><th className="is-num">{puedeResolver ? 'Autorizar' : 'Autorizado'}</th><th>Estado</th></tr></thead>
                <tbody>
                  {items.map((i) => {
                    const c = i.catalogo_items;
                    // Ropa: cuenta el stock del talle pedido.
                    const porTalle = !!c && c.talles.length > 0;
                    const stock = !c ? undefined : porTalle ? (i.talle ? Number(c.stock_talles?.[i.talle.toUpperCase()] ?? 0) : 0) : c.stock;
                    return (
                      <tr key={i.id}>
                        <td><div style={{ fontWeight: 600 }}>{i.descripcion}</div><div className="muted small">{i.talle ? `Talle ${i.talle}` : i.item_id ? '' : 'Fuera de catálogo'}</div></td>
                        <td className="is-num">{i.cantidad_pedida}</td>
                        <td>{stock == null ? <span className="muted">—</span> : <span style={{ color: stock >= i.cantidad_pedida ? 'var(--status-ok)' : 'var(--status-warn)', fontWeight: 600 }}>{stock} en depósito{porTalle ? (i.talle ? ` (talle ${i.talle})` : ' · falta el talle') : ''}</span>}</td>
                        <td>{i.item_id && ultima.get(i.item_id) ? fecha(ultima.get(i.item_id)!) : <span className="muted">Primera vez</span>}</td>
                        <td className="is-num">{puedeResolver ? <input className="et-input" name={`cant_${i.id}`} type="number" min={0} max={50} defaultValue={i.cantidad_pedida} style={{ width: 72, height: 32, textAlign: 'right' }} aria-label={`Cantidad a autorizar de ${i.descripcion}`} /> : i.cantidad_autorizada ?? '—'}</td>
                        <td>{i.entregado ? <Badge tono="ok">Entregado</Badge> : i.listo ? <Badge tono="info">Para retirar</Badge> : i.origen === 'compra' ? <Badge tono="info">En compra</Badge> : i.cantidad_autorizada === 0 ? <Badge tono="neutral">No autorizado</Badge> : <Badge tono="warn">Pendiente</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </form>
          {(s.entregas as { retiro_nombre: string; entregado_en: string; observacion: string | null; remitos_entrega: { id: number; numero: string }[] | null }[]).map((e, n) => (
            <div key={n} className="et-alert et-alert--info"><div><div className="et-alert__title">Entregado {fechaHora(e.entregado_en)}</div><div className="et-alert__body">Retiró {e.retiro_nombre}{e.observacion ? ` · ${e.observacion}` : ''}{e.remitos_entrega?.[0] ? <> · <Link href={`/remito/${e.remitos_entrega[0].id}`}>Remito {e.remitos_entrega[0].numero} firmado</Link></> : null}</div></div></div>
          ))}
        </div>

        <aside className="side et-card stack">
          {fotos.filter(Boolean).length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="et-eyebrow" style={{ color: 'var(--ink-muted)' }}>Fotos que mandó</div>
              {fotos.filter(Boolean).map((u, n) => <a key={n} href={u!} target="_blank" rel="noreferrer"><img className="foto" src={u!} alt={`Foto ${n + 1} del pedido`} /></a>)}
            </div>
          )}
          {puedeResolver ? (
            <>
              <label className="et-field"><span className="et-field__label">Comentario para el team leader (opcional)</span>
                <input className="et-input" name="comentario" form="form-autorizar" placeholder="Ej.: retirá mañana desde las 8 h" /></label>
              <button className="et-btn et-btn--primary" type="submit" form="form-autorizar" style={{ justifyContent: 'center' }}>Autorizar entrega</button>
              <p className="muted small" style={{ margin: 0 }}>Si hay stock queda “Lista para retirar”; si falta algo pasa a “En compra”. Poné 0 en un ítem para no autorizarlo.</p>
              <form action={rechazar} className="stack" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
                <input type="hidden" name="id" value={s.id} />
                <label className="et-field"><span className="et-field__label">Motivo del rechazo</span><input className="et-input" name="motivo" required placeholder="Ej.: va a service, usá el de backup" /></label>
                <button className="et-btn et-btn--danger" type="submit">Rechazar</button>
              </form>
            </>
          ) : s.estado === 'pendiente' ? (
            <p className="muted">Pendiente de autorización de un aprobador.</p>
          ) : (
            <div className="stack" style={{ gap: 4 }}>
              <div className="et-eyebrow" style={{ color: 'var(--ink-muted)' }}>{s.estado === 'rechazada' ? 'Rechazó' : 'Autorizó'}</div>
              <div style={{ fontWeight: 600 }}>{resolvio?.nombre ?? resolvio?.email ?? '—'}</div>
              <div className="muted small">{fechaHora(s.resuelta_en)}</div>
              {s.comentario_resolucion && <div style={{ background: 'var(--surface-sunken)', padding: 12, fontSize: 13 }}>“{s.comentario_resolucion}”</div>}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
