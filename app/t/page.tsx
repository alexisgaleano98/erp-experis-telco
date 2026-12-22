import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_DESBLOQUEO, COOKIE_TECNICO, guardarSesion, sesionTecnico, vincular } from '@/lib/app-tecnico';
import { ActivarHuella, DesactivarHuella, EntrarConHuella, OfrecerHuella } from './huella/Huella';
import { ActivarAvisos, EstadoAvisos } from './avisos/Avisos';
import { clavesPush } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { CONDICION_DOC, ESTADOS_SOLICITUD, diasTexto, fecha } from '@/lib/format';
import { ESTADOS_VEHICULO, verPatente } from '@/lib/vehiculos';

export const dynamic = 'force-dynamic';

/** Vincula este celular con el código que se tipeó (para iPhone, donde la app instalada no comparte el link). */
async function ingresarConCodigo(form: FormData) {
  'use server';
  const r = await vincular(String(form.get('codigo') || ''), (await headers()).get('user-agent'));
  if ('error' in r) redirect(`/t?e=${encodeURIComponent(r.error)}`);
  await guardarSesion(r.token);
  redirect('/t?bienvenida=1');
}

/** "No soy yo": cierra la sesión en este celular. */
async function salir() {
  'use server';
  const jar = await cookies();
  jar.delete(COOKIE_TECNICO);
  jar.delete(COOKIE_DESBLOQUEO);
  redirect('/t');
}

const Marca = () => (
  <div className="tq-marca"><img src="/manpower-it-marca.png" alt="" width={38} height={22} /><span>Manpower IT</span></div>
);

const FormCodigo = () => (
  <form action={ingresarConCodigo} className="tq-form">
    <input name="codigo" required autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX" maxLength={12} aria-label="Código personal" className="tq-codigo" />
    <button className="tq-btn" type="submit">Ingresar</button>
  </form>
);

/** Huella activada y todavía no puesta en este turno. */
function Bloqueo({ nombre, error }: { nombre: string; error?: string }) {
  return (
    <main className="tq-ingreso">
      <Marca />
      <EntrarConHuella nombre={nombre} />
      {error && <div className="tq-alerta tq-alerta--crit">{error}</div>}
      <details className="tq-ayuda">
        <summary>¿No te anda la huella?</summary>
        <p>Pedile a Leo o a tu supervisor un código nuevo y escribilo acá. Después podés volver a activar la huella.</p>
        <FormCodigo />
      </details>
    </main>
  );
}

function Ingreso({ error }: { error?: string }) {
  return (
    <main className="tq-ingreso">
      <Marca />
      <h1>Ingresá a la app</h1>
      <p>Escribí el código personal que te pasaron. Lo usás una sola vez: después la app queda abierta en este celular.</p>
      {error && <div className="tq-alerta tq-alerta--crit">{error}</div>}
      <FormCodigo />
      <p className="tq-chico">¿No tenés código o se te venció? Pedíselo a Leo o a tu supervisor.</p>
    </main>
  );
}

const ORDEN_DOC: Record<string, number> = { vencido: 0, sin_dato: 1, por_vencer: 2, vigente: 3 };

