import Link from 'next/link';
import { esEstructura } from '@/lib/personal';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Badge } from '@/components/ui';
import { conLicenciaVigente, verPatente } from '@/lib/vehiculos';
import { estadoDe, revisarComposicion, enLista, NOMBRE_CARGO } from '@/lib/cuadrillas';

/** Vista "Cuadrillas" de Personal: una tarjeta por cuadrilla, agrupadas por proyecto, con su estado. */

type Persona = { id: string; nombre: string; cargo: string; cuadrilla_id: number | null; telefono_whatsapp: string | null; activo: boolean };
type Cuadrilla = { id: number; nombre: string; activa: boolean; proyecto_id: number | null };
type Proyecto = { id: number; nombre: string };

const ORDEN_CARGO: Record<string, number> = { 'T. Leader': 0, Torrista: 1, Installer: 2, Chofer: 3, Otro: 4 };
const porCargo = (a: Persona, b: Persona) => (ORDEN_CARGO[a.cargo] ?? 9) - (ORDEN_CARGO[b.cargo] ?? 9) || a.nombre.localeCompare(b.nombre, 'es');
const iniciales = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

function rutaVuelta(form: FormData) {
  const editar = String(form.get('editar') || '');
  return editar ? `/personal?editar=${encodeURIComponent(editar)}` : '/personal';
}

