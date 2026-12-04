'use client';

import { useState } from 'react';
import type { ClaveTemporal } from '@/lib/clave';

/** Arma el mail con usuario y contraseña temporal y lo abre en el correo del administrador (Outlook, etc.). */
export function EnviarClaveMail({ datos, urlLogin }: { datos: ClaveTemporal; urlLogin: string }) {
  const [copiado, setCopiado] = useState(false);
  const saludo = datos.nombre ? `Hola ${datos.nombre.split(' ')[0]}:` : 'Hola:';
  const asunto = datos.reinicio ? 'ERP Experis Telco · tu contraseña nueva' : 'ERP Experis Telco · tu usuario';
  const cuerpo = [
    saludo,
    '',
    datos.reinicio
      ? 'Te reinicié la contraseña del ERP Experis Telco.'
      : 'Te creé un usuario en el ERP Experis Telco.',
    '',
    `Entrá en: ${urlLogin}`,
    `Usuario: ${datos.email}`,
    `Contraseña temporal: ${datos.clave}`,
    '',
    'Apenas entres, cambiala desde "Mi contraseña".',
    '',
    'Saludos.',
  ].join('\n');
  const mailto = `mailto:${encodeURIComponent(datos.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(cuerpo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <div className="inline" style={{ gap: 8, marginTop: 10 }}>
      <a className="et-btn et-btn--primary et-btn--sm" href={mailto}>Mandar por mail</a>
      <button className="et-btn et-btn--ghost et-btn--sm" type="button" onClick={copiar}>
        {copiado ? 'Copiado ✓' : 'Copiar mensaje'}
      </button>
    </div>
  );
}
