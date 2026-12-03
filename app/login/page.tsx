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
        style={{
          backgroundColor: '#4a62c0',
          backgroundImage: 'linear-gradient(170deg, #4a4aa8 0%, #5a58c4 18%, #4d6dc8 45%, #3a80c2 75%, #3387c5 100%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 22,
          padding: 32,
        }}
      >
        <img src="/logo-experis.svg" alt="Experis ManpowerGroup" style={{ width: 'min(380px, 70%)', height: 'auto', display: 'block' }} />
        <div
          style={{
            color: 'rgba(255,255,255,0.88)',
            fontSize: 14,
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
