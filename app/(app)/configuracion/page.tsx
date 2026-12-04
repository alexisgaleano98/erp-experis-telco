import { requireRol } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Flash, PageHead } from '@/components/ui';

const VALIDADORES = [['ehs', 'EHS'], ['administracion', 'Administración'], ['deposito', 'Depósito'], ['admin', 'Administrador']];
const CARGOS = ['T. Leader', 'Torrista', 'Installer', 'Chofer', 'Otro'];

async function guardarTipo(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const id = form.get('id') ? Number(form.get('id')) : null;
  const cargos = CARGOS.filter((c) => form.get(`cargo_${c}`) === 'on');
  const datos = {
    nombre: String(form.get('nombre') || '').trim(),
    vigencia_meses: form.get('vigencia') ? Number(form.get('vigencia')) : null,
    avisos_dias: String(form.get('avisos') || '').split(/[,\s]+/).map(Number).filter((n) => n > 0).sort((a, b) => b - a),
    rol_validador: String(form.get('validador')),
    bloquea: form.get('bloquea') === 'on',
    activo: id ? form.get('activo') === 'on' : true,
    aplica_a_cargos: cargos.length === 0 || cargos.length === CARGOS.length ? null : cargos,
  };
  const sb = await supabaseServer();
  const { error } = id ? await sb.from('tipos_documento').update(datos).eq('id', id) : await sb.from('tipos_documento').insert({ ...datos, orden: 99 });
  if (error) volver('/configuracion', { error: errorTexto(error) });
  await sb.rpc('auditar', { p_accion: id ? 'cambió tipo de documento' : 'agregó tipo de documento', p_entidad: 'configuración', p_entidad_id: datos.nombre, p_detalle: datos });
  volver('/configuracion', { ok: 'Guardado.' });
}

async function guardarCuadrilla(form: FormData) {
  'use server';
  await requireRol('admin', 'administracion');
  const id = form.get('id') ? Number(form.get('id')) : null;
  const sb = await supabaseServer();
  const nombre = String(form.get('nombre') || '').trim();
  const { error } = id ? await sb.from('cuadrillas').update({ nombre, activa: form.get('activa') === 'on' }).eq('id', id) : await sb.from('cuadrillas').insert({ nombre });
  if (error) volver('/configuracion', { error: errorTexto(error) });
  volver('/configuracion', { ok: 'Guardado.' });
}

type T = { id: number; nombre: string; aplica_a_cargos: string[] | null; vigencia_meses: number | null; avisos_dias: number[]; rol_validador: string; bloquea: boolean; activo: boolean };

export default async function Configuracion({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireRol('admin', 'administracion');
  const q = await searchParams;
  const sb = await supabaseServer();
  const [{ data: tipos }, { data: cuadrillas }] = await Promise.all([
    sb.from('tipos_documento').select('*').order('orden'),
    sb.from('cuadrillas').select('*').order('nombre'),
  ]);
  const formTipo = (t?: T) => (
    <form key={t?.id ?? 'nuevo'} action={guardarTipo} className="et-card stack" style={{ gap: 10, padding: 16 }}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="inline" style={{ alignItems: 'flex-end' }}>
        <label className="et-field" style={{ flex: 2, minWidth: 180 }}><span className="et-field__label">{t ? 'Documento' : 'Nuevo tipo de documento'}</span><input className="et-input" name="nombre" required defaultValue={t?.nombre} placeholder="Ej.: Licencia de conducir" /></label>
        <label className="et-field"><span className="et-field__label">Vigencia (meses)</span><input className="et-input" name="vigencia" type="number" min={1} defaultValue={t?.vigencia_meses ?? ''} style={{ width: 110 }} /></label>
        <label className="et-field"><span className="et-field__label">Avisar (días antes)</span><input className="et-input" name="avisos" defaultValue={(t?.avisos_dias ?? [30, 15, 7]).join(', ')} style={{ width: 130 }} /></label>
        <label className="et-field"><span className="et-field__label">Valida</span><select className="et-select" name="validador" defaultValue={t?.rol_validador ?? 'ehs'}>{VALIDADORES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="inline small" style={{ gap: 12 }}>
        <span className="muted">Aplica a:</span>
        {CARGOS.map((c) => <label key={c} className="inline" style={{ gap: 4 }}><input type="checkbox" name={`cargo_${c}`} defaultChecked={!t?.aplica_a_cargos || t.aplica_a_cargos.includes(c)} />{c}</label>)}
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <label className="inline" style={{ gap: 4 }}><input type="checkbox" name="bloquea" defaultChecked={t?.bloquea ?? true} />Vencido bloquea para campo</label>
        {t && <label className="inline" style={{ gap: 4 }}><input type="checkbox" name="activo" defaultChecked={t.activo} />Activo</label>}
        <button className="et-btn et-btn--secondary et-btn--sm" type="submit" style={{ marginLeft: 'auto' }}>{t ? 'Guardar' : 'Agregar'}</button>
      </div>
    </form>
  );
  return (
    <>
      <PageHead eyebrow="Personal · documentación" title="Configuración" sub="Tipos de documento (licencias, aptos, capacitaciones), sus vencimientos y avisos, y las cuadrillas." />
      <Flash ok={q.ok} error={q.error} />
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Tipos de documento y avisos</h2>
      <div className="stack" style={{ gap: 12 }}>{((tipos ?? []) as T[]).map((t) => formTipo(t))}{formTipo()}</div>
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Cuadrillas</h2>
      <div className="et-card inline" style={{ gap: 8 }}>
        {(cuadrillas ?? []).map((c) => (
          <form key={c.id} action={guardarCuadrilla} className="inline" style={{ gap: 4 }}>
            <input type="hidden" name="id" value={c.id} />
            <input className="et-input" name="nombre" defaultValue={c.nombre} style={{ height: 32, width: 140 }} aria-label="Nombre de la cuadrilla" />
            <input type="checkbox" name="activa" defaultChecked={c.activa} aria-label="Activa" />
            <button className="et-btn et-btn--ghost et-btn--sm" type="submit">OK</button>
          </form>
        ))}
        <form action={guardarCuadrilla} className="inline" style={{ gap: 4 }}>
          <input className="et-input" name="nombre" required placeholder="Nueva cuadrilla" style={{ height: 32, width: 140 }} aria-label="Nueva cuadrilla" />
          <button className="et-btn et-btn--secondary et-btn--sm" type="submit">Agregar</button>
        </form>
      </div>
    </>
  );
}
