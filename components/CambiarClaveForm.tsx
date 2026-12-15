'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button className={`et-btn et-btn--primary${pending ? ' is-cargando' : ''}`} type="submit" disabled={pending} aria-disabled={pending}>
      {pending ? 'Guardando…' : 'Cambiar contraseña'}
    </button>
  );
}

/** Formulario de cambio de contraseña: valida en el navegador y evita el doble envío. */
export function CambiarClaveForm({ action }: { action: (form: FormData) => Promise<void> }) {
  const [aviso, setAviso] = useState<string | null>(null);

  function revisar(e: React.FormEvent<HTMLFormElement>) {
    const f = new FormData(e.currentTarget);
    const nueva = String(f.get('nueva') || '');
    const repetir = String(f.get('repetir') || '');
    if (nueva.length < 10) {
      e.preventDefault();
      setAviso('Usá al menos 10 caracteres.');
    } else if (nueva !== repetir) {
      e.preventDefault();
      setAviso('Las dos contraseñas no coinciden. Escribilas de nuevo.');
    } else {
      setAviso(null);
    }
  }

  return (
    <form action={action} onSubmit={revisar} data-carga-propia className="et-card stack" style={{ maxWidth: 420, gap: 12 }}>
      {aviso && <div className="flash flash--error">{aviso}</div>}
      <label className="et-field">
        <span className="et-field__label">Contraseña nueva</span>
        <input className="et-input" type="password" name="nueva" required minLength={10} autoComplete="new-password" onChange={() => setAviso(null)} />
        <span className="et-field__help">Mínimo 10 caracteres.</span>
      </label>
      <label className="et-field">
        <span className="et-field__label">Repetila</span>
        <input className="et-input" type="password" name="repetir" required autoComplete="new-password" onChange={() => setAviso(null)} />
      </label>
      <Boton />
    </form>
  );
}