/** Pasa a una persona a otra cuadrilla (o la deja sin cuadrilla). */
async function mover(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  const vuelta = rutaVuelta(form);
  if (!tiene(perfil, 'administracion')) volver(vuelta, { error: 'No tenés permiso para cambiar cuadrillas.' });
  const id = String(form.get('id') || '');
  const destinoRaw = String(form.get('destino') ?? '');
  if (!id) volver(vuelta, { error: 'Elegí a una persona.' });
  if (destinoRaw === '') volver(vuelta, { error: 'Elegí a qué cuadrilla pasarla.' });
  const destino = destinoRaw === 'sin' ? null : Number(destinoRaw);
  const sb = await supabaseServer();
  const [{ data: p }, { data: c }] = await Promise.all([
    sb.from('personal').select('nombre,cuadrilla_id').eq('id', id).maybeSingle(),
    destino ? sb.from('cuadrillas').select('nombre').eq('id', destino).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!p) volver(vuelta, { error: 'Esa persona ya no existe.' });
  if (destino && !c) volver(vuelta, { error: 'Esa cuadrilla ya no existe.' });
  if ((p!.cuadrilla_id ?? null) === destino) volver(vuelta, { ok: `${p!.nombre} ya estaba ahí.` });
  const { error } = await sb.from('personal').update({ cuadrilla_id: destino }).eq('id', id);
  if (error) volver(vuelta, { error: errorTexto(error) });
  await sb.rpc('auditar', { p_accion: 'cambió de cuadrilla', p_entidad: 'personal', p_entidad_id: p!.nombre, p_detalle: { de: p!.cuadrilla_id, a: destino } });
  volver(vuelta, { ok: destino ? `${p!.nombre} pasó a ${c!.nombre}.` : `${p!.nombre} quedó sin cuadrilla.` });
}

/** Desplegable "pasar a…" con las cuadrillas agrupadas por proyecto. */
function OpcionesDestino({ cuadrillas, proyectos, excluir, conSin }: { cuadrillas: Cuadrilla[]; proyectos: Proyecto[]; excluir?: number | null; conSin?: boolean }) {
  const activas = cuadrillas.filter((c) => c.activa && c.id !== excluir);
  const grupos = [
    ...proyectos.map((pr) => ({ key: String(pr.id), label: pr.nombre, items: activas.filter((c) => c.proyecto_id === pr.id) })),
    { key: 'x', label: 'Sin proyecto', items: activas.filter((c) => !c.proyecto_id || !proyectos.some((pr) => pr.id === c.proyecto_id)) },
  ].filter((g) => g.items.length);
  return (
    <>
      <option value="">{conSin ? 'Mover a…' : 'Asignar a…'}</option>
      {grupos.map((g) => <optgroup key={g.key} label={g.label}>{g.items.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</optgroup>)}
      {conSin && <option value="sin">— Sin cuadrilla</option>}
    </>
  );
}

export async function TableroCuadrillas({ editar }: { editar?: string }) {
  const perfil = await getPerfil();
  const puede = tiene(perfil, 'administracion');
  const sb = await supabaseServer();
  const [{ data: gente }, { data: cuadRaw }, { data: hab }, { data: proyRaw }, { data: vehRaw }, { data: docs }] = await Promise.all([
    sb.from('personal').select('id,nombre,cargo,cuadrilla_id,telefono_whatsapp,activo').eq('activo', true),
    sb.from('cuadrillas').select('id,nombre,activa,proyecto_id').order('nombre'),
    sb.from('v_personal_habilitacion').select('personal_id,bloqueado'),
    sb.from('proyectos').select('id,nombre').order('orden').order('nombre'),
    // Si la tabla de vehículos todavía no existe, esto vuelve vacío y el tablero sigue andando.
    sb.from('vehiculos').select('id,patente,cuadrilla_id,estado,responsable_id').eq('activo', true),
    sb.from('v_doc_estado').select('personal_id,tipo,condicion'),
  ]);
  const vehiculoDe = new Map(((vehRaw ?? []) as { id: number; patente: string; cuadrilla_id: number | null; estado: string; responsable_id: string | null }[]).filter((v) => v.cuadrilla_id).map((v) => [v.cuadrilla_id!, v]));
  const docsLista = (docs ?? []) as { personal_id: string; tipo: string; condicion: string }[];
  const licencia = conLicenciaVigente(docsLista);
  const controlaLicencias = docsLista.some((d) => /licencia|conducir/i.test(d.tipo));
  const personas = ((gente ?? []) as Persona[]).sort(porCargo);
  const cuadrillas = (cuadRaw ?? []) as Cuadrilla[];
  const proyectos = (proyRaw ?? []) as Proyecto[];
  const bloqueado = new Map((hab ?? []).map((h) => [h.personal_id as string, !!h.bloqueado]));

  const miembrosDe = new Map<number, Persona[]>();
  for (const p of personas) if (p.cuadrilla_id) miembrosDe.set(p.cuadrilla_id, [...(miembrosDe.get(p.cuadrilla_id) ?? []), p]);
  const existe = new Set(cuadrillas.map((c) => c.id));
  // Depósito y Oficina no van en cuadrillas: no cuentan como "sin cuadrilla".
  const libres = personas.filter((p) => (!p.cuadrilla_id || !existe.has(p.cuadrilla_id)) && !esEstructura(p.cargo));
  // Se muestran las activas y las inactivas que todavía tienen gente (para que no queden escondidas).
  const visibles = cuadrillas.filter((c) => c.activa || (miembrosDe.get(c.id)?.length ?? 0) > 0);
  const nombreProyecto = new Map(proyectos.map((pr) => [pr.id, pr.nombre]));
  const estados = new Map(visibles.map((c) => [c.id, estadoDe(miembrosDe.get(c.id) ?? [], bloqueado, c.proyecto_id ? nombreProyecto.get(c.proyecto_id) : undefined)]));
  const enOrden = visibles.filter((c) => estados.get(c.id)!.tono === 'ok').length;
  const conAlertas = visibles.filter((c) => ['crit', 'warn'].includes(estados.get(c.id)!.tono)).length;

  const grupos = [
    ...proyectos.map((pr) => ({ key: String(pr.id), titulo: pr.nombre, lista: visibles.filter((c) => c.proyecto_id === pr.id) })),
    { key: 'sin', titulo: 'Sin proyecto', lista: visibles.filter((c) => !c.proyecto_id || !proyectos.some((pr) => pr.id === c.proyecto_id)) },
  ].filter((g) => g.lista.length);

  const abierta = puede && editar ? visibles.find((c) => String(c.id) === editar) : undefined;
  const miembrosAbierta = abierta ? miembrosDe.get(abierta.id) ?? [] : [];

  return (
    <>
      <div className="grid-kpi" style={{ marginBottom: 8 }}>
        <div className="et-kpi"><div className="et-kpi__label">Cuadrillas activas</div><div className="et-kpi__value">{visibles.filter((c) => c.activa).length}</div><div className="et-kpi__foot">{personas.length - libres.length} personas asignadas</div></div>
        <div className="et-kpi et-kpi--ok"><div className="et-kpi__label">Completas / en orden</div><div className="et-kpi__value">{enOrden}</div><div className="et-kpi__foot">Gente justa y documentación al día</div></div>
        <div className={`et-kpi ${conAlertas ? 'et-kpi--crit' : ''}`}><div className="et-kpi__label">Con alertas</div><div className="et-kpi__value" style={conAlertas ? { color: 'var(--status-crit)' } : undefined}>{conAlertas}</div><div className="et-kpi__foot">Falta o sobra gente, doc. vencida o TL sin celular</div></div>
        <div className={`et-kpi ${libres.length ? 'et-kpi--warn' : ''}`}><div className="et-kpi__label">Personas sin cuadrilla</div><div className="et-kpi__value">{libres.length}</div><div className="et-kpi__foot">Activas, sin asignar</div></div>
      </div>

      {grupos.map((g) => (
        <section key={g.key}>
          <div className="cq-proy">{g.titulo} · {g.lista.length} cuadrilla{g.lista.length === 1 ? '' : 's'}</div>
          <div className="cq-grid">
            {g.lista.map((c) => {
              const ms = miembrosDe.get(c.id) ?? [];
              const tls = ms.filter((m) => m.cargo === 'T. Leader');
              const resto = ms.filter((m) => m.cargo !== 'T. Leader');
              const e = estados.get(c.id)!;
              return (
                <article key={c.id} className={'cq-card' + (abierta?.id === c.id ? ' is-open' : '')}>
                  <header className="cq-card__head"><h3>{c.nombre}{!c.activa && <span className="muted small"> (inactiva)</span>}</h3><Badge tono={e.tono}>{e.texto}</Badge></header>
                  {tls.length ? tls.map((t) => (
                    <Link key={t.id} href={`/documentacion/${t.id}`} className="cq-tl">
                      <span className="cq-av">{iniciales(t.nombre)}</span>
                      <span><b>{t.nombre}</b>{bloqueado.get(t.id) && <span className="cq-dot" title="Documentación vencida" />}<small>Team leader{t.telefono_whatsapp ? '' : ' · sin celular'}</small></span>
                    </Link>
                  )) : (
                    <div className="cq-tl cq-tl--falta"><span className="cq-av">?</span><span><b>Sin team leader</b><small>Asigná uno desde Editar</small></span></div>
                  )}
                  <ul className="cq-list">
                    {resto.map((m) => (
                      <li key={m.id}><Link href={`/documentacion/${m.id}`}>{m.nombre}</Link>{bloqueado.get(m.id) && <span className="cq-dot" title="Documentación vencida" />}<span className="muted">{m.cargo}</span></li>
                    ))}
                    {!ms.length && <li className="muted">Sin integrantes</li>}
                  </ul>
                  {(() => {
                    const v = vehiculoDe.get(c.id);
                    const sinConductor = controlaLicencias && ms.length > 0 && !ms.some((m) => licencia.has(m.id));
                    const resp = v?.responsable_id ? ms.find((m) => m.id === v.responsable_id) : undefined;
                    const respMal = !!v && (!resp || (controlaLicencias && !licencia.has(resp.id)));
                    if (!v && !sinConductor) return null;
                    return (
                      <div className={'cq-veh' + (sinConductor || respMal || (v && v.estado !== 'operativo') ? ' cq-veh--alerta' : '')}>
                        {v ? <Link href={`/vehiculos/${v.id}`} className="veh-chapa">{verPatente(v.patente)}</Link> : <span>Sin vehículo</span>}
                        <span>{sinConductor ? 'Nadie con licencia vigente' : v && v.estado === 'en_taller' ? 'En taller' : v && v.estado === 'fuera_de_servicio' ? 'Fuera de servicio' : resp ? `Maneja ${resp.nombre}${controlaLicencias && !licencia.has(resp.id) ? ' · sin licencia' : ''}` : 'Sin responsable'}</span>
                      </div>
                    );
                  })()}
                  <footer className="cq-card__foot">
                    <span className="muted">{ms.length} persona{ms.length === 1 ? '' : 's'}</span>
                    {puede && <Link href={`/personal?editar=${c.id}`} scroll={false}>Editar ›</Link>}
                  </footer>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      {!visibles.length && <div className="et-card muted" style={{ textAlign: 'center' }}>Todavía no hay cuadrillas. Se crean en <Link href="/configuracion">Configuración</Link>.</div>}

      <section>
        <div className="cq-proy">Sin cuadrilla · {libres.length}</div>
        <div className="cq-libres">
          {libres.map((p) => (
            <div key={p.id} className="cq-libre">
              <span><Link href={`/documentacion/${p.id}`}><b>{p.nombre}</b></Link><small className="muted">{p.cargo}</small></span>
              {puede && (
                <form action={mover} className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <input type="hidden" name="id" value={p.id} />
                  <select className="et-select" name="destino" required aria-label={`Cuadrilla para ${p.nombre}`} style={{ height: 30, fontSize: 12 }}><OpcionesDestino cuadrillas={cuadrillas} proyectos={proyectos} /></select>
                  <button className="et-btn et-btn--secondary et-btn--sm" type="submit">Asignar</button>
                </form>
              )}
            </div>
          ))}
          {!libres.length && <div className="muted small">Todo el personal activo tiene cuadrilla.</div>}
        </div>
      </section>

      {abierta && (
        <>
          <Link href="/personal" scroll={false} className="cq-drawer__bg" aria-label="Cerrar" />
          <aside className="cq-drawer" aria-label={`Editar ${abierta.nombre}`}>
            <div className="cq-drawer__top">
              <div>
                <div className="et-eyebrow">{proyectos.find((pr) => pr.id === abierta.proyecto_id)?.nombre ?? 'Sin proyecto'} · Cuadrilla</div>
                <h2>{abierta.nombre}</h2>
                <Badge tono={estados.get(abierta.id)!.tono}>{estados.get(abierta.id)!.texto}</Badge>
                {(() => { const comp = revisarComposicion(miembrosAbierta, abierta.proyecto_id ? nombreProyecto.get(abierta.proyecto_id) : undefined); return comp ? <div className="muted small" style={{ marginTop: 8 }}>Se arma con {enLista(Object.entries(comp.regla).map(([c, n]) => `${n} ${NOMBRE_CARGO[c] ?? c}`))}.</div> : null; })()}
              </div>
              <Link href="/personal" scroll={false} className="et-btn et-btn--ghost et-btn--sm" aria-label="Cerrar">✕</Link>
            </div>

            <div className="cq-drawer__body">
              {miembrosAbierta.map((m) => (
                <div key={m.id} className="cq-row">
                  <span className="cq-av">{iniciales(m.nombre)}</span>
                  <span className="cq-row__who"><b>{m.nombre}</b><small className="muted">{m.cargo}{bloqueado.get(m.id) ? ' · doc. vencida' : ''}</small></span>
                  <form action={mover} className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="editar" value={abierta.id} />
                    <select className="et-select" name="destino" required aria-label={`Mover a ${m.nombre}`} style={{ height: 30, fontSize: 12, maxWidth: 130 }}><OpcionesDestino cuadrillas={cuadrillas} proyectos={proyectos} excluir={abierta.id} conSin /></select>
                    <button className="et-btn et-btn--secondary et-btn--sm" type="submit">Mover</button>
                  </form>
                </div>
              ))}
              {!miembrosAbierta.length && <div className="muted small" style={{ padding: '12px 0' }}>Esta cuadrilla no tiene integrantes.</div>}

              <div className="cq-drawer__add">
                <div className="et-field__label">Sumar a la cuadrilla</div>
                {libres.length ? (
                  <form action={mover} className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <input type="hidden" name="destino" value={abierta.id} />
                    <input type="hidden" name="editar" value={abierta.id} />
                    <select className="et-select" name="id" required aria-label="Persona sin cuadrilla" style={{ height: 32, flex: 1, minWidth: 0 }}>
                      <option value="">Elegí a alguien sin cuadrilla…</option>
                      {libres.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.cargo}</option>)}
                    </select>
                    <button className="et-btn et-btn--primary et-btn--sm" type="submit">Sumar</button>
                  </form>
                ) : <div className="muted small">No hay personas sin cuadrilla. Para traer a alguien de otra cuadrilla, usá "Mover" desde la suya.</div>}
              </div>
            </div>

            <div className="cq-drawer__foot muted small">
              Para cambiar el cargo o el celular, usá la pestaña <Link href="/personal?vista=lista">Lista</Link>. Para renombrar la cuadrilla o cambiarle el proyecto, <Link href="/configuracion">Configuración</Link>.
            </div>
          </aside>
        </>
      )}
    </>
  );
}
