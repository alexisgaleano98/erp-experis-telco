import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';

async function entrar(form: FormData) {
  'use server';
  const email = String(form.get('email') || '').trim().toLowerCase();
  if (!email.includes('@')) redirect('/login?error=Ingresá un mail válido');
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
  });
  if (error) redirect('/login?error=' + encodeURIComponent('Ese mail no tiene acceso. Pedile al administrador que te invite.'));
  redirect('/login?enviado=' + encodeURIComponent(email));
}

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; enviado?: string }> }) {
  const q = await searchParams;
  return (
    <div style={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', background: 'var(--surface-page)' }}>
      <div style={{ background: 'var(--brand-navy)', color: 'var(--ink-on-nav)', padding: 48, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 12 }}>
        <div className="et-eyebrow" style={{ color: 'var(--brand-lavender)' }}>Experis · Unidad Telco</div>
        <div style={{ fontSize: 40, lineHeight: '44px', fontWeight: 600, letterSpacing: '-0.02em' }}>Del depósito<br />a la torre.</div>
        <div style={{ color: 'var(--ink-on-nav-muted)', fontSize: 14 }}>Sistema de gestión del proyecto Huawei AMBA</div>
      </div>
      <form action={entrar} style={{ alignSelf: 'center', justifySelf: 'center', width: 'min(360px, 90%)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <div className="et-eyebrow">Ingresar</div>
          <h1 style={{ fontSize: 28, lineHeight: '34px', fontWeight: 600, marginTop: 4 }}>Entrá con tu mail</h1>
          <p className="muted" style={{ fontSize: 13 }}>Te mandamos un link para entrar. No hace falta contraseña.</p>
        </div>
        {q.enviado && <div className="flash flash--ok">Listo. Revisá el mail de <b>{q.enviado}</b> y tocá el link (revisá también spam).</div>}
        {q.error && <div className="flash flash--error">{q.error}</div>}
        <label className="et-field">
          <span className="et-field__label">Mail</span>
          <input className="et-input" type="email" name="email" required autoComplete="email" placeholder="nombre@empresa.com" />
        </label>
        <button className="et-btn et-btn--primary" type="submit" style={{ justifyContent: 'center' }}>Mandarme el link</button>
      </form>
    </div>
  );
}
