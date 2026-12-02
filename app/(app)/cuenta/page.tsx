import { getPerfil } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { errorTexto, volver } from '@/lib/acciones';
import { Flash, PageHead } from '@/components/ui';

async function cambiar(form: FormData) {
  'use server';
  await getPerfil();
  const nueva = String(form.get('nueva') || '');
  if (nueva.length < 10) volver('/cuenta', { error: 'Usá al menos 10 caracteres.' });
  if (nueva !== String(form.get('repetir') || '')) volver('/cuenta', { error: 'Las dos contraseñas no coinciden.' });
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password: nueva });
  if (error) volver('/cuenta', { error: errorTexto(error) });
  volver('/cuenta', { ok: 'Contraseña cambiada.' });
}

export default async function Cuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const p = await getPerfil();
  const q = await searchParams;
  return (
    <>
      <PageHead eyebrow={p.email} title="Mi contraseña" />
      <Flash ok={q.ok} error={q.error} />
      <form action={cambiar} className="et-card stack" style={{ maxWidth: 420, gap: 12 }}>
        <label className="et-field"><span className="et-field__label">Contraseña nueva</span><input className="et-input" type="password" name="nueva" required minLength={10} autoComplete="new-password" /><span className="et-field__help">Mínimo 10 caracteres.</span></label>
        <label className="et-field"><span className="et-field__label">Repetila</span><input className="et-input" type="password" name="repetir" required autoComplete="new-password" /></label>
        <button className="et-btn et-btn--primary" type="submit">Cambiar contraseña</button>
      </form>
    </>
  );
}
