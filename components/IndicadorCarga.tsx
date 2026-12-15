'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Indicador global de "guardando": cuando se manda cualquier formulario del ERP,
 * el botón que se tocó muestra un círculo girando, los botones de ese formulario quedan
 * bloqueados (para que no se toque dos veces) y arriba aparece una barra + aviso "Guardando…".
 * Se libera solo cuando la página vuelve con el resultado.
 * Formularios que ya tienen su propio indicador llevan data-carga-propia.
 */
export function IndicadorCarga({ marca }: { marca?: number }) {
  const [activo, setActivo] = useState(false);
  const bloqueados = useRef<HTMLButtonElement[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const obs = useRef<MutationObserver | null>(null);
  const pathname = usePathname();
  const params = useSearchParams();

  const liberar = () => {
    bloqueados.current.forEach((b) => { b.disabled = false; b.classList.remove('is-cargando'); b.removeAttribute('aria-busy'); });
    bloqueados.current = [];
    if (timer.current) clearTimeout(timer.current);
    obs.current?.disconnect();
    setActivo(false);
  };

  useEffect(() => {
    const alEnviar = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement | null;
      if (!form || form.dataset.cargaPropia !== undefined) return;
      // Si un confirm() se canceló, el formulario lo marca y no se envía nada.
      if (form.dataset.cancelado) { delete form.dataset.cancelado; return; }
      if (!form.checkValidity()) return;
      const botones = [
        ...Array.from(form.querySelectorAll<HTMLButtonElement>('button[type="submit"], button:not([type])')),
        ...(form.id ? Array.from(document.querySelectorAll<HTMLButtonElement>(`button[form="${CSS.escape(form.id)}"]`)) : []),
      ];
      const tocado = (e.submitter as HTMLButtonElement | null) ?? botones[0];
      // Se bloquea después de que React tomó el botón tocado.
      setTimeout(() => {
        botones.forEach((b) => { if (!b.disabled) { b.disabled = true; bloqueados.current.push(b); } });
        if (tocado) { tocado.classList.add('is-cargando'); tocado.setAttribute('aria-busy', 'true'); if (!bloqueados.current.includes(tocado)) bloqueados.current.push(tocado); }
        setActivo(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(liberar, 20000);
        // Cuando la página se vuelve a dibujar con el resultado, se libera.
        const main = document.querySelector('main');
        obs.current?.disconnect();
        if (main) {
          const desde = Date.now();
          obs.current = new MutationObserver(() => { if (Date.now() - desde > 250) liberar(); });
          obs.current.observe(main, { childList: true, subtree: true, characterData: true });
        }
      }, 0);
    };
    window.addEventListener('submit', alEnviar);
    return () => window.removeEventListener('submit', alEnviar);
  }, []);

  // Cambió la página o volvió el resultado (?ok= / ?error=): liberar.
  useEffect(() => { liberar(); }, [pathname, params, marca]);

  return activo ? (
    <>
      <div className="et-carga-barra" aria-hidden="true" />
      <div className="et-carga-aviso" role="status" aria-live="polite"><span className="et-spinner" aria-hidden="true" />Guardando cambios… no toques de nuevo</div>
    </>
  ) : null;
}
