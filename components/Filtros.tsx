'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

export type FiltroSelect = { name: string; label: string; opciones: { value: string; label: string }[] };

/**
 * Barra de búsqueda + desplegables que filtran la lista al instante.
 * Los filtros quedan en la dirección (URL), así que se pueden recargar o compartir.
 */
export function Filtros({ placeholder, selects = [], total, visibles }: { placeholder: string; selects?: FiltroSelect[]; total: number; visibles: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [texto, setTexto] = useState(params.get('q') ?? '');
  const [cargando, startTransition] = useTransition();
  const primera = useRef(true);

  const ir = (cambios: Record<string, string>) => {
    const p = new URLSearchParams(params.toString());
    p.delete('ok'); p.delete('error');
    for (const [k, v] of Object.entries(cambios)) v ? p.set(k, v) : p.delete(k);
    const qs = p.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  // Busca solo mientras escribís (espera 250 ms a que pares de tipear).
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    const t = setTimeout(() => ir({ q: texto.trim() }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  const hayFiltros = !!texto || selects.some((s) => params.get(s.name));

  return (
    <div className="et-filterbar" style={{ gap: 8 }}>
      <input
        className="et-input" type="search" value={texto} onChange={(e) => setTexto(e.target.value)}
        placeholder={placeholder} aria-label="Buscar" style={{ height: 32, flex: '1 1 220px', maxWidth: 320 }}
      />
      {selects.map((s) => (
        <select key={s.name} className="et-select" aria-label={s.label} value={params.get(s.name) ?? ''} onChange={(e) => ir({ [s.name]: e.target.value })} style={{ height: 32 }}>
          <option value="">{s.label}: todos</option>
          {s.opciones.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ))}
      {hayFiltros && (
        <button type="button" className="et-btn et-btn--ghost et-btn--sm" onClick={() => { setTexto(''); primera.current = true; ir(Object.fromEntries([['q', ''], ...selects.map((s) => [s.name, ''])])); }}>
          Limpiar
        </button>
      )}
      <span className="muted small" style={{ marginLeft: 'auto', opacity: cargando ? 0.5 : 1 }}>
        {visibles === total ? `${total} personas` : `${visibles} de ${total} personas`}
      </span>
    </div>
  );
}

