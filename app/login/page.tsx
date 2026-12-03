import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';

async function entrar(form: FormData) {
  'use server';
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email.includes('@') || !password) redirect('/login?error=' + encodeURIComponent('Completá mail y contraseña.'));
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) redirect('/login?error=' + encodeURIComponent('Mail o contraseña incorrectos. Si no la recordás, pedile al administrador que la reinicie.'));
  redirect('/');
}

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const q = await searchParams;
  return (
    <div style={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', background: 'var(--surface-page)' }}>
      <div
        aria-hidden
        style={{
          backgroundColor: '#3f6fc0',
          backgroundImage: "url('/login-manpower-it.jpg'), linear-gradient(160deg, #5a4fc8 0%, #3f6fc0 45%, #2f8ac4 100%)",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '58%',
            textAlign: 'center',
            color: 'rgba(255,255,255,0.88)',
            fontSize: 13,
            fontWeight: 500,
            letterSpacing: '0.28em',
            textTransform: 'uppercase',
          }}
        >
          Unidad Telco
        </div>
      </div>
      <form action={entrar} style={{ alignSelf: 'center', justifySelf: 'center', width: 'min(360px, 90%)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 28, lineHeight: '34px', fontWeight: 600 }}>Ingresá</h1>
          <p className="muted" style={{ fontSize: 13 }}>Con el mail y la contraseña que te dio el administrador.</p>
        </div>
        {q.error && <div className="flash flash--error">{q.error}</div>}
        <label className="et-field">
          <span className="et-field__label">Mail</span>
          <input className="et-input" type="email" name="email" required autoComplete="email" placeholder="nombre@empresa.com" />
        </label>
        <label className="et-field">
          <span className="et-field__label">Contraseña</span>
          <input className="et-input" type="password" name="password" required autoComplete="current-password" />
        </label>
        <button className="et-btn et-btn--primary" type="submit" style={{ justifyContent: 'center' }}>Entrar</button>
      </form>
    </div>
  );
}
