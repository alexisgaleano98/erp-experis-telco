import { createClient } from '@supabase/supabase-js';

/**
 * Cliente con la clave de servicio: SALTEA los permisos.
 * Solo para el bot de WhatsApp, la tarea diaria y acciones que ya verificaron el rol.
 * Nunca se usa en el navegador.
 */
export function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
