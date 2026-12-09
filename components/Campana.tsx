'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { marcarLeida, marcarTodasLeidas } from '@/lib/notificaciones';

export type Notificacion = { id: number; tipo: string; titulo: string; detalle: string | null; link: string | null; creada_en: string; leida_en: string | null };

const COLOR: Record<string, string> = { doc_vencido: '#e5484d', doc_por_vencer: '#f5a524', renovacion: '#8b8cf8', solicitud: '#4aa3df' };

function hace(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

/** Campana con el número de avisos sin leer y el panel para verlos y marcarlos como leídos. */
export function Campana({ items }: { items: Notificacion[] }) {
  const [abierta, setAbierta] = useState(false);
  const [leidasYa, setLeidasYa] = useState<Set<number>>(new Set());
  const [, start] = useTransition();
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});

  function ubicar() {
    const r = boton.current?.getBoundingClientRect();
    if (!r) return;
    const ancho = Math.min(360, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left - 8, window.innerWidth - ancho - 8));
    setPos({ top: r.bottom + 8, left, width: ancho, maxHeight: window.innerHeight - r.bottom - 24 });
  }

  const esLeida = (n: Notificacion) => !!n.leida_en || leidasYa.has(n.id);
  const sinLeer = items.filter((n) => !esLeida(n)).length;

  useEffect(() => {
    if (!abierta) return;
    const cerrar = (e: MouseEvent) => { const t = e.target as Node; if (!caja.current?.contains(t) && !panel.current?.contains(t)) setAbierta(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierta(false); };
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', ubicar);
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', esc); window.removeEventListener('resize', ubicar); };
  }, [abierta]);

  function leer(id: number) {
    setLeidasYa((s) => new Set(s).add(id));
    start(() => marcarLeida(id));
  }
  function leerTodas() {
    setLeidasYa(new Set(items.map((n) => n.id)));
    start(() => marcarTodasLeidas());
  }

  return (
    <div ref={caja} className="et-bell">
      <button ref={boton} type="button" className="et-bell__btn" onClick={() => { ubicar(); setAbierta((v) => !v); }} aria-label={sinLeer ? `Notificaciones: ${sinLeer} sin leer` : 'Notificaciones'} aria-expanded={abierta}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {sinLeer > 0 && <span className="et-bell__count">{sinLeer > 99 ? '99+' : sinLeer}</span>}
      </button>
      {abierta && typeof document !== 'undefined' && createPortal(
        <div ref={panel} className="et-bell__panel" role="dialog" aria-label="Notificaciones" style={pos}>
          <div className="et-bell__head">
            <strong>Notificaciones</strong>
            {sinLeer > 0 && <button type="button" className="et-bell__link" onClick={leerTodas}>Marcar todas como leídas</button>}
          </div>
          {items.length === 0 ? (
            <div className="et-bell__empty">No hay notificaciones.</div>
          ) : (
            <ul className="et-bell__list">
              {items.map((n) => {
                const leida = esLeida(n);
                return (
                  <li key={n.id} className={'et-bell__item' + (leida ? ' is-read' : '')}>
                    <span className="et-bell__dot" style={{ background: leida ? 'transparent' : COLOR[n.tipo] ?? '#8b8cf8', borderColor: COLOR[n.tipo] ?? '#8b8cf8' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {n.link ? <Link href={n.link} className="et-bell__title" onClick={() => setAbierta(false)}>{n.titulo}</Link> : <div className="et-bell__title">{n.titulo}</div>}
                      {n.detalle && <div className="et-bell__detail">{n.detalle}</div>}
                      <div className="et-bell__meta">
                        <span>{hace(n.creada_en)}</span>
                        {leida ? <span>Leída</span> : <button type="button" className="et-bell__link" onClick={() => leer(n.id)}>Marcar como leída</button>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
,
        document.body,
      )}
    </div>
  );
}