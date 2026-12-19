import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPerfil } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fecha, fechaHora } from '@/lib/format';
import { Imprimir } from './Imprimir';

export const dynamic = 'force-dynamic';

type ItemRemito = { descripcion: string; talle: string | null; cantidad: number };

/** Remito de entrega de EPP y herramientas, listo para imprimir y firmar. */
export default async function Remito({ params }: { params: Promise<{ id: string }> }) {
  await getPerfil();
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: r } = await sb
    .from('remitos_entrega')
    .select('id,numero,retiro_nombre,observacion,items,creado_en,archivo_path,anulado_en,creo:creado_por(nombre,email),solicitudes(id,numero,motivo,destinatario,personal:solicitante_id(nombre,cargo),cuadrillas(nombre))')
    .eq('id', Number(id))
    .maybeSingle();
  if (!r) notFound();
  const s = r.solicitudes as unknown as { id: number; numero: string; motivo: string | null; destinatario: string | null; personal: { nombre: string; cargo: string } | null; cuadrillas: { nombre: string } | null } | null;
  const creo = r.creo as unknown as { nombre: string | null; email: string } | null;
  const items = (r.items ?? []) as ItemRemito[];
  const firmado = r.archivo_path ? (await sb.storage.from('solicitudes').createSignedUrl(r.archivo_path, 3600)).data?.signedUrl : undefined;

  return (
    <div className="rm-pagina">
      <div className="rm-barra no-print">
        <Link href="/deposito" className="et-btn et-btn--ghost">← Volver a Depósito</Link>
        <div className="inline">
          {firmado && <a href={firmado} target="_blank" rel="noreferrer" className="et-btn et-btn--secondary">Ver remito firmado</a>}
          <Imprimir />
        </div>
      </div>
      {r.anulado_en && <div className="rm-aviso no-print">Este remito está <b>anulado</b> ({fechaHora(r.anulado_en)}). No lo uses.</div>}
      {r.archivo_path && <div className="rm-aviso rm-aviso--ok no-print">Firmado y subido. La entrega ya está registrada.</div>}

      <article className="rm-hoja">
        <header className="rm-head">
          <img src="/logo-experis.svg" alt="Experis ManpowerGroup" className="rm-logo" />
          <div className="rm-titulo">
            <div className="rm-tipo">Remito de entrega · EPP y herramientas</div>
            <div className="rm-num">{r.numero}</div>
            <div className="rm-fecha">{fecha(r.creado_en)}</div>
          </div>
        </header>
        {r.anulado_en && <div className="rm-anulado">ANULADO</div>}

        <section className="rm-datos">
          <div><span>Solicitud</span><b>{s?.numero}</b></div>
          <div><span>Cuadrilla</span><b>{s?.cuadrillas?.nombre ?? '—'}</b></div>
          <div><span>Pidió</span><b>{s?.personal?.nombre ?? '—'}{s?.personal?.cargo ? ` (${s.personal.cargo})` : ''}</b></div>
          <div><span>Para</span><b>{s?.destinatario ?? s?.personal?.nombre ?? '—'}</b></div>
          <div><span>Motivo</span><b>{s?.motivo ?? '—'}</b></div>
          <div><span>Entrega</span><b>{creo?.nombre ?? creo?.email ?? '—'} · Depósito</b></div>
        </section>

        <table className="rm-tabla">
          <thead><tr><th style={{ width: 50 }}>#</th><th>Descripción</th><th style={{ width: 90 }}>Talle</th><th style={{ width: 90, textAlign: 'right' }}>Cantidad</th></tr></thead>
          <tbody>
            {items.map((i, n) => (
              <tr key={n}><td>{n + 1}</td><td>{i.descripcion}</td><td>{i.talle ?? '—'}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{i.cantidad}</td></tr>
            ))}
          </tbody>
        </table>

        <div className="rm-obs"><span>Observaciones</span><div>{r.observacion ?? ''}</div></div>

        <p className="rm-texto">Recibí de conformidad los elementos detallados, en buen estado. Me comprometo a usarlos para el trabajo y a cuidarlos.</p>

        <section className="rm-firmas">
          <div>
            <div className="rm-linea" />
            <b>Recibe: {r.retiro_nombre}</b>
            <span>Firma · Aclaración · DNI</span>
          </div>
          <div>
            <div className="rm-linea" />
            <b>Entrega: {creo?.nombre ?? creo?.email ?? 'Depósito'}</b>
            <span>Firma · Depósito Experis Telco</span>
          </div>
        </section>
        <footer className="rm-pie">Generado en el ERP Experis Telco el {fechaHora(r.creado_en)}. Una vez firmado, se sube al ERP desde Depósito.</footer>
      </article>
    </div>
  );
}
