import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/**
 * Link de los mails (ingreso e invitación). Funciona aunque se abra en otro
 * dispositivo. Requiere ajustar las plantillas de mail en Supabase (ver guía).
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const token_hash = q.get('token_hash');
  const type = q.get('type') as EmailOtpType | null;
  if (token_hash && type) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.verifyOtp({ type, token_hash });
    if (!error) return NextResponse.redirect(new URL('/', req.url));
  }
  return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent('El link venció o ya se usó. Pedí uno nuevo.'), req.url));
}
