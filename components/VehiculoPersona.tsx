'use client';

import { useMemo, useState } from 'react';
import { coincidencia, palabras, type PersonaVeh } from '@/lib/vehiculos';
import { esEstructura } from '@/lib/personal';

export type { PersonaVeh };
export type CuadrillaVeh = { id: number; nombre: string; vehiculo: string | null; vehiculoId: number | null };

/** Sugerencias mientras escribe: cada palabra escrita es el comienzo de alguna palabra del nombre. */
function sugerencias(texto: string, personas: PersonaVeh[]) {
  const t = palabras(texto);
  if (!t.length) return [];
  return personas.filter((p) => { const n = palabras(p.nombre); return t.every((w) => n.some((x) => x.startsWith(w))); }).slice(0, 6);
}

const corto = (cargo: string) => (cargo === 'T. Leader' ? 'TL' : cargo);

/**
 * Celdas "Maneja (responsable)" y "Cuadrilla" de una fila de Vehículos.
 * El nombre se escribe libre; si coincide con alguien de Personal, queda vinculado y la cuadrilla se completa sola.
 */
export function VehiculoPersona({ form, vehiculoId, personas, cuadrillas, nombreInicial, cuadrillaInicial, desde, controlaLicencias }: {
  form: string;
  vehiculoId: number | null;
  personas: PersonaVeh[];
  cuadrillas: CuadrillaVeh[];
  nombreInicial: string;
  cuadrillaInicial: number | null;
  desde: string | null;
  controlaLicencias: boolean;
}) {
  const [texto, setTexto] = useState(nombreInicial);
  const [cuadrilla, setCuadrilla] = useState(cuadrillaInicial ? String(cuadrillaInicial) : '');
  const [abierto, setAbierto] = useState(false);
  const elegido = useMemo(() => coincidencia(texto, personas), [texto, personas]);
  const lista = useMemo(() => (abierto && !elegido ? sugerencias(texto, personas) : []), [abierto, elegido, texto, personas]);
  const nombreCuadrilla = (id: number | null) => cuadrillas.find((c) => c.id === id)?.nombre;
  const opcion = cuadrillas.find((c) => String(c.id) === cuadrilla);
  const cambio = cuadrilla !== (cuadrillaInicial ? String(cuadrillaInicial) : '');
  const pisa = cambio && opcion?.vehiculo && opcion.vehiculoId !== vehiculoId ? opcion.vehiculo : null;

  const escribir = (v: string) => {
    setTexto(v);
    setAbierto(true);
    const p = coincidencia(v, personas);
    if (p?.cuadrilla_id) setCuadrilla(String(p.cuadrilla_id));
  };
  const elegir = (p: PersonaVeh) => {
    setTexto(p.nombre);
    setAbierto(false);
    if (p.cuadrilla_id) setCuadrilla(String(p.cuadrilla_id));
  };

  let estado: { color: string; texto: string } | null = null;
  if (elegido) {
    if (controlaLicencias && !elegido.licencia) estado = { color: 'var(--status-crit)', texto: `${corto(elegido.cargo)} · sin licencia vigente` };
    else if (!elegido.cuadrilla_id && !esEstructura(elegido.cargo)) estado = { color: 'var(--status-warn)', texto: `${corto(elegido.cargo)} · no está en ninguna cuadrilla` };
    else if (elegido.cuadrilla_id && cuadrilla && String(elegido.cuadrilla_id) !== cuadrilla) estado = { color: 'var(--status-warn)', texto: `Es de ${nombreCuadrilla(elegido.cuadrilla_id)}, no de esta cuadrilla` };
    else estado = { color: 'var(--status-ok)', texto: `✓ ${corto(elegido.cargo)} en Personal${controlaLicencias ? ' · licencia vigente' : ''}` };
  } else if (texto.trim()) {
    estado = { color: 'var(--status-warn)', texto: 'No está en Personal: se guarda solo el nombre' };
  }

  return (
    <>
      <td style={{ whiteSpace: 'normal', minWidth: 210, position: 'relative' }}>
        <input
          form={form}
          className="et-input"
          name="responsable_nombre"
          value={texto}
          onChange={(e) => escribir(e.target.value)}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          placeholder="Nombre de quien lo maneja"
          autoComplete="off"
          style={{ height: 32, width: 200 }}
          aria-label="Quién lo maneja"
        />
        <input form={form} type="hidden" name="responsable" value={elegido?.id ?? ''} />
        {lista.length > 0 && (
          <ul className="veh-sug" role="listbox">
            {lista.map((p) => (
              <li key={p.id}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(p)}>
                  <b>{p.nombre}</b><span>{corto(p.cargo)}{p.cuadrilla_id ? ` · ${nombreCuadrilla(p.cuadrilla_id) ?? ''}` : ' · sin cuadrilla'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {estado && <div className="small" style={{ color: estado.color, fontWeight: estado.color.includes('ok') ? 400 : 600, marginTop: 2 }}>{estado.texto}</div>}
      </td>
      <td style={{ whiteSpace: 'normal', width: 190 }}>
        <select form={form} className="et-select" name="cuadrilla" value={cuadrilla} onChange={(e) => setCuadrilla(e.target.value)} style={{ height: 32, width: 180 }} aria-label="Cuadrilla">
          <option value="">— Sin cuadrilla</option>
          {cuadrillas.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.vehiculo && c.vehiculoId !== vehiculoId ? ` (ya tiene ${c.vehiculo})` : ''}</option>)}
        </select>
        {elegido?.cuadrilla_id && String(elegido.cuadrilla_id) === cuadrilla && cambio && <div className="muted small" style={{ marginTop: 2 }}>Se completó sola</div>}
        {pisa && <div className="small" style={{ color: 'var(--status-warn)', fontWeight: 600, marginTop: 4 }}>Ya tiene la {pisa}: al guardar, esa queda sin cuadrilla.</div>}
        {!cambio && desde && <div className="muted small" style={{ marginTop: 2 }}>desde {desde}</div>}
      </td>
    </>
  );
}
