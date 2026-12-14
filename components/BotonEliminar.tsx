'use client';

/** Botón "Eliminar" con confirmación antes de mandar el formulario. */
export function BotonEliminar({ id, nombre, action }: { id: string; nombre: string; action: (form: FormData) => Promise<void> }) {
  return (
    <form action={action} onSubmit={(e) => {
      if (!window.confirm(`¿Eliminar a ${nombre}?\n\nSe borran también sus documentos y vencimientos. No se puede deshacer.\n\nSi renunció y querés conservar su historial, mejor destildá "Activo" y guardá.`)) e.preventDefault();
    }}>
      <input type="hidden" name="id" value={id} />
      <button className="et-btn et-btn--danger et-btn--sm" type="submit">Eliminar</button>
    </form>
  );
}
