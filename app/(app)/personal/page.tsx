import Link from 'next/link';
import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { normalizarTelefono } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { Badge, Flash, PageHead } from '@/components/ui';
import { ImportarPlanilla } from '@/components/ImportarPlanilla';
import { BotonEliminar } from '@/components/BotonEliminar';
import { supabaseAdmin } from '@/lib/supabase/admin';

const CARGOS = ['T. Leader', 'Torrista', 'Installer', 'Chofer', 'Otro'];

async function guardar(form: FormData) {
  'use server';
  const id = String(form.get('id') || '');
  const telRaw = String(form.get('telefono') || '').trim();
  const tel = telRaw ? normalizarTelefono(telRaw) : null;
  if (telRaw && !tel) volver('/personal', { error: `El celular “${telRaw}” no parece válido. Usá código de área + número, ej. 11 2345 6789.` });
  const datos = {
    nombre: String(form.get('nombre') || '').trim(), cargo: String(form.get('cargo')),
    cuadrilla_id: form.get('cuadrilla') ? Number(form.get('cuadrilla')) : null, telefono_whatsapp: tel,
    legajo: String(form.get('legajo') || '') || null, activo: id ? form.get('activo') === 'on' : true,
  };
  const sb = await supabaseServer();
  const { error } = id ? await sb.from('personal').update(datos).eq('id', id) : await sb.from('personal').insert(datos);
  if (error) volver('/personal', { error: error.code === '23505' ? 'Ese celular ya está cargado en otra persona.' : errorTexto(error) });
  await sb.rpc('auditar', { p_accion: id ? 'editó persona' : 'agregó persona', p_entidad: 'personal', p_entidad_id: datos.nombre, p_detalle: {} });
  volver('/personal', { ok: id ? 'Guardado.' : `${datos.nombre} agregado.` });
}


type P = { id: string; nombre: string; cargo: string; cuadrilla_id: number | null; telefono_whatsapp: string | null; legajo: string | null; activo: boolean };

/** Elimina a una persona (renuncias o duplicados). Si tiene solicitudes cargadas, no se puede borrar y queda inactiva. */
async function eliminar(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion')) volver('/personal', { error: 'No tenés permiso para eliminar personal.' });
  const id = String(form.get('id') || '');
  const sb = await supabaseServer();
  const { data: p } = await sb.from('personal').select('nombre').eq('id', id).maybeSingle();
  if (!p) volver('/personal', { error: 'Esa persona ya no existe.' });
  const { data: docs } = await sb.from('documentos').select('archivo_path').eq('personal_id', id);
  const { error } = await sb.from('personal').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      await sb.from('personal').update({ activo: false }).eq('id', id);
      await sb.rpc('auditar', { p_accion: 'dio de baja persona', p_entidad: 'personal', p_entidad_id: p!.nombre, p_detalle: {} });
      volver('/personal', { ok: `${p!.nombre} tiene solicitudes cargadas, así que no se puede borrar: la dejé como inactiva.` });
    }
    volver('/personal', { error: errorTexto(error) });
  }
  const archivos = (docs ?? []).map((d) => d.archivo_path).filter((x): x is string => !!x);
  if (archivos.length) await supabaseAdmin().storage.from('documentos').remove(archivos);
  await sb.rpc('auditar', { p_accion: 'eliminó persona', p_entidad: 'personal', p_entidad_id: p!.nombre, p_detalle: { documentos: docs?.length ?? 0 } });
  volver('/personal', { ok: `${p!.nombre} eliminado.` });
}

