import Link from 'next/link';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { getPerfil, requireRol, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { volver } from '@/lib/acciones';
import { Badge, Flash, PageHead } from '@/components/ui';
import { CARGOS_APP, DIAS_CODIGO, huella, nuevoCodigo, puedeUsarApp, verCodigo } from '@/lib/app-tecnico';
import { fecha, fechaHora } from '@/lib/format';

type Persona = { id: string; nombre: string; cargo: string; cuadrilla_id: number | null; telefono_whatsapp: string | null };
type Acceso = { id: number; personal_id: string; codigo_hash: string | null; codigo_vence: string | null; token_hash: string | null; vinculado_en: string | null; ultimo_uso: string | null; revocado_en: string | null; bio_activada_en: string | null };

/** Genera un código nuevo para una persona. Los códigos sin usar que tenía quedan anulados. */
async function generar(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion')) volver('/app-tecnicos', { error: 'No tenés permiso para dar acceso a la app.' });
  const pid = String(form.get('persona') || '');
  const db = supabaseAdmin();
  const { data: p } = await db.from('personal').select('nombre,activo,cargo').eq('id', pid).maybeSingle();
  if (!p?.activo) volver('/app-tecnicos', { error: 'Esa persona no está activa.' });
  if (!puedeUsarApp(p!.cargo)) volver('/app-tecnicos', { error: `La app es solo para team leaders y torristas: ${p!.nombre} figura como ${p!.cargo}.` });
  await db.from('app_accesos').update({ revocado_en: new Date().toISOString(), codigo_hash: null }).eq('personal_id', pid).is('token_hash', null).is('revocado_en', null);
  const codigo = nuevoCodigo();
  const { error } = await db.from('app_accesos').insert({
    personal_id: pid, codigo_hash: huella(codigo), codigo_vence: new Date(Date.now() + DIAS_CODIGO * 86400_000).toISOString(), creado_por: perfil.id,
  });
  if (error) volver('/app-tecnicos', { error: 'No se pudo generar el código.' });
  await (await supabaseServer()).rpc('auditar', { p_accion: 'generó acceso a la app', p_entidad: 'personal', p_entidad_id: p!.nombre, p_detalle: {} });
  volver(`/app-tecnicos?persona=${pid}&codigo=${codigo}`, {});
}

/** Cierra la sesión de la app en el celular de esa persona. */
async function desvincular(form: FormData) {
  'use server';
  const perfil = await getPerfil();
  if (!tiene(perfil, 'administracion')) volver('/app-tecnicos', { error: 'No tenés permiso.' });
  const pid = String(form.get('persona') || '');
  const db = supabaseAdmin();
  const { data: p } = await db.from('personal').select('nombre').eq('id', pid).maybeSingle();
  await db.from('app_accesos').update({ revocado_en: new Date().toISOString(), codigo_hash: null }).eq('personal_id', pid).is('revocado_en', null);
  await (await supabaseServer()).rpc('auditar', { p_accion: 'desvinculó la app', p_entidad: 'personal', p_entidad_id: p?.nombre ?? pid, p_detalle: {} });
  volver('/app-tecnicos', { ok: `${p?.nombre ?? 'La persona'} ya no tiene la app abierta. Para volver a entrar necesita un código nuevo.` });
}

export default async function AppTecnicos({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; persona?: string; codigo?: string }> }) {
  await requireRol('administracion');
  const q = await searchParams;
  const sb = await supabaseServer();
  const [{ data: gente }, { data: cuadrillas }, { data: accesos }] = await Promise.all([
    sb.from('personal').select('id,nombre,cargo,cuadrilla_id,telefono_whatsapp').eq('activo', true).in('cargo', CARGOS_APP).order('cargo').order('nombre'),
    sb.from('cuadrillas').select('id,nombre'),
    sb.from('app_accesos').select('id,personal_id,codigo_hash,codigo_vence,token_hash,vinculado_en,ultimo_uso,revocado_en,bio_activada_en').is('revocado_en', null),
  ]);
  const personas = (gente ?? []) as Persona[];
  const nombreCuadrilla = new Map((cuadrillas ?? []).map((c) => [c.id, c.nombre]));
  const activos = (accesos ?? []) as Acceso[];
  const sesion = new Map(activos.filter((a) => a.token_hash).map((a) => [a.personal_id, a]));
  const pendiente = new Map(activos.filter((a) => a.codigo_hash && a.codigo_vence && new Date(a.codigo_vence) > new Date()).map((a) => [a.personal_id, a]));
  const vinculados = personas.filter((p) => sesion.has(p.id)).length;

  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL || `https://${h.get('host')}`;
  const nuevo = q.persona && q.codigo ? personas.find((p) => p.id === q.persona) : undefined;
  const linkNuevo = nuevo ? `${base}/t/v/${q.codigo}` : '';
  const qr = nuevo ? await QRCode.toString(linkNuevo, { type: 'svg', margin: 1, width: 180, color: { dark: '#11102a', light: '#ffffff' } }) : '';
  const mensaje = nuevo ? `Hola ${nuevo.nombre}! Este es tu acceso a la app Experis Telco: ${linkNuevo}\nSi te pide código: ${verCodigo(q.codigo!)}\nVence en ${DIAS_CODIGO} días.` : '';

  return (
    <>
      <PageHead eyebrow="Gestión" title="App técnicos" sub={`Solo para team leaders y torristas. Cada uno entra con un código personal, una sola vez. ${vinculados} de ${personas.length} ya la tienen instalada.`}>
        <Link className="et-btn et-btn--secondary et-btn--sm" href="/t" target="_blank">Ver la app</Link>
      </PageHead>
      <Flash ok={q.ok} error={q.error} />

      {nuevo && (
        <section className="et-card" style={{ marginBottom: 16, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
          <div dangerouslySetInnerHTML={{ __html: qr }} style={{ width: 180, height: 180, flex: 'none' }} aria-label={`QR de acceso para ${nuevo.nombre}`} />
          <div style={{ flex: '1 1 320px' }} className="stack">
            <div className="et-eyebrow">Acceso nuevo · vence en {DIAS_CODIGO} días · se usa una sola vez</div>
            <h2 className="et-card__title" style={{ margin: 0 }}>{nuevo.nombre}</h2>
            <div className="app-codigo">{verCodigo(q.codigo!)}</div>
            <div className="muted small" style={{ wordBreak: 'break-all' }}>{linkNuevo}</div>
            <div className="inline">
              {nuevo.telefono_whatsapp
                ? <a className="et-btn et-btn--primary et-btn--sm" href={`https://wa.me/${nuevo.telefono_whatsapp}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
                : <span className="muted small">No tiene celular cargado: mostrale el QR o pasale el código.</span>}
              <Link className="et-btn et-btn--ghost et-btn--sm" href="/app-tecnicos">Listo</Link>
            </div>
            <div className="muted small">Android: abre el link o escanea el QR. iPhone: primero instala la app y después escribe el código. Copiá el código ahora: por seguridad no se vuelve a mostrar.</div>
          </div>
        </section>
      )}

      <div className="et-table-wrap">
        <table className="et-table">
          <thead><tr><th>Nombre</th><th>Cargo</th><th>Cuadrilla</th><th>App</th><th></th></tr></thead>
          <tbody>
            {personas.map((p) => {
              const s = sesion.get(p.id);
              const c = pendiente.get(p.id);
              return (
                <tr key={p.id} className={nuevo?.id === p.id ? 'is-selected' : undefined}>
                  <td style={{ fontWeight: 600 }}>{p.nombre}</td>
                  <td>{p.cargo}</td>
                  <td>{p.cuadrilla_id ? nombreCuadrilla.get(p.cuadrilla_id) : '—'}</td>
                  <td>{s ? <><Badge tono="ok">Instalada</Badge>{s.bio_activada_en && <span className="muted small"> · con huella</span>}<span className="muted small"> · usó la app {fechaHora(s.ultimo_uso ?? s.vinculado_en)}</span></>
                    : c ? <><Badge tono="warn">Código enviado</Badge><span className="muted small"> · vence {fecha(c.codigo_vence)}</span></>
                    : <Badge tono="neutral">Sin acceso</Badge>}</td>
                  <td>
                    <div className="inline" style={{ gap: 6, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                      <form action={generar}><input type="hidden" name="persona" value={p.id} /><button className={`et-btn et-btn--sm ${s || c ? 'et-btn--ghost' : 'et-btn--secondary'}`} type="submit">{s || c ? 'Código nuevo' : 'Dar acceso'}</button></form>
                      {s && <form action={desvincular}><input type="hidden" name="persona" value={p.id} /><button className="et-btn et-btn--ghost et-btn--sm" type="submit">Desvincular</button></form>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>Si alguien cambia o pierde el celular, generale un código nuevo: al usarlo, el celular anterior deja de tener acceso.</p>
    </>
  );
}
