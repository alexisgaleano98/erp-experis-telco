import { getPerfil } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Flash, PageHead } from '@/components/ui';
import { CambiarClaveForm } from '@/components/CambiarClaveForm';

async function cambiar(form: FormData) {
  'use server';
  await getPerfil();
  const nueva = String(form.get('nueva') || '');
  if (nueva.length < 10) volver('/cuenta', { error: 'Usá al menos 10 caracteres.' });
  if (nueva !== String(form.get('repetir') || '')) volver('/cuenta', { error: 'Las dos contraseñas no coinciden.' });
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password: nueva });
  if (error) {
    // Si el pedido llega dos veces, el segundo choca con la clave ya cambiada: no es un error real.
    if (/different from the old password/i.test(error.message)) volver('/cuenta', { ok: 'Tu contraseña ya está actualizada.' });
    volver('/cuenta', { error: errorTexto(error) });
  }
  volver('/cuenta', { ok: 'Contraseña cambiada.' });
}

export default async function Cuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await getPerfil();
  const q = await searchParams;
  return (
    <>
      <PageHead eyebrow={p.email} title="Mi contraseña" />
      <Flash ok={q.ok} error={q.error} />
      <CambiarClaveForm action={cambiar} />
    </>
  );
}
