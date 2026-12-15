'use client';

const MENSAJE_PERSONA = (nombre: string) => `¿Eliminar a ${nombre}?\n\nSe borran también sus documentos y vencimientos. No se puede deshacer.\n\nSi renunció y querés conservar su historial, mejor destildá "Activo" y guardá.`;

/** Botón "Eliminar" con confirmación antes de mandar el formulario. */
export function BotonEliminar({ id, nombre, action, filtros = '', mensaje }: { id: string | number; nombre: string; action: (form: FormData) => Promise<void>; filtros?: string; mensaje?: string }) {
  return (
    <form action={action} onSubmit={(e) => {
      if (!window.confirm(mensaje ?? MENSAJE_PERSONA(nombre))) { e.preventDefault(); e.currentTarget.dataset.cancelado = '1'; }
    }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="filtros" value={filtros} />
      <button className="et-btn et-btn--danger et-btn--sm" type="submit">Eliminar</button>
    </form>
  );
}
