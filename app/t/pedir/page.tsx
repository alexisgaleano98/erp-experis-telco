import Link from 'next/link';
import { redirect } from 'next/navigation';
import { tecnicoActual } from '@/lib/app-tecnico';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { PedidoForm } from './PedidoForm';

export const dynamic = 'force-dynamic';

export default async function Pedir() {
  const yo = await tecnicoActual();
  if (!yo) redirect('/t');
  const db = supabaseAdmin();
  const [{ data: catalogo }, { data: equipo }] = await Promise.all([
    db.from('catalogo_items').select('id,nombre,tipo,talles').eq('activo', true).order('nombre'),
    yo.cargo === 'T. Leader' && yo.cuadrilla_id
      ? db.from('personal').select('id,nombre,cargo').eq('cuadrilla_id', yo.cuadrilla_id).eq('activo', true).neq('id', yo.id).order('nombre')
      : Promise.resolve({ data: [] }),
  ]);
  return (
    <main className="tq-app">
      <header className="tq-head tq-head--chico">
        <Link href="/t" className="tq-volver">‹ Volver</Link>
        <h1>Pedir EPP o herramienta</h1>
        <p>Queda pendiente hasta que lo autoricen.</p>
      </header>
      <PedidoForm
        catalogo={(catalogo ?? []) as { id: number; nombre: string; tipo: 'EPP' | 'Herramienta'; talles: string[] }[]}
        yo={{ id: yo.id, nombre: yo.nombre }}
        equipo={(equipo ?? []) as { id: string; nombre: string; cargo: string }[]}
      />
    </main>
  );
}
