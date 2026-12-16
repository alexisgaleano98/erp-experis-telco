import { getPerfil, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Badge, Flash, PageHead } from '@/components/ui';
import { GuardarTodo } from '@/components/GuardarTodo';
import { BotonEliminar } from '@/components/BotonEliminar';
import { filasDe } from '@/lib/filas';

const talles = (v: FormDataEntryValue | null) => String(v || '').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean);

type SB = Awaited<ReturnType<typeof supabaseServer>>;

async function guardarUno(sb: SB, form: FormData) {
  const id = Number(form.get('id'));
  const datos = {
    stock: Number(form.get('stock')), stock_minimo: Number(form.get('minimo')),
    ubicacion: String(form.get('ubicacion') || '') || null, talles: talles(form.get('talles')), activo: form.get('activo') === 'on',
  };
  const { error } = await sb.from('catalogo_items').update(datos).eq('id', id);
  if (error) return errorTexto(error);
  await sb.rpc('auditar', { p_accion: 'actualizó stock', p_entidad: 'catálogo', p_entidad_id: String(id), p_detalle: datos });
  return null;
}

async function guardar(form: FormData) {
  'use server';
  const error = await guardarUno(await supabaseServer(), form);
  if (error) volver('/catalogo', { error });
  volver('/catalogo', { ok: 'Guardado.' });
}

/** "Guardar todo": guarda de una todos los ítems que se modificaron. */
async function guardarTodo(form: FormData) {
  'use server';
  const filas = filasDe(form);
  if (!filas.length) volver('/catalogo', { error: 'No había cambios para guardar.' });
  const sb = await supabaseServer();
  let ok = 0;
  const errores: string[] = [];
  for (const f of filas) {
    const e = await guardarUno(sb, f);
    if (e) errores.push(`${f.get('nombre') || 'ítem ' + f.get('id')}: ${e}`); else ok++;
  }
  const hecho = ok ? `Se guardaron ${ok} ítem${ok > 1 ? 's' : ''}.` : '';
  if (errores.length) volver('/catalogo', { ok: hecho || undefined, error: `No se pudo guardar: ${errores.join(' · ')}`.slice(0, 600) });
  volver('/catalogo', { ok: hecho });
}

/** Elimina un ítem del catálogo. Si ya figura en alguna solicitud, no se puede borrar y queda inactivo (deja de aparecer en el bot). */
async function eliminar(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'deposito')) volver('/catalogo', { error: 'No tenés permiso para eliminar ítems.' });
  const id = Number(form.get('id'));
  const sb = await supabaseServer();
  const { data: it } = await sb.from('catalogo_items').select('nombre').eq('id', id).maybeSingle();
  if (!it) volver('/catalogo', { error: 'Ese ítem ya no existe.' });
  const { error } = await sb.from('catalogo_items').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      await sb.from('catalogo_items').update({ activo: false }).eq('id', id);
      await sb.rpc('auditar', { p_accion: 'desactivó ítem', p_entidad: 'catálogo', p_entidad_id: it!.nombre, p_detalle: {} });
      volver('/catalogo', { ok: `“${it!.nombre}” ya figura en solicitudes, así que no se puede borrar: lo dejé inactivo y ya no aparece en el bot.` });
    }
    volver('/catalogo', { error: errorTexto(error) });
  }
  await sb.rpc('auditar', { p_accion: 'eliminó ítem', p_entidad: 'catálogo', p_entidad_id: it!.nombre, p_detalle: {} });
  volver('/catalogo', { ok: `“${it!.nombre}” eliminado.` });
}

async function crear(form: FormData) {
  'use server';
  const sb = await supabaseServer();
  const { error } = await sb.from('catalogo_items').insert({
    nombre: String(form.get('nombre') || '').trim(), tipo: String(form.get('tipo')), talles: talles(form.get('talles')),
    stock: Number(form.get('stock') || 0), stock_minimo: Number(form.get('minimo') || 0),
  });
  if (error) volver('/catalogo', { error: errorTexto(error) });
  volver('/catalogo', { ok: 'Ítem agregado. Ya aparece en el bot.' });
}

type It = { id: number; nombre: string; tipo: string; talles: string[]; stock: number; stock_minimo: number; ubicacion: string | null; activo: boolean };

