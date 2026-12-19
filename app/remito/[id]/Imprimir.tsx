'use client';

/** Botón para imprimir el remito (no sale en la hoja impresa). */
export function Imprimir() {
  return <button type="button" className="et-btn et-btn--primary" onClick={() => window.print()}>Imprimir</button>;
}
