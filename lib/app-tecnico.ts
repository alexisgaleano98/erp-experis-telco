import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { supabaseAdmin } from './supabase/admin';

/** Sesión de la app de técnicos: cookie propia, independiente del login del ERP. */
export const COOKIE_TECNICO = 'et_tec';
const DIAS_SESION = 400; // lo máximo que permiten los navegadores
export const DIAS_CODIGO = 7;

/** La app es solo para team leaders y torristas. */
export const CARGOS_APP = ['T. Leader', 'Torrista'];
export const puedeUsarApp = (cargo: string | null | undefined) => CARGOS_APP.includes(String(cargo ?? ''));
const MSJ_SIN_APP = 'La app es solo para team leaders y torristas. Si cambiaste de puesto, hablá con Leo o con tu supervisor.';

// Sin letras ni números que se confundan (0/O, 1/I/L).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const huella = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

/** Código de vinculación de 8 caracteres, para tipear o mandar en un link. Se muestra como "K7PQ-4XMA". */
export function nuevoCodigo() {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
}
export const verCodigo = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export const limpiarCodigo = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

export type Tecnico = { accesoId: number; id: string; nombre: string; cargo: string; cuadrilla_id: number | null };

/** Cuánto dura la app desbloqueada con la huella antes de volver a pedirla (un turno de trabajo). */
export const HORAS_DESBLOQUEO = 12;
export const COOKIE_DESBLOQUEO = 'et_tec_ok';

export type Sesion = {
  tecnico: Tecnico;
  /** El técnico activó la huella en este celular. */
  biometria: boolean;
  /** Tiene la huella activada pero todavía no la usó en este turno: hay que pedírsela. */
  bloqueado: boolean;
  bio: { credencialId: string; clavePublica: string; contador: number } | null;
};

/** Sesión de este celular (vinculado o no, bloqueado o no). null si no está vinculado. */
export async function sesionTecnico(): Promise<Sesion | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_TECNICO)?.value;
  if (!token) return null;
  const db = supabaseAdmin();
  const { data } = await db
    .from('app_accesos')
    .select('id,ultimo_uso,bio_credencial_id,bio_clave_publica,bio_contador,bio_activada_en,desbloqueo_hash,desbloqueo_vence,personal:personal_id(id,nombre,cargo,cuadrilla_id,activo)')
    .eq('token_hash', huella(token))
    .is('revocado_en', null)
    .maybeSingle();
  const p = data?.personal as unknown as { id: string; nombre: string; cargo: string; cuadrilla_id: number | null; activo: boolean } | null;
  if (!data || !p || !p.activo || !puedeUsarApp(p.cargo)) return null;
  // Marca el último uso como mucho una vez por hora.
  if (!data.ultimo_uso || Date.now() - new Date(data.ultimo_uso).getTime() > 3600_000) {
    await db.from('app_accesos').update({ ultimo_uso: new Date().toISOString() }).eq('id', data.id);
  }
  const biometria = Boolean(data.bio_activada_en && data.bio_credencial_id && data.bio_clave_publica);
  const ok = jar.get(COOKIE_DESBLOQUEO)?.value;
  const desbloqueado = Boolean(ok && data.desbloqueo_hash && data.desbloqueo_hash === huella(ok) && data.desbloqueo_vence && new Date(data.desbloqueo_vence) > new Date());
  return {
    tecnico: { accesoId: data.id, id: p.id, nombre: p.nombre, cargo: p.cargo, cuadrilla_id: p.cuadrilla_id },
    biometria,
    bloqueado: biometria && !desbloqueado,
    bio: biometria ? { credencialId: data.bio_credencial_id!, clavePublica: data.bio_clave_publica!, contador: Number(data.bio_contador ?? 0) } : null,
  };
}

/** Técnico de la sesión actual, o null si este celular no está vinculado o falta poner la huella. */
export async function tecnicoActual(): Promise<Tecnico | null> {
  const s = await sesionTecnico();
  return s && !s.bloqueado ? s.tecnico : null;
}

/** Deja la app desbloqueada en este celular por HORAS_DESBLOQUEO. */
export async function desbloquear(accesoId: number) {
  const token = crypto.randomBytes(32).toString('base64url');
  const vence = new Date(Date.now() + HORAS_DESBLOQUEO * 3600_000);
  await supabaseAdmin().from('app_accesos').update({ desbloqueo_hash: huella(token), desbloqueo_vence: vence.toISOString() }).eq('id', accesoId);
  (await cookies()).set(COOKIE_DESBLOQUEO, token, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: HORAS_DESBLOQUEO * 3600 });
}

/**
 * Usa un código de vinculación: si es válido, abre una sesión para este celular (y cierra las anteriores de esa persona).
 * Devuelve el token de sesión, o un motivo de error.
 */
export async function vincular(codigoIngresado: string, dispositivo: string | null): Promise<{ token: string; nombre: string } | { error: string }> {
  const codigo = limpiarCodigo(codigoIngresado);
  if (codigo.length !== 8) return { error: 'El código tiene 8 letras y números, como K7PQ-4XMA.' };
  const db = supabaseAdmin();
  const { data: acceso } = await db
    .from('app_accesos')
    .select('id,personal_id,codigo_vence,revocado_en,personal:personal_id(nombre,activo,cargo)')
    .eq('codigo_hash', huella(codigo))
    .maybeSingle();
  const p = acceso?.personal as unknown as { nombre: string; activo: boolean; cargo: string } | null;
  if (!acceso || acceso.revocado_en || !p?.activo) return { error: 'Ese código no es válido. Revisalo o pedí uno nuevo.' };
  if (acceso.codigo_vence && new Date(acceso.codigo_vence) < new Date()) return { error: 'Ese código venció. Pedí uno nuevo.' };
  if (!puedeUsarApp(p.cargo)) return { error: MSJ_SIN_APP };

  const token = crypto.randomBytes(32).toString('base64url');
  const ahora = new Date().toISOString();
  // Un celular por persona: las sesiones anteriores quedan cerradas.
  await db.from('app_accesos').update({ revocado_en: ahora }).eq('personal_id', acceso.personal_id).is('revocado_en', null).neq('id', acceso.id);
  const { error } = await db.from('app_accesos').update({
    codigo_hash: null, codigo_vence: null, token_hash: huella(token), vinculado_en: ahora, ultimo_uso: ahora, dispositivo: dispositivo?.slice(0, 200) ?? null,
  }).eq('id', acceso.id);
  if (error) return { error: 'No se pudo vincular. Probá de nuevo en un rato.' };
  await db.from('auditoria').insert({ actor: p.nombre, accion: 'vinculó la app', entidad: 'personal', entidad_id: p.nombre, detalle: {} });
  return { token, nombre: p.nombre };
}

export async function guardarSesion(token: string) {
  (await cookies()).set(COOKIE_TECNICO, token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: DIAS_SESION * 86400 });
}
