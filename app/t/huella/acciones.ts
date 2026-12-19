'use server';

import { headers } from 'next/headers';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { desbloquear, sesionTecnico } from '@/lib/app-tecnico';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Ingreso con huella (WebAuthn / passkeys). El celular firma un desafío con una llave que solo
 * se libera con la huella, la cara o el PIN del teléfono; acá se comprueba esa firma con la llave pública.
 */

const MIN_RETO = 5;

/** Dominio y origen de la página (sirven igual para el ERP real y para las versiones de prueba). */
async function sitio() {
  const h = await headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim();
  const rpID = host.split(':')[0];
  const proto = rpID === 'localhost' ? 'http' : 'https';
  return { rpID, origen: `${proto}://${host}` };
}

async function guardarReto(accesoId: number, reto: string) {
  await supabaseAdmin().from('app_accesos').update({ bio_reto: reto, bio_reto_vence: new Date(Date.now() + MIN_RETO * 60_000).toISOString() }).eq('id', accesoId);
}

async function usarReto(accesoId: number): Promise<string | null> {
  const db = supabaseAdmin();
  const { data } = await db.from('app_accesos').select('bio_reto,bio_reto_vence').eq('id', accesoId).maybeSingle();
  await db.from('app_accesos').update({ bio_reto: null, bio_reto_vence: null }).eq('id', accesoId);
  if (!data?.bio_reto || !data.bio_reto_vence || new Date(data.bio_reto_vence) < new Date()) return null;
  return data.bio_reto;
}

const VENCIDO = 'Pasó mucho tiempo. Probá de nuevo.';

/** Paso 1 de activar la huella: el servidor arma el pedido para el celular. */
export async function opcionesActivar() {
  const s = await sesionTecnico();
  if (!s || s.bloqueado) return { error: 'Tu sesión se cerró. Volvé a entrar a la app.' };
  const { rpID } = await sitio();
  const opciones = await generateRegistrationOptions({
    rpName: 'Experis Telco',
    rpID,
    userName: s.tecnico.nombre,
    userDisplayName: s.tecnico.nombre,
    userID: new TextEncoder().encode(`acceso-${s.tecnico.accesoId}`),
    attestationType: 'none',
    // Llave guardada en este celular, desbloqueada con huella, cara o PIN.
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'discouraged', userVerification: 'required' },
    preferredAuthenticatorType: 'localDevice',
  });
  await guardarReto(s.tecnico.accesoId, opciones.challenge);
  return { opciones };
}

/** Paso 2 de activar la huella: se comprueba la respuesta del celular y se guarda la llave pública. */
export async function confirmarActivar(respuesta: RegistrationResponseJSON) {
  const s = await sesionTecnico();
  if (!s || s.bloqueado) return { error: 'Tu sesión se cerró. Volvé a entrar a la app.' };
  const reto = await usarReto(s.tecnico.accesoId);
  if (!reto) return { error: VENCIDO };
  const { rpID, origen } = await sitio();
  try {
    const r = await verifyRegistrationResponse({ response: respuesta, expectedChallenge: reto, expectedOrigin: origen, expectedRPID: rpID, requireUserVerification: true });
    if (!r.verified) return { error: 'No se pudo activar. Probá de nuevo.' };
    const c = r.registrationInfo.credential;
    const db = supabaseAdmin();
    await db.from('app_accesos').update({
      bio_credencial_id: c.id,
      bio_clave_publica: isoBase64URL.fromBuffer(c.publicKey),
      bio_contador: c.counter,
      bio_activada_en: new Date().toISOString(),
    }).eq('id', s.tecnico.accesoId);
    await db.from('auditoria').insert({ actor: s.tecnico.nombre, accion: 'activó el ingreso con huella', entidad: 'personal', entidad_id: s.tecnico.nombre, detalle: {} });
    // Recién la puso: queda desbloqueada este turno.
    await desbloquear(s.tecnico.accesoId);
    return { ok: true as const };
  } catch {
    return { error: 'No se pudo activar. Probá de nuevo.' };
  }
}

/** Paso 1 de entrar con la huella. */
export async function opcionesEntrar() {
  const s = await sesionTecnico();
  if (!s?.bio) return { error: 'Este celular no tiene la huella activada.' };
  const { rpID } = await sitio();
  const opciones = await generateAuthenticationOptions({ rpID, allowCredentials: [{ id: s.bio.credencialId }], userVerification: 'required' });
  await guardarReto(s.tecnico.accesoId, opciones.challenge);
  return { opciones };
}

/** Paso 2 de entrar con la huella: si la firma es correcta, la app queda desbloqueada por el turno. */
export async function confirmarEntrar(respuesta: AuthenticationResponseJSON) {
  const s = await sesionTecnico();
  if (!s?.bio) return { error: 'Este celular no tiene la huella activada.' };
  const reto = await usarReto(s.tecnico.accesoId);
  if (!reto) return { error: VENCIDO };
  const { rpID, origen } = await sitio();
  try {
    const r = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: reto,
      expectedOrigin: origen,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: s.bio.credencialId, publicKey: isoBase64URL.toBuffer(s.bio.clavePublica), counter: s.bio.contador },
    });
    if (!r.verified) return { error: 'No se pudo comprobar. Probá de nuevo.' };
    await supabaseAdmin().from('app_accesos').update({ bio_contador: r.authenticationInfo.newCounter }).eq('id', s.tecnico.accesoId);
    await desbloquear(s.tecnico.accesoId);
    return { ok: true as const };
  } catch {
    return { error: 'No se pudo comprobar. Probá de nuevo.' };
  }
}

/** Saca la huella de este celular: la app vuelve a abrir directo, como antes. */
export async function desactivarHuella() {
  const s = await sesionTecnico();
  if (!s || s.bloqueado) return;
  const db = supabaseAdmin();
  await db.from('app_accesos').update({
    bio_credencial_id: null, bio_clave_publica: null, bio_contador: 0, bio_activada_en: null, desbloqueo_hash: null, desbloqueo_vence: null,
  }).eq('id', s.tecnico.accesoId);
  await db.from('auditoria').insert({ actor: s.tecnico.nombre, accion: 'desactivó el ingreso con huella', entidad: 'personal', entidad_id: s.tecnico.nombre, detalle: {} });
}