export default async function Personal({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; c?: string }> }) {
  const perfil = await getPerfil();
  const q = await searchParams;
  const puede = tiene(perfil, 'administracion');
  const sb = await supabaseServer();
  const [{ data: personas }, { data: cuadrillas }, { data: hab }] = await Promise.all([
    sb.from('personal').select('*').order('activo', { ascending: false }).order('cuadrilla_id').order('cargo').order('nombre'),
    sb.from('cuadrillas').select('id,nombre').order('nombre'),
    sb.from('v_personal_habilitacion').select('personal_id,bloqueado'),
  ]);
  const bloqueado = new Map((hab ?? []).map((h) => [h.personal_id, h.bloqueado]));
  const lista = ((personas ?? []) as P[]).filter((p) => !q.c || String(p.cuadrilla_id) === q.c);
  const nombreCuadrilla = new Map((cuadrillas ?? []).map((c) => [c.id, c.nombre]));
  const tlSinCelular = lista.filter((p) => p.activo && p.cargo === 'T. Leader' && !p.telefono_whatsapp).length;

  const fila = (p?: P) => (
    <>
      <td><input form={p ? `p-${p.id}` : 'nuevo'} className="et-input" name="nombre" required defaultValue={p?.nombre} placeholder="Nombre y apellido" style={{ height: 32, minWidth: 180 }} aria-label="Nombre" /></td>
      <td><select form={p ? `p-${p.id}` : 'nuevo'} className="et-select" name="cargo" defaultValue={p?.cargo ?? 'Installer'} style={{ height: 32 }} aria-label="Cargo">{CARGOS.map((c) => <option key={c}>{c}</option>)}</select></td>
      <td><select form={p ? `p-${p.id}` : 'nuevo'} className="et-select" name="cuadrilla" defaultValue={p?.cuadrilla_id ?? ''} style={{ height: 32 }} aria-label="Cuadrilla"><option value="">—</option>{(cuadrillas ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></td>
      <td><input form={p ? `p-${p.id}` : 'nuevo'} className="et-input" name="telefono" defaultValue={p?.telefono_whatsapp ? `+${p.telefono_whatsapp}` : ''} placeholder="11 2345 6789" style={{ height: 32, width: 150 }} aria-label="Celular de WhatsApp" /></td>
      <td><input form={p ? `p-${p.id}` : 'nuevo'} className="et-input" name="legajo" defaultValue={p?.legajo ?? ''} style={{ height: 32, width: 100 }} aria-label="Legajo" /></td>
    </>
  );

  return (
    <>
      <PageHead eyebrow="Personal" title="Personal y cuadrillas" sub="El celular de WhatsApp es lo que usa el bot para reconocer a cada persona." />
      <Flash ok={q.ok} error={q.error} />
      {tlSinCelular > 0 && <div className="et-alert et-alert--warn"><div><div className="et-alert__title">{tlSinCelular} team leader{tlSinCelular > 1 ? 's' : ''} sin celular</div><div className="et-alert__body">Sin el celular no pueden usar el bot.</div></div></div>}
      <div className="et-filterbar">
        <Link className={'et-chip' + (!q.c ? ' is-active' : '')} href="/personal">Todas</Link>
        {(cuadrillas ?? []).map((c) => <Link key={c.id} className={'et-chip' + (q.c === String(c.id) ? ' is-active' : '')} href={`/personal?c=${c.id}`}>{c.nombre}</Link>)}
      </div>
      <div className="et-table-wrap">
        <table className="et-table">
          <thead><tr><th>Nombre</th><th>Cargo</th><th>Cuadrilla</th><th>Celular WhatsApp</th><th>Legajo</th><th>Activo</th><th>Documentación</th><th></th></tr></thead>
          <tbody>
            {lista.map((p) => puede ? (
              <tr key={p.id} style={p.activo ? undefined : { opacity: 0.55 }}>
                {fila(p)}
                <td><input form={`p-${p.id}`} type="checkbox" name="activo" defaultChecked={p.activo} aria-label="Activo" /></td>
                <td><Link href={`/documentacion/${p.id}`}>{bloqueado.get(p.id) ? <Badge tono="crit">Bloqueado</Badge> : <Badge tono="ok">Habilitado</Badge>}</Link></td>
                <td><div className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}><form id={`p-${p.id}`} action={guardar}><input type="hidden" name="id" value={p.id} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button></form><Link className="et-btn et-btn--ghost et-btn--sm" href={`/documentacion/${p.id}`}>Ver</Link><BotonEliminar id={p.id} nombre={p.nombre} action={eliminar} /></div></td>
              </tr>
            ) : (
              <tr key={p.id}><td style={{ fontWeight: 600 }}>{p.nombre}</td><td>{p.cargo}</td><td>{p.cuadrilla_id ? nombreCuadrilla.get(p.cuadrilla_id) : '—'}</td><td>{p.telefono_whatsapp ? `+${p.telefono_whatsapp}` : '—'}</td><td>{p.legajo ?? '—'}</td><td>{p.activo ? 'Sí' : 'No'}</td><td><Link href={`/documentacion/${p.id}`}>{bloqueado.get(p.id) ? <Badge tono="crit">Bloqueado</Badge> : <Badge tono="ok">Habilitado</Badge>}</Link></td><td><Link className="et-btn et-btn--ghost et-btn--sm" href={`/documentacion/${p.id}`}>Ver</Link></td></tr>
            ))}
            {puede && (
              <tr style={{ background: 'var(--surface-page)' }}>
                {fila()}
                <td colSpan={2} className="muted small">Nueva persona</td>
                <td><form id="nuevo" action={guardar}><button className="et-btn et-btn--primary et-btn--sm" type="submit">Agregar</button></form></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {perfil.roles.includes('admin') && (
        <ImportarPlanilla />
      )}
    </>
  );
}
