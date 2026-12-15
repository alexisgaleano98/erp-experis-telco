'use client';

/** Botón "Eliminar" con confirmación antes de mandar el formulario. */
export function BotonEliminar({ id, nombre, action, filtros = '' }: { id: string; nombre: string; action: (form: FormData) => Promise<void>; filtros?: string }) {
  return (
    <form action={action} onSubmit={(e) => {
      if (!window.confirm(`¿Eliminar a ${nombre}?\n\nSe borran también sus documentos y vencimientos. No se puede deshacer.\n\nSi renunció y querés conservar su historial, mejor destildá "Activo" y guardá.`)) { e.preventDefault(); e.currentTarget.dataset.cancelado = '1'; }
    }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="filtros" value={filtros} />
      <button className="et-btn et-btn--danger et-btn--sm" type="submit">Eliminar</button>
    </form>
  );
}
