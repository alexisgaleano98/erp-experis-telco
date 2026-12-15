'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { leerCsv } from '@/lib/importar';
import { importarLote, cerrarImportacion } from '@/app/(app)/personal/importar';

const LOTE = 5;

/** Importa la planilla en tramos y muestra el avance; el botón queda bloqueado mientras trabaja. */
export function ImportarPlanilla() {
  const router = useRouter();
  const [avance, setAvance] = useState<{ hechas: number; total: number } | null>(null);
  const [resultado, setResultado] = useState<{ ok?: string; error?: string } | null>(null);
  const ocupado = avance !== null;

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    setResultado(null);
    const archivo = (e.currentTarget.elements.namedItem('csv') as HTMLInputElement).files?.[0];
    if (!archivo || archivo.size === 0) { setResultado({ error: 'Elegí el archivo CSV.' }); return; }
    const filas = leerCsv(await archivo.text()).filter((f) => (f['nombre'] ?? '').replace(/\*/g, '').trim());
    if (filas.length === 0) {
      const cab = leerCsv((await archivo.text()).split(/\r?\n/).slice(0, 2).join('\n'))[0];
      const cols = cab ? Object.keys(cab).filter(Boolean).join(', ') : '';
      setResultado({ error: `No encontré a nadie para importar: falta la columna "nombre" o está vacía.${cols ? ` Columnas que leí: ${cols}.` : ''}` });
      return;
    }
    const total = { personas: 0, docs: 0, errores: [] as string[] };
    setAvance({ hechas: 0, total: filas.length });
    try {
      for (let i = 0; i < filas.length; i += LOTE) {
        const r = await importarLote(filas.slice(i, i + LOTE), i + 2);
        total.personas += r.personas; total.docs += r.docs; total.errores.push(...r.errores);
        setAvance({ hechas: Math.min(i + LOTE, filas.length), total: filas.length });
      }
      await cerrarImportacion(archivo.name, { personas: total.personas, docs: total.docs, errores: total.errores.length });
      const txt = `Importé ${total.personas} personas y ${total.docs} vencimientos.`;
      setResultado(total.errores.length ? { error: `${txt} Con error: ${total.errores.slice(0, 3).join(' · ')}` } : { ok: txt });
      router.refresh();
    } catch (err) {
      setResultado({ error: `Se cortó la importación después de ${total.personas} personas: ${err instanceof Error ? err.message : 'error desconocido'}. Podés volver a importar: las que ya están se actualizan, no se duplican.` });
    } finally {
      setAvance(null);
    }
  }

  const pct = avance ? Math.round((avance.hechas / avance.total) * 100) : 0;
  return (
    <form onSubmit={enviar} data-carga-propia className="et-card stack" style={{ gap: 12 }}>
      <div><div className="et-eyebrow">Importar planilla</div><h2 className="et-card__title" style={{ marginTop: 4 }}>Cargar personal y vencimientos desde un CSV</h2></div>
      <p className="muted small" style={{ margin: 0 }}>Columnas: nombre, cargo, cuadrilla, telefono, legajo, ingreso, y una columna por documento con la fecha de vencimiento (DNI, Apto médico, Constancia de EPP, Capacitación en altura, Planilla de torrista). Si la persona ya existe, se actualiza. Los vencimientos quedan marcados “Importado: revisar”.</p>
      {resultado && <div className={`flash flash--${resultado.error ? 'error' : 'ok'}`} role="status">{resultado.error ?? resultado.ok}</div>}
      <div className="inline">
        <input type="file" name="csv" accept=".csv,text/csv" required disabled={ocupado} />
        <button className={`et-btn et-btn--secondary${ocupado ? ' is-cargando' : ''}`} type="submit" disabled={ocupado} aria-disabled={ocupado}>{ocupado ? 'Importando…' : 'Importar'}</button>
      </div>
      {avance && (
        <div className="stack" style={{ gap: 4 }} role="status" aria-live="polite">
          <div className="et-progress">
            <div className="et-progress__track"><div className="et-progress__bar" style={{ width: `${pct}%`, transition: 'width .3s' }} /></div>
            <span className="et-progress__val">{pct}%</span>
          </div>
          <span className="muted small">Importando {avance.hechas} de {avance.total} personas… No cierres la página.</span>
        </div>
      )}
    </form>
  );
}
