'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * Barra "Guardar todo" para tablas editables.
 * Cada fila tiene su <form data-fila> (los campos apuntan con form="..."). Este componente
 * detecta qué filas cambiaron, las marca y las manda todas juntas al server action en un solo click.
 */
export function GuardarTodo({ action, filtros = '', marca }: { action: (form: FormData) => Promise<void>; filtros?: string; marca?: number }) {
  const [sucias, setSucias] = useState(0);
  const filasRef = useRef<HTMLInputElement>(null);

  const formsSucios = useCallback(() => {
    const out: HTMLFormElement[] = [];
    document.querySelectorAll<HTMLFormElement>('form[data-fila]').forEach((f) => {
      let cambio = false;
      for (const el of Array.from(f.elements)) {
        if (el instanceof HTMLInputElement) {
          if (el.type === 'hidden' || el.type === 'submit') continue;
          if (el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked : el.value !== el.defaultValue) cambio = true;
        } else if (el instanceof HTMLSelectElement) {
          if (Array.from(el.options).some((o) => o.selected !== o.defaultSelected)) cambio = true;
        } else if (el instanceof HTMLTextAreaElement) {
          if (el.value !== el.defaultValue) cambio = true;
        }
      }
      // La fila de "nueva persona" solo cuenta si tiene nombre.
      if (cambio && f.dataset.fila === 'nuevo') {
        const nombre = f.elements.namedItem('nombre') as HTMLInputElement | null;
        if (!nombre?.value.trim()) cambio = false;
      }
      const tr = document.querySelector(`[form="${f.id}"]`)?.closest('tr');
      if (tr) tr.classList.toggle('et-fila--sucia', cambio);
      if (cambio) out.push(f);
    });
    return out;
  }, []);

  const recalcular = useCallback(() => setSucias(formsSucios().length), [formsSucios]);

  useEffect(() => {
    // Después de guardar, la página se vuelve a dibujar con los valores nuevos: recalcular.
    const t = setTimeout(recalcular, 0);
    document.addEventListener('input', recalcular);
    document.addEventListener('change', recalcular);
    return () => { clearTimeout(t); document.removeEventListener('input', recalcular); document.removeEventListener('change', recalcular); };
  }, [recalcular, marca]);

  useEffect(() => {
    if (!sucias) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sucias]);

  const preparar = (e: React.FormEvent<HTMLFormElement>) => {
    const forms = formsSucios();
    if (!forms.length) { e.preventDefault(); return; }
    const invalido = forms.flatMap((f) => Array.from(f.elements)).find((el) => (el as HTMLInputElement).checkValidity?.() === false) as HTMLInputElement | undefined;
    if (invalido) { e.preventDefault(); invalido.reportValidity(); return; }
    const filas = forms.map((f) => {
      const o: Record<string, string> = {};
      new FormData(f).forEach((v, k) => { if (typeof v === 'string' && k !== 'filtros') o[k] = v; });
      return o;
    });
    filasRef.current!.value = JSON.stringify(filas);
  };

  const descartar = () => {
    formsSucios().forEach((f) => {
      for (const el of Array.from(f.elements)) {
        if (el instanceof HTMLInputElement) { if (el.type === 'checkbox' || el.type === 'radio') el.checked = el.defaultChecked; else if (el.type !== 'hidden') el.value = el.defaultValue; }
        else if (el instanceof HTMLSelectElement) Array.from(el.options).forEach((o) => { o.selected = o.defaultSelected; });
        else if (el instanceof HTMLTextAreaElement) el.value = el.defaultValue;
      }
    });
    recalcular();
  };

  return (
    <form action={action} onSubmit={preparar} data-carga-propia className={`et-guardar-todo${sucias ? ' is-activa' : ''}`} aria-live="polite">
      <input type="hidden" name="filas" ref={filasRef} />
      <input type="hidden" name="filtros" value={filtros} />
      <span className="et-guardar-todo__txt">
        {sucias ? <><strong>{sucias}</strong> fila{sucias > 1 ? 's' : ''} con cambios sin guardar</> : 'Sin cambios pendientes'}
      </span>
      {sucias > 0 && <button type="button" className="et-btn et-btn--ghost et-btn--sm" onClick={descartar}>Descartar</button>}
      <Boton n={sucias} />
    </form>
  );
}

function Boton({ n }: { n: number }) {
  const { pending } = useFormStatus();
  return (
    <button className={`et-btn et-btn--primary et-btn--sm${pending ? ' is-cargando' : ''}`} type="submit" disabled={!n || pending}>
      {pending ? 'Guardando…' : `Guardar todo${n ? ` (${n})` : ''}`}
    </button>
  );
}