export default async function Catalogo({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const perfil = await getPerfil();
  const q = await searchParams;
  const puede = tiene(perfil, 'deposito');
  const sb = await supabaseServer();
  const { data } = await sb.from('catalogo_items').select('*').order('tipo').order('nombre');
  const items = (data ?? []) as It[];
  return (
    <>
      <PageHead eyebrow="Depósito" title="Catálogo y stock de EPP y herramientas" sub="Lo que está activo aparece en el menú del bot. El stock baja solo al autorizar desde stock." />
      <Flash ok={q.ok} error={q.error} />
      <div className="et-table-wrap">
        <table className="et-table">
          <thead><tr><th>Ítem</th><th>Tipo</th><th>Talles (separados por coma)</th><th className="is-num">Stock</th><th className="is-num">Mínimo</th><th>Ubicación</th><th>Activo</th><th></th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td style={{ fontWeight: 600 }}>{i.nombre} {i.stock < i.stock_minimo && i.activo ? <Badge tono={i.stock === 0 ? 'crit' : 'warn'}>{i.stock === 0 ? 'Sin stock' : 'Bajo mínimo'}</Badge> : null}</td>
                <td>{i.tipo}</td>
                {puede ? (
                  <>
                    <td><input form={`f${i.id}`} className="et-input" name="talles" defaultValue={i.talles.join(', ')} style={{ height: 32, width: 180 }} aria-label="Talles" /></td>
                    <td className="is-num"><input form={`f${i.id}`} className="et-input" name="stock" type="number" min={0} defaultValue={i.stock} style={{ height: 32, width: 72, textAlign: 'right' }} aria-label="Stock" /></td>
                    <td className="is-num"><input form={`f${i.id}`} className="et-input" name="minimo" type="number" min={0} defaultValue={i.stock_minimo} style={{ height: 32, width: 72, textAlign: 'right' }} aria-label="Mínimo" /></td>
                    <td><input form={`f${i.id}`} className="et-input" name="ubicacion" defaultValue={i.ubicacion ?? ''} style={{ height: 32, width: 120 }} aria-label="Ubicación" /></td>
                    <td><input form={`f${i.id}`} type="checkbox" name="activo" defaultChecked={i.activo} aria-label="Activo" /></td>
                    <td><div className="inline" style={{ gap: 6, flexWrap: 'nowrap' }}><form id={`f${i.id}`} data-fila={i.id} action={guardar}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="nombre" value={i.nombre} /><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button></form><BotonEliminar id={i.id} nombre={i.nombre} action={eliminar} mensaje={`¿Eliminar “${i.nombre}” del catálogo?\n\nNo se puede deshacer. Si ya se pidió en alguna solicitud, en vez de borrarlo lo dejo inactivo para no perder el historial.\n\nSi solo querés que no aparezca en el bot, alcanza con destildar "Activo" y guardar.`} /></div></td>
                  </>
                ) : (
                  <><td>{i.talles.join(', ') || '—'}</td><td className="is-num">{i.stock}</td><td className="is-num">{i.stock_minimo}</td><td>{i.ubicacion ?? '—'}</td><td>{i.activo ? 'Sí' : 'No'}</td><td /></>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {puede && <GuardarTodo action={guardarTodo} marca={Date.now()} />}
      {puede && (
        <form action={crear} className="et-card inline" style={{ alignItems: 'flex-end' }}>
          <label className="et-field" style={{ flex: 2, minWidth: 200 }}><span className="et-field__label">Nuevo ítem</span><input className="et-input" name="nombre" required placeholder="Ej.: Arnés tipo paracaidista" /></label>
          <label className="et-field"><span className="et-field__label">Tipo</span><select className="et-select" name="tipo"><option>EPP</option><option>Herramienta</option></select></label>
          <label className="et-field"><span className="et-field__label">Talles</span><input className="et-input" name="talles" placeholder="S, M, L" style={{ width: 120 }} /></label>
          <label className="et-field"><span className="et-field__label">Stock</span><input className="et-input" name="stock" type="number" min={0} defaultValue={0} style={{ width: 80 }} /></label>
          <label className="et-field"><span className="et-field__label">Mínimo</span><input className="et-input" name="minimo" type="number" min={0} defaultValue={0} style={{ width: 80 }} /></label>
          <button className="et-btn et-btn--primary" type="submit">Agregar</button>
        </form>
      )}
    </>
  );
}
