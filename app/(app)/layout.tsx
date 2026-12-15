import { Suspense } from 'react';
import Nav from '@/components/Nav';
import { IndicadorCarga } from '@/components/IndicadorCarga';
import { getPerfil, ROLES, tiene } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const perfil = await getPerfil();
  const sb = await supabaseServer();
  // Genera los avisos que falten y trae los del usuario: no leídos + leídos de los últimos 7 días.
  await sb.rpc('sincronizar_notificaciones');
  const desde = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: notifs } = await sb
    .from('notificaciones')
    .select('id,tipo,titulo,detalle,link,creada_en,leida_en')
    .or(`leida_en.is.null,leida_en.gte.${desde}`)
    .order('leida_en', { ascending: false, nullsFirst: true })
    .order('creada_en', { ascending: false })
    .limit(50);
  const [{ count: pendientes }, { count: renovaciones }] = await Promise.all([
    sb.from('solicitudes').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
    sb.from('documentos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente_validacion'),
  ]);
  const rol = ROLES.find((r) => perfil.roles[0] === r.id)?.nombre ?? '';
  return (
    <div className="app">
      <Nav nombre={perfil.nombre ?? perfil.email} rol={rol} pendientes={pendientes ?? 0} renovaciones={renovaciones ?? 0} esAdmin={perfil.roles.includes('admin')} puedeConfigurar={tiene(perfil, 'administracion')} notificaciones={notifs ?? []} />
      <main className="et-main">{children}</main>
      <Suspense fallback={null}><IndicadorCarga marca={Date.now()} /></Suspense>
    </div>
  );
}
