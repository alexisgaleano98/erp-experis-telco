import { requireRol, ROLES, type Rol } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { Flash, PageHead } from '@/components/ui';
import { generarClave, leerUnaVez, mostrarUnaVez } from '@/lib/clave';
import { EnviarClaveMail } from '@/components/EnviarClaveMail';
import { headers } from 'next/headers';

const rolesDe = (form: FormData) => ROLES.map((r) => r.id).filter((r) => form.get(`rol_${r}`) === 'on');

async function guardar(form: FormData) {
  'use server';
  await requireRol('admin');
  const sb = await supabaseServer();
  const { error } = await sb.rpc('asignar_roles', { p_usuario: String(form.get('id')), p_roles: rolesDe(form), p_activo: form.get('activo') === 'on' });
  if (error) volver('/usuarios', { error: errorTexto(error) });
  volver('/usuarios', { ok: 'Permisos actualizados.' });
}

async function crear(form: FormData) {
  'use server';
  await requireRol('admin');
  const email = String(form.get('email') || '').trim().toLowerCase();
  const nombre = String(form.get('nombre') || '').trim();
  const roles = rolesDe(form);
  if (!email.includes('@') || roles.length === 0) volver('/usuarios', { error: 'Poné el mail y al menos un rol.' });
  const clave = generarClave();
  const { data, error } = await supabaseAdmin().auth.admin.createUser({ email, password: clave, email_confirm: true, user_metadata: { nombre } });
  if (error || !data.user) volver('/usuarios', { error: 'No se pudo crear: ' + errorTexto(error) });
  if (nombre) await supabaseAdmin().from('profiles').update({ nombre }).eq('id', data.user!.id);
  const sb = await supabaseServer();
  const { error: e2 } = await sb.rpc('asignar_roles', { p_usuario: data.user!.id, p_roles: roles, p_activo: true });
  if (e2) volver('/usuarios', { error: errorTexto(e2) });
  await mostrarUnaVez({ email, clave, nombre: nombre || undefined });
  volver('/usuarios', { ok: `Usuario ${email} creado.` });
}

async function reiniciar(form: FormData) {
  'use server';
  await requireRol('admin');
  const id = String(form.get('id') || '');
  if (!id) volver('/usuarios', { error: 'No se encontró el usuario.' });
  // El mail se toma de la base (no del botón), así nunca llega vacío.
  const { data: u, error: eU } = await supabaseAdmin().auth.admin.getUserById(id);
  const email = u?.user?.email;
  if (eU || !email) volver('/usuarios', { error: 'No se encontró el mail de ese usuario.' });
  const clave = generarClave();
  const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: clave });
  if (error) volver('/usuarios', { error: errorTexto(error) });
  await (await supabaseServer()).rpc('auditar', { p_accion: 'reinició contraseña', p_entidad: 'usuario', p_entidad_id: email, p_detalle: {} });
  await mostrarUnaVez({ email, clave, nombre: String(form.get('nombre') || '') || undefined, reinicio: true });
  volver('/usuarios', { ok: 'Contraseña reiniciada.' });
}

type U = { id: string; email: string; nombre: string | null; roles: Rol[]; activo: boolean; creado_en: string };

const PERMISOS: [string, string][] = [
  ['Administrador', 'Todo, incluidos usuarios, configuración e importación.'],
  ['Aprobador', 'Autoriza o rechaza solicitudes de EPP y herramientas.'],
  ['Depósito', 'Entrega lo autorizado, registra compras que llegan, maneja stock y valida la constancia de EPP.'],
  ['EHS', 'Valida y carga apto médico, capacitaciones y planilla de torrista.'],
  ['Administración', 'Carga y edita personal; valida el DNI.'],
  ['Consulta', 'Solo mira.'],
];

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const yo = await requireRol('admin');
  const q = await searchParams;
  const clave = await leerUnaVez();
  const h = await headers();
  const urlLogin = `https://${h.get('x-forwarded-host') ?? h.get('host')}/login`;
  const sb = await supabaseServer();
  const { data } = await sb.from('profiles').select('*').order('creado_en');
  const usuarios = (data ?? []) as U[];
  const checks = (u?: U) => (
    <div className="inline" style={{ gap: 12 }}>
      {ROLES.map((r) => (
        <label key={r.id} className="inline" style={{ gap: 4, fontSize: 13 }}>
          <input type="checkbox" name={`rol_${r.id}`} defaultChecked={u?.roles.includes(r.id)} disabled={u?.id === yo.id && r.id === 'admin'} />{r.nombre}
          {u?.id === yo.id && r.id === 'admin' ? <input type="hidden" name="rol_admin" value="on" /> : null}
        </label>
      ))}
    </div>
  );
  return (
    <>
      <PageHead eyebrow="Gestión · solo administrador" title="Usuarios y permisos" sub="Entran con mail y contraseña. Vos les creás el usuario y les pasás la contraseña temporal. Los team leaders no necesitan usuario: usan el bot." />
      <Flash ok={q.ok} error={q.error} />
      {clave && q.ok && <div className="et-alert et-alert--warn"><div><div className="et-alert__title">Pasale estos datos por un canal privado (se muestran solo ahora)</div><div className="et-alert__body et-code" style={{ fontSize: 15 }}>{clave.email} · contraseña temporal{clave.reinicio ? ' nueva' : ''}: {clave.clave}</div><div className="small" style={{ marginTop: 4 }}>En su primer ingreso conviene que la cambie desde “Mi contraseña”.</div><EnviarClaveMail datos={clave} urlLogin={urlLogin} /></div></div>}
      <div className="row">
        <div className="grow stack">
          {usuarios.map((u) => (
            <form key={u.id} action={guardar} className="et-card stack" style={{ gap: 10, padding: 16, opacity: u.activo ? 1 : 0.6 }}>
              <input type="hidden" name="id" value={u.id} />
              <input type="hidden" name="nombre" value={u.nombre ?? ''} />
              <div className="inline" style={{ justifyContent: 'space-between' }}>
                <div><b>{u.nombre ?? u.email}</b> <span className="muted small">{u.email} · desde {fechaHora(u.creado_en)}</span></div>
                <label className="inline small" style={{ gap: 4 }}><input type="checkbox" name="activo" defaultChecked={u.activo} disabled={u.id === yo.id} />Activo{u.id === yo.id ? <input type="hidden" name="activo" value="on" /> : null}</label>
              </div>
              {checks(u)}
              <div className="inline"><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button>{u.id !== yo.id && <button className="et-btn et-btn--ghost et-btn--sm" type="submit" formAction={reiniciar}>Reiniciar contraseña</button>}</div>
            </form>
          ))}
        </div>
        <aside className="side stack">
          <form action={crear} className="et-card stack" style={{ gap: 12 }}>
            <div className="et-eyebrow">Crear usuario</div>
            <label className="et-field"><span className="et-field__label">Nombre</span><input className="et-input" name="nombre" /></label>
            <label className="et-field"><span className="et-field__label">Mail</span><input className="et-input" name="email" type="email" required /></label>
            {checks()}
            <button className="et-btn et-btn--primary" type="submit">Crear usuario</button>
          </form>
          <div className="et-card stack" style={{ gap: 8 }}>
            <div className="et-eyebrow" style={{ color: 'var(--ink-muted)' }}>Qué puede hacer cada rol</div>
            {PERMISOS.map(([r, t]) => <div key={r} className="small"><b>{r}:</b> {t}</div>)}
            <div className="small muted">Todos los usuarios activos pueden ver la información.</div>
          </div>
        </aside>
      </div>
    </>
  );
}
