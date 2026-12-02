import { getPerfil } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { fechaHora } from '@/lib/format';
import { PageHead } from '@/components/ui';

export default async function Actividad() {
  await getPerfil();
  const sb = await supabaseServer();
  const { data } = await sb.from('auditoria').select('*').order('creado_en', { ascending: false }).limit(300);
  return (
    <>
      <PageHead eyebrow="Gestión" title="Registro de actividad" sub="Quién hizo qué y cuándo. No se puede editar ni borrar." />
      <div className="et-table-wrap">
        <table className="et-table">
          <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Sobre</th></tr></thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id}><td>{fechaHora(a.creado_en)}</td><td style={{ fontWeight: 600 }}>{a.actor}</td><td>{a.accion}</td><td><span className="muted">{a.entidad}</span> <span className="et-code">{a.entidad_id}</span></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
