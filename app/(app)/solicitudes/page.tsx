import Link from 'next/link';
import { getPerfil } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { ESTADOS_SOLICITUD, fechaHora, hace } from '@/lib/format';
import { Badge, Empty, Flash, Kpi, PageHead } from '@/components/ui';

const FILTROS = [
  { id: 'abiertas', label: 'Abiertas', estados: ['pendiente', 'en_compra', 'lista_para_retirar'] },
  { id: 'pendiente', label: 'Pendientes', estados: ['pendiente'] },
  { id: 'en_compra', label: 'En compra', estados: ['en_compra'] },
  { id: 'lista_para_retirar', label: 'Para retirar', estados: ['lista_para_retirar'] },
  { id: 'entregada', label: 'Entregadas', estados: ['entregada'] },
  { id: 'rechazada', label: 'Rechazadas', estados: ['rechazada'] },
];

type Fila = {
  id: number; numero: string; creada_en: string; estado: string; motivo: string; destinatario: string | null; origen: string;
  personal: { nombre: string } | null; cuadrillas: { nombre: string } | null;
  solicitud_items: { descripcion: string; talle: string | null; cantidad_pedida: number }[];
};

export default async function Solicitudes({ searchParams }: { searchParams: Promise<{ f?: string; q?: string; ok?: string; error?: string }> }) {
  await getPerfil();
  const q = await searchParams;
  const filtro = FILTROS.find((f) => f.id === q.f) ?? FILTROS[0];
  const sb = await supabaseServer();

  let consulta = sb
    .from('solicitudes')
    .select('id,numero,creada_en,estado,motivo,destinatario,origen,personal:solicitante_id(nombre),cuadrillas(nombre),solicitud_items(descripcion,talle,cantidad_pedida)')
    .in('estado', filtro.estados)
    .order('creada_en', { ascending: filtro.id === 'pendiente' })
    .limit(200);
  if (q.q) consulta = consulta.ilike('numero', `%${q.q.trim()}%`);
  const { data } = await consulta;
  const filas = (data ?? []) as unknown as Fila[];

  const [{ data: todas }, { count: entregadasMes }] = await Promise.all([
    sb.from('solicitudes').select('estado,creada_en,resuelta_en').in('estado', ['pendiente', 'en_compra', 'lista_para_retirar']),
    sb.from('solicitudes').select('id', { count: 'exact', head: true }).eq('estado', 'entregada').gte('entregada_en', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()),
  ]);
  const pend = (todas ?? []).filter((s) => s.estado === 'pendiente');
  const masVieja = pend.reduce<string | null>((a, s) => (!a || s.creada_en < a ? s.creada_en : a), null);
  const cuenta = (e: string) => (todas ?? []).filter((s) => s.estado === e).length;

  return (
    <>
      <PageHead eyebrow="Depósito · pedidos desde la app" title="Solicitudes de EPP y herramientas" sub="Autorizan los aprobadores. Sin autorización, depósito no entrega." />
      <Flash ok={q.ok} error={q.error} />
      <div className="grid-kpi">
        <Kpi label="Pendientes de autorizar" value={pend.length} foot={masVieja ? `la más vieja, hace ${hace(masVieja)}` : 'nada pendiente'} tono={pend.length ? 'warn' : 'ok'} />
        <Kpi label="En compra" value={cuenta('en_compra')} foot="autorizadas, esperando proveedor" />
        <Kpi label="Listas para retirar" value={cuenta('lista_para_retirar')} foot="separadas en depósito" />
        <Kpi label="Entregadas este mes" value={entregadasMes ?? 0} tono="dark" />
      </div>
      <form className="et-filterbar">
        {FILTROS.map((f) => (
          <Link key={f.id} href={`/solicitudes?f=${f.id}`} className={'et-chip' + (f.id === filtro.id ? ' is-active' : '')}>{f.label}</Link>
        ))}
        <input type="hidden" name="f" value={filtro.id} />
        <label style={{ marginLeft: 'auto', display: 'flex' }}><span className="sr-only">Buscar</span>
          <input className="et-input" name="q" defaultValue={q.q} placeholder="Buscar N° (ej. 0142)" style={{ height: 28, width: 200, fontSize: 13 }} />
        </label>
      </form>
      {filas.length === 0 ? (
        <Empty>No hay solicitudes en “{filtro.label}”.</Empty>
      ) : (
        <div className="et-table-wrap">
          <table className="et-table">
            <thead><tr><th>N°</th><th>Recibida</th><th>Cuadrilla · team leader</th><th>Pedido</th><th>Motivo</th><th>Estado</th><th className="is-num">Espera</th></tr></thead>
            <tbody>
              {filas.map((s) => (
                <tr key={s.id}>
                  <td className="is-code"><Link className="rowlink" href={`/solicitudes/${s.id}`}>{s.numero}</Link></td>
                  <td>{fechaHora(s.creada_en)}</td>
                  <td><div style={{ fontWeight: 600 }}>{s.cuadrillas?.nombre ?? '—'}</div><div className="muted small">{s.personal?.nombre}{s.destinatario ? ` · para ${s.destinatario}` : ''}</div></td>
                  <td>{s.solicitud_items.map((i) => `${i.descripcion}${i.talle ? ` (${i.talle})` : ''} ×${i.cantidad_pedida}`).join(', ')}</td>
                  <td>{s.motivo}</td>
                  <td><Badge tono={ESTADOS_SOLICITUD[s.estado].tono}>{ESTADOS_SOLICITUD[s.estado].label}</Badge></td>
                  <td className="is-num">{s.estado === 'pendiente' ? hace(s.creada_en) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="et-table__foot"><span>{filas.length} solicitudes</span><span>Se cargan solas desde la app de técnicos</span></div>
        </div>
      )}
    </>
  );
}