export default async function AppTecnico({ searchParams }: { searchParams: Promise<{ e?: string; bienvenida?: string; pedido?: string; huella?: string }> }) {
  const q = await searchParams;
  const sesion = await sesionTecnico();
  if (!sesion) return <Ingreso error={q.e} />;
  const yo = sesion.tecnico;
  // Los nombres están cargados de distintas formas ("APELLIDO NOMBRE" o "Nombre Apellido"): se muestra completo, prolijo.
  const nombreLindo = yo.nombre.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());
  if (sesion.bloqueado) return <Bloqueo nombre={nombreLindo} error={q.e} />;

  const db = supabaseAdmin();
  const clave = (await clavesPush().catch(() => null))?.publica ?? '';
  const [{ data: cuad }, { data: autos }, { data: docs }, { data: pedidos }] = await Promise.all([
    yo.cuadrilla_id ? db.from('cuadrillas').select('nombre').eq('id', yo.cuadrilla_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from('vehiculos').select('id,patente,descripcion,estado,asignado_desde,cuadrilla_id,responsable_id,personal:responsable_id(nombre)').eq('activo', true)
      .or(`responsable_id.eq.${yo.id}${yo.cuadrilla_id ? `,cuadrilla_id.eq.${yo.cuadrilla_id}` : ''}`),
    db.from('v_doc_estado').select('tipo,vence,dias,condicion').eq('personal_id', yo.id),
    db.from('solicitudes').select('id,numero,creada_en,estado,solicitud_items(descripcion,talle,cantidad_pedida)').eq('solicitante_id', yo.id).order('creada_en', { ascending: false }).limit(5),
  ]);

  const propio = (autos ?? []).find((v) => v.responsable_id === yo.id);
  const deCuadrilla = !propio ? (autos ?? []).find((v) => v.cuadrilla_id === yo.cuadrilla_id) : undefined;
  const documentos = (docs ?? []).sort((a, b) => (ORDEN_DOC[a.condicion] ?? 9) - (ORDEN_DOC[b.condicion] ?? 9) || String(a.vence ?? '').localeCompare(String(b.vence ?? '')));
  const aRevisar = documentos.filter((d) => d.condicion !== 'vigente').length;

  return (
    <main className="tq-app">
      {!sesion.biometria && <ActivarHuella nombre={nombreLindo} />}
      <header className="tq-head">
        <Marca />
        <h1><small>Hola,</small> {nombreLindo}</h1>
        <p>{yo.cargo === 'T. Leader' ? 'Team leader' : yo.cargo}{cuad ? ` · ${cuad.nombre}` : ''}</p>
      </header>

      {q.bienvenida && <div className="tq-alerta tq-alerta--ok">Listo, este celular quedó vinculado a tu nombre.</div>}
      {q.huella && <div className="tq-alerta tq-alerta--ok">Listo, la huella quedó activada. La próxima vez que abras la app te la va a pedir.</div>}
      {q.pedido && <div className="tq-alerta tq-alerta--ok">Pedido {q.pedido} enviado. Queda pendiente de autorización: lo vas a ver abajo en Mis pedidos.</div>}

      {clave && <ActivarAvisos clave={clave} />}
      <div className="tq-accion"><Link href="/t/pedir" className="tq-btn tq-btn--bloque">＋ Pedir EPP o herramienta</Link></div>

      <section className="tq-card">
        <h2>Mi vehículo</h2>
        {propio ? (
          <>
            <div className="tq-fila"><span className="veh-chapa veh-chapa--lg">{verPatente(propio.patente)}</span><span className={`tq-estado tq-estado--${ESTADOS_VEHICULO[propio.estado]?.tono ?? 'ok'}`}>{ESTADOS_VEHICULO[propio.estado]?.label ?? propio.estado}</span></div>
            <p>{propio.descripcion ?? 'Vehículo'}</p>
            <p className="tq-chico">Lo tenés a cargo{propio.asignado_desde ? ` desde el ${fecha(propio.asignado_desde)}` : ''}.</p>
          </>
        ) : deCuadrilla ? (
          <>
            <div className="tq-fila"><span className="veh-chapa veh-chapa--lg">{verPatente(deCuadrilla.patente)}</span></div>
            <p>{deCuadrilla.descripcion ?? 'Vehículo'} de tu cuadrilla.</p>
            <p className="tq-chico">Lo tiene a cargo {(deCuadrilla.personal as unknown as { nombre: string } | null)?.nombre ?? 'nadie todavía'}.</p>
          </>
        ) : <p className="tq-chico">No tenés un vehículo a cargo.</p>}
      </section>

      <section className="tq-card">
        <h2>Mis documentos {documentos.length > 0 && <span className={`tq-estado tq-estado--${aRevisar ? 'warn' : 'ok'}`}>{aRevisar ? `${aRevisar} para revisar` : 'Todo al día'}</span>}</h2>
        {documentos.length ? (
          <ul className="tq-lista">
            {documentos.map((d) => (
              <li key={d.tipo}>
                <span className={`tq-punto tq-punto--${CONDICION_DOC[d.condicion]?.tono ?? 'ok'}`} aria-hidden />
                <span className="tq-lista__txt"><b>{d.tipo}</b><small>{d.vence ? `Vence el ${fecha(d.vence)}` : ''}</small></span>
                <span className={`tq-lista__der tq-txt--${CONDICION_DOC[d.condicion]?.tono ?? 'ok'}`}>{diasTexto(d.dias, d.condicion)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="tq-chico">No hay documentos cargados.</p>}
      </section>

      <section className="tq-card">
        <h2>Mis pedidos de EPP</h2>
        {pedidos?.length ? (
          <ul className="tq-lista">
            {pedidos.map((s) => {
              const items = (s.solicitud_items ?? []) as { descripcion: string; talle: string | null; cantidad_pedida: number }[];
              const est = ESTADOS_SOLICITUD[s.estado] ?? { label: s.estado, tono: 'neutral' };
              return (
                <li key={s.id}>
                  <span className="tq-lista__txt"><b>{s.numero} · {fecha(s.creada_en)}</b><small>{items.map((i) => `${i.cantidad_pedida} ${i.descripcion}${i.talle ? ` (${i.talle})` : ''}`).join(', ')}</small></span>
                  <span className={`tq-estado tq-estado--${est.tono}`}>{est.label}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="tq-chico">Todavía no hiciste pedidos.</p>}
      </section>

      <footer className="tq-pie">
        <p>Versión de prueba. Pronto vas a poder recibir el vehículo y subir tus documentos desde acá.</p>
        <p>¿Algo no está bien? Avisale a Leo o a tu supervisor.</p>
        {sesion.biometria ? <p><DesactivarHuella /></p> : <OfrecerHuella />}
        {clave && <EstadoAvisos clave={clave} />}
        <form action={salir}><button type="submit" className="tq-link">No soy yo: salir de este celular</button></form>
      </footer>
    </main>
  );
}
