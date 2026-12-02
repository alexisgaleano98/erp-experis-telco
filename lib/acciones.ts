import { redirect } from 'next/navigation';

/** Vuelve a la página con un mensaje de éxito o error. */
export function volver(ruta: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams();
  if (msg.ok) q.set('ok', msg.ok);
  if (msg.error) q.set('error', msg.error);
  redirect(`${ruta}${ruta.includes('?') ? '&' : '?'}${q.toString()}`);
}

/** Mensaje legible de un error de Supabase / Postgres. */
export function errorTexto(e: unknown) {
  const m = (e as { message?: string })?.message ?? String(e);
  return m.replace(/^.*?ERROR:\s*/, '').slice(0, 200);
}
