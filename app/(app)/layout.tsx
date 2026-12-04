import Nav from '@/components/Nav';
import { getPerfil, ROLES, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const perfil = await getPerfil();
  const sb = await supabaseServer();
  const [{ count: pendientes }, { count: renovaciones }] = await Promise.all([
    sb.from('solicitudes').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
    sb.from('documentos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente_validacion'),
  ]);
  const rol = ROLES.find((r) => perfil.roles[0] === r.id)?.nombre ?? '';
  return (
    <div className="app">
      <Nav nombre={perfil.nombre ?? perfil.email} rol={rol} pendientes={pendientes ?? 0} renovaciones={renovaciones ?? 0} esAdmin={perfil.roles.includes('admin')} puedeConfigurar={tiene(perfil, 'administracion')} />
      <main className="et-main">{children}</main>
    </div>
  );
}
