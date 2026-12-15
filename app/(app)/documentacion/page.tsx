import Link from 'next/link';
import { getPerfil } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { CONDICION_DOC, diasTexto, fecha, fechaHora, normalizar } from '@/lib/format';
import { Filtros } from '@/components/Filtros';
import { Badge, Empty, Flash, Kpi, PageHead } from '@/components/ui';

type Fila = { personal_id: string; nombre: string; cargo: string; cuadrilla: string | null; cuadrilla_id: number | null; tipo_id: number; tipo: string; orden: number; bloquea: boolean; vence: string | null; dias: number | null; condicion: string; renovacion_pendiente: boolean };

const FILTROS = [
  { id: 'todos', label: 'Todos' }, { id: 'bloqueados', label: 'Bloqueados' }, { id: 'alertas', label: 'Con alertas' }, { id: 'habilitados', label: 'Habilitados' },
];

export default async function Documentacion({ searchParams }: { searchParams: Promise<{ f?: string; c?: string; proy?: string; q?: string; cargo?: string; ok?: string; error?: string }> }) {
  await getPerfil();
  const q = await searchParams;
  const sb = await supabaseServer();
  const [{ data: filas }, { data: tipos }, { data: cuadrillas }, { data: pendientes }, { data: proyectos }] = await Promise.all([
    sb.from('v_doc_estado').select('*').order('nombre'),
    sb.from('tipos_documento').select('id,nombre,orden').eq('activo', true).order('orden'),
    sb.from('cuadrillas').select('id,nombre,proyecto_id').eq('activa', true).order('nombre'),
    sb.from('documentos').select('id,creado_en,origen,personal(id,nombre),tipos_documento(nombre)').eq('estado', 'pendiente_validacion').order('creado_en'),
    sb.from('proyectos').select('id,nombre').order('orden').order('nombre'),
  ]);
  const proyectoDe = new Map((cuadrillas ?? []).map((c) => [c.id, c.proyecto_id as number | null]));
  const deProyecto = (cid: number | null) => String((cid && proyectoDe.get(cid)) || 'sin');
  const cuadrillasVisibles = (cuadrillas ?? []).filter((c) => !q.proy || String(c.proyecto_id ?? 'sin') === q.proy);

  // Agrupar por persona
  const personas = new Map<string, { id: string; nombre: string; cargo: string; cuadrilla: string | null; cuadrillaId: number | null; docs: Map<number, Fila> }>();
  for (const f of (filas ?? []) as Fila[]) {
    if (!personas.has(f.personal_id)) personas.set(f.personal_id, { id: f.personal_id, nombre: f.nombre, cargo: f.cargo, cuadrilla: f.cuadrilla, cuadrillaId: f.cuadrilla_id, docs: new Map() });
    personas.get(f.personal_id)!.docs.set(f.tipo_id, f);
  }
  const lista = [...personas.values()].map((p) => {
    const docs = [...p.docs.values()];
    const bloqueado = docs.some((d) => d.bloquea && (d.condicion === 'vencido' || d.condicion === 'sin_dato'));
    const alerta = docs.some((d) => d.condicion === 'por_vencer');
    return { ...p, bloqueado, alerta, k: bloqueado ? 'bloqueados' : alerta ? 'alertas' : 'habilitados' };
  });
  const busca = normalizar(q.q).trim();
  const cargos = [...new Set(lista.map((p) => p.cargo))].sort();
  const porCuadrilla = lista.filter((p) =>
    (!q.proy || deProyecto(p.cuadrillaId) === q.proy) &&
    (!q.c || String(p.cuadrillaId) === q.c) &&
    (!q.cargo || p.cargo === q.cargo) &&
    (!busca || normalizar(p.nombre).includes(busca)));
  const visibles = porCuadrilla.filter((p) => !q.f || q.f === 'todos' || p.k === q.f);
  const bloqueados = lista.filter((p) => p.bloqueado);
  const porVencer = ((filas ?? []) as Fila[]).filter((f) => f.condicion === 'por_vencer').length;
  const cuadrillasAfectadas = new Set(bloqueados.map((p) => p.cuadrilla)).size;
  const link = (f?: string, c?: string) => `/documentacion?${new URLSearchParams({ ...(f ? { f } : {}), ...(c ? { c } : {}), ...(q.q ? { q: q.q } : {}), ...(q.cargo ? { cargo: q.cargo } : {}), ...(q.proy ? { proy: q.proy } : {}) })}`;

  return (
    <>
      <PageHead eyebrow={`Personal · al ${fecha(new Date())}`} title="Documentación y vencimientos" />
      <Flash ok={q.ok} error={q.error} />
      <div className="grid-kpi">
        <Kpi tono="dark" label="Habilitados para campo" value={<>{lista.length - bloqueados.length}<span style={{ fontSize: 16, fontWeight: 500, color: 'var(--ink-on-nav-muted)' }}> / {lista.length}</span></>} foot="sin vencidos ni faltantes" />
        <Kpi tono={bloqueados.length ? 'crit' : 'ok'} label="Bloqueados para campo" value={bloqueados.length} foot="vencido o sin dato" />
        <Kpi tono={porVencer ? 'warn' : undefined} label="Vencen en 30 días" value={porVencer} foot="documentos · se avisa por WhatsApp" />
        <Kpi label="Cuadrillas afectadas" value={cuadrillasAfectadas} foot="con algún integrante bloqueado" />
      </div>

      {(pendientes ?? []).length > 0 && (
        <section className="et-card stack" style={{ gap: 8 }}>
          <h2 className="et-card__title">Renovaciones para validar · {(pendientes ?? []).length}</h2>
          {(pendientes as unknown as { id: number; creado_en: string; origen: string; personal: { id: string; nombre: string }; tipos_documento: { nombre: string } }[]).map((d) => (
            <div key={d.id} className="inline" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <span><b>{d.personal.nombre}</b> · {d.tipos_documento.nombre} <span className="muted small">· {d.origen === 'whatsapp' ? 'por WhatsApp' : 'web'} {fechaHora(d.creado_en)}</span></span>
              <Link className="et-btn et-btn--primary et-btn--sm" href={`/documentacion/${d.personal.id}#pendientes`}>Validar</Link>
            </div>
          ))}
        </section>
      )}

      <Filtros
        placeholder="Buscar persona…"
        total={lista.length} visibles={visibles.length}
        selects={[{ name: 'proy', label: 'Proyecto', opciones: [...(proyectos ?? []).map((pr) => ({ value: String(pr.id), label: pr.nombre })), { value: 'sin', label: 'Sin proyecto' }] }, { name: 'cargo', label: 'Cargo', opciones: cargos.map((c) => ({ value: c, label: c })) }]}
      />
      <div className="et-filterbar" style={{ borderTop: 0 }}>
        {FILTROS.map((f) => <Link key={f.id} className={'et-chip' + ((q.f ?? 'todos') === f.id ? ' is-active' : '')} href={link(f.id, q.c)}>{f.label} <span className="et-chip__count">{f.id === 'todos' ? porCuadrilla.length : porCuadrilla.filter((p) => p.k === f.id).length}</span></Link>)}
        <span style={{ width: 1, height: 20, background: 'var(--border)' }} />
        <Link className={'et-chip' + (!q.c ? ' is-active' : '')} href={link(q.f)}>Todas</Link>
        {cuadrillasVisibles.map((c) => <Link key={c.id} className={'et-chip' + (q.c === String(c.id) ? ' is-active' : '')} href={link(q.f, String(c.id))}>{c.nombre.replace('Cuadrilla ', 'C')}</Link>)}
      </div>

      {visibles.length === 0 ? <Empty>No hay personas en este filtro. Cargalas en Personal y cuadrillas.</Empty> : (
        <div className="et-table-wrap">
          <table className="et-table">
            <thead><tr><th>Persona</th><th>Cuadrilla</th>{(tipos ?? []).map((t) => <th key={t.id}>{t.nombre}</th>)}<th>Campo</th></tr></thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.id}>
                  <td><Link className="rowlink" href={`/documentacion/${p.id}`}>{p.nombre}</Link><div className="muted small">{p.cargo}</div></td>
                  <td>{p.cuadrilla ?? '—'}</td>
                  {(tipos ?? []).map((t) => {
                    const d = p.docs.get(t.id);
                    if (!d) return <td key={t.id} style={{ padding: '4px 6px' }}><div className="cell cell--na small">No aplica</div></td>;
                    const c = CONDICION_DOC[d.condicion];
                    return (
                      <td key={t.id} style={{ padding: '4px 6px' }}>
                        <div className={`cell cell--${c.tono}`}>
                          <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 13 }}>{d.vence ? fecha(d.vence) : d.condicion === 'sin_dato' ? 'Sin dato' : '—'}</span>
                          <span style={{ fontSize: 11, fontWeight: 600, color: `var(--status-${c.tono})` }}>{d.renovacion_pendiente ? 'Renovación recibida' : diasTexto(d.dias, d.condicion)}</span>
                        </div>
                      </td>
                    );
                  })}
                  <td>{p.bloqueado ? <Badge tono="crit">Bloqueado</Badge> : p.alerta ? <Badge tono="warn">Con alertas</Badge> : <Badge tono="ok">Habilitado</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="et-table__foot"><span>{visibles.length} personas · vigente &gt; 30 días · por vencer ≤ 30 · vencido o sin dato bloquea</span><span>Avisos automáticos todos los días a las 8:00</span></div>
        </div>
      )}
    </>
  );
}
