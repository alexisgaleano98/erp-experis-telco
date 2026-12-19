'use server';

import { headers } from 'next/headers';
import { tecnicoActual } from '@/lib/app-tecnico';
import { supabaseAdmin } from '@/lib/supabase/admin';

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Guarda la "dirección" de avisos de este celular para el técnico de la sesión. */
export async function guardarSuscripcion(sub: Sub) {
  const yo = await tecnicoActual();
  if (!yo) return { error: 'Tu sesión se cerró. Volvé a entrar a la app.' };
  if (!sub?.endpoint?.startsWith('https://') || !sub.keys?.p256dh || !sub.keys?.auth) return { error: 'El celular no devolvió los datos de avisos.' };
  const db = supabaseAdmin();
  const { error } = await db.from('push_suscripciones').upsert({
    acceso_id: yo.accesoId, personal_id: yo.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth,
    dispositivo: ((await headers()).get('user-agent') ?? '').slice(0, 200), ultimo_error: null,
  }, { onConflict: 'endpoint' });
  if (error) return { error: 'No se pudieron activar los avisos. Probá de nuevo.' };
  return { ok: true as const };
}

/** Deja de mandar avisos a este celular. */
export async function quitarSuscripcion(endpoint: string) {
  const yo = await tecnicoActual();
  if (!yo || !endpoint) return;
  await supabaseAdmin().from('push_suscripciones').delete().eq('endpoint', endpoint).eq('personal_id', yo.id);
}
