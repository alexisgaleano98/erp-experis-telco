import { createBrowserClient } from '@supabase/ssr';

/** Cliente para el navegador, con la sesión del usuario logueado (respeta los permisos). */
export function supabaseBrowser() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
