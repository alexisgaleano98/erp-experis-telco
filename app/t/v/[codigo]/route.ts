import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_TECNICO, vincular } from '@/lib/app-tecnico';

/** Link personal de vinculación: /t/v/K7PQ4XMA. Si el código sirve, deja este celular con la sesión abierta. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const r = await vincular(codigo, req.headers.get('user-agent'));
  const url = req.nextUrl.clone();
  url.pathname = '/t';
  url.search = '';
  if ('error' in r) {
    url.searchParams.set('e', r.error);
    return NextResponse.redirect(url);
  }
  url.searchParams.set('bienvenida', '1');
  const res = NextResponse.redirect(url);
  res.cookies.set(COOKIE_TECNICO, r.token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 400 * 86400 });
  return res;
}
