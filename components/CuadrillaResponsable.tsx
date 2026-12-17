'use client';

import { useState } from 'react';

export type MiembroCuadrilla = { id: string; nombre: string; cargo: string; licencia: boolean };
export type OpcionCuadrilla = { id: number; nombre: string; vehiculo: string | null; vehiculoId: number | null };
export type GrupoCuadrillas = { label: string; items: OpcionCuadrilla[] };

const corto = (cargo: string) => (cargo === 'T. Leader' ? 'TL' : cargo);
const ORDEN: Record<string, number> = { 'T. Leader': 0, Torrista: 1, Installer: 2 };
const ordenar = (ms: MiembroCuadrilla[]) =>
  [...ms].sort((a, b) => (ORDEN[a.cargo] ?? 9) - (ORDEN[b.cargo] ?? 9) || a.nombre.localeCompare(b.nombre, 'es'));

/**
 * Las dos celdas "Cuadrilla" y "Maneja" de una fila de Vehículos.
 * Al elegir una cuadrilla muestra quiénes la forman y propone al TL como responsable, sin tener que guardar antes.
 */
export function CuadrillaResponsable({ form, vehiculoId, grupos, miembros, cuadrillaInicial, responsableInicial, desde, avisoInicial, controlaLicencias }: {
  form: string;
  vehiculoId: number | null;
  grupos: GrupoCuadrillas[];
  miembros: Record<string, MiembroCuadrilla[]>;
  cuadrillaInicial: number | null;
  responsableInicial: string | null;
  desde: string | null;
  avisoInicial: string | null;
  controlaLicencias: boolean;
}) {
  const [cuadrilla, setCuadrilla] = useState(cuadrillaInicial ? String(cuadrillaInicial) : '');
  const [responsable, setResponsable] = useState(responsableInicial ?? '');
  const cambio = cuadrilla !== (cuadrillaInicial ? String(cuadrillaInicial) : '');
  const equipo = ordenar(miembros[cuadrilla] ?? []);
  const opcion = grupos.flatMap((g) => g.items).find((c) => String(c.id) === cuadrilla);
  const pisa = cambio && opcion?.vehiculo && opcion.vehiculoId !== vehiculoId ? opcion.vehiculo : null;
  const elegido = equipo.find((m) => m.id === responsable);

  const elegirCuadrilla = (v: string) => {
    setCuadrilla(v);
    const tl = ordenar(miembros[v] ?? []).find((m) => m.cargo === 'T. Leader');
    setResponsable(v === (cuadrillaInicial ? String(cuadrillaInicial) : '') && responsableInicial ? responsableInicial : tl?.id ?? '');
  };

  let estado: { color: string; texto: string } | null = null;
  if (cuadrilla) {
    if (!elegido) estado = { color: 'var(--status-warn)', texto: !cambio && avisoInicial ? avisoInicial : 'Sin responsable' };
    else if (controlaLicencias && !elegido.licencia) estado = { color: 'var(--status-crit)', texto: 'Sin licencia vigente' };
    else if (controlaLicencias) estado = { color: 'var(--status-ok)', texto: 'Licencia vigente' };
  }

  return (
    <>
      <td style={{ whiteSpace: 'normal', width: 190 }}>
        <select form={form} className="et-select" name="cuadrilla" value={cuadrilla} onChange={(e) => elegirCuadrilla(e.target.value)} style={{ height: 32, width: 180 }} aria-label="Cuadrilla">
          <option value="">— Sin cuadrilla</option>
          {grupos.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((c) => {
                const ms = ordenar(miembros[String(c.id)] ?? []);
                return (
                  <option key={c.id} value={c.id}>
                    {c.nombre}{ms.length ? ` · ${ms.map((m) => m.nombre).join(', ')}` : ' · sin gente'}{c.vehiculo && c.vehiculoId !== vehiculoId ? ` (ya tiene ${c.vehiculo})` : ''}
                  </option>
                );
              })}
            </optgroup>
          ))}
        </select>
        {cuadrilla && (
          <div className="veh-equipo">
            {equipo.length ? equipo.map((m) => (
              <span key={m.id}><b>{corto(m.cargo)}</b> {m.nombre}{controlaLicencias && m.licencia ? <span className="veh-lic" title="Licencia de conducir vigente">lic.</span> : null}</span>
            )) : <span>Sin integrantes</span>}
          </div>
        )}
        {pisa && <div className="small" style={{ color: 'var(--status-warn)', fontWeight: 600, marginTop: 4 }}>Ya tiene la {pisa}: al guardar, esa queda sin cuadrilla.</div>}
        {!cambio && desde && <div className="muted small" style={{ marginTop: 2 }}>desde {desde}</div>}
      </td>
      <td style={{ whiteSpace: 'normal', minWidth: 150 }}>
        {cuadrilla ? (
          <>
            <select form={form} className="et-select" name="responsable" value={responsable} onChange={(e) => setResponsable(e.target.value)} style={{ height: 32, width: 180 }} aria-label="Quién lo maneja">
              <option value="">{equipo.length ? 'Elegí quién lo maneja…' : '—'}</option>
              {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}{m.cargo === 'T. Leader' ? ' (TL)' : ''}{controlaLicencias && !m.licencia ? ' — sin licencia' : ''}</option>)}
            </select>
            {estado && <div className="small" style={{ color: estado.color, fontWeight: estado.color.includes('ok') ? 400 : 600 }}>{estado.texto}</div>}
            {cambio && <div className="muted small">Tocá Guardar para confirmar</div>}
          </>
        ) : <span className="muted">—</span>}
      </td>
    </>
  );
}
