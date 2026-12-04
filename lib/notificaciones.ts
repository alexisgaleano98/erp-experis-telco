'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from './supabase/server';

/** Marca una notificación propia como leída. */
export async function marcarLeida(id: number) {
  const sb = await supabaseServer();
  await sb.from('notificaciones').update({ leida_en: new Date().toISOString() }).eq('id', id).is('leida_en', null);
  revalidatePath('/', 'layout');
}

/** Marca todas las notificaciones propias como leídas. */
export async function marcarTodasLeidas() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  await sb.from('notificaciones').update({ leida_en: new Date().toISOString() }).eq('usuario_id', user.id).is('leida_en', null);
  revalidatePath('/', 'layout');
}
