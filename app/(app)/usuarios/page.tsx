import { requireRol, ROLES, type Rol } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { fechaHora } from '@/lib/format';
import { errorTexto, volver } from '@/lib/acciones';
import { Flash, PageHead } from '@/components/ui';

const rolesDe = (form: FormData) => ROLES.map((r) => r.id).filter((r) => form.get(`rol_${r}`) === 'on');

async function guardar(form: FormData) {
  'use server';
  await requireRol('admin');
  const sb = await supabaseServer();
  const { error } = await sb.rpc('asignar_roles', { p_usuario: String(form.get('id')), p_roles: rolesDe(form), p_activo: form.get('activo') === 'on' });
  if (error) volver('/usuarios', { error: errorTexto(error) });
  volver('/usuarios', { ok: 'Permisos actualizados.' });
}

async function invitar(form: FormData) {
  'use server';
  await requireRol('admin');
  const email = String(form.get('email') || '').trim().toLowerCase();
  const nombre = String(form.get('nombre') || '').trim();
  const roles = rolesDe(form);
  if (!email.includes('@') || roles.length === 0) volver('/usuarios', { error: 'Poné el mail y al menos un rol.' });
  const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(email, { data: { nombre }, redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback` });
  if (error || !data.user) volver('/usuarios', { error: 'No se pudo invitar: ' + errorTexto(error) });
  const sb = await supabaseServer();
  if (nombre) await supabaseAdmin().from('profiles').update({ nombre }).eq('id', data.user!.id);
  const { error: e2 } = await sb.rpc('asignar_roles', { p_usuario: data.user!.id, p_roles: roles, p_activo: true });
  if (e2) volver('/usuarios', { error: errorTexto(e2) });
  volver('/usuarios', { ok: `Invitación enviada a ${email}.` });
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
      <PageHead eyebrow="Gestión · solo administrador" title="Usuarios y permisos" sub="Entran con su mail, sin contraseña. Los team leaders no necesitan usuario: usan el bot." />
      <Flash ok={q.ok} error={q.error} />
      <div className="row">
        <div className="grow stack">
          {usuarios.map((u) => (
            <form key={u.id} action={guardar} className="et-card stack" style={{ gap: 10, padding: 16, opacity: u.activo ? 1 : 0.6 }}>
              <input type="hidden" name="id" value={u.id} />
              <div className="inline" style={{ justifyContent: 'space-between' }}>
                <div><b>{u.nombre ?? u.email}</b> <span className="muted small">{u.email} · desde {fechaHora(u.creado_en)}</span></div>
                <label className="inline small" style={{ gap: 4 }}><input type="checkbox" name="activo" defaultChecked={u.activo} disabled={u.id === yo.id} />Activo{u.id === yo.id ? <input type="hidden" name="activo" value="on" /> : null}</label>
              </div>
              {checks(u)}
              <div><button className="et-btn et-btn--secondary et-btn--sm" type="submit">Guardar</button></div>
            </form>
          ))}
        </div>
        <aside className="side stack">
          <form action={invitar} className="et-card stack" style={{ gap: 12 }}>
            <div className="et-eyebrow">Invitar usuario</div>
            <label className="et-field"><span className="et-field__label">Nombre</span><input className="et-input" name="nombre" /></label>
            <label className="et-field"><span className="et-field__label">Mail</span><input className="et-input" name="email" type="email" required /></label>
            {checks()}
            <button className="et-btn et-btn--primary" type="submit">Mandar invitación</button>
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
