/** Utilidades de la solapa Vehículos. */

export const ESTADOS_VEHICULO: Record<string, { label: string; tono: 'ok' | 'warn' | 'crit' }> = {
  operativo: { label: 'Operativo', tono: 'ok' },
  en_taller: { label: 'En taller', tono: 'warn' },
  fuera_de_servicio: { label: 'Fuera de servicio', tono: 'crit' },
};

export const TIPOS_NOVEDAD: Record<string, string> = {
  taller: 'Taller',
  siniestro: 'Siniestro',
  multa: 'Multa',
  otro: 'Otro',
};

/** "ae-123 kd" → "AE123KD" (como se guarda). Devuelve null si no parece una patente. */
export function normalizarPatente(v: string | null | undefined) {
  const p = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z0-9]{5,10}$/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) ? p : null;
}

/** "AE123KD" → "AE 123 KD"; "ABC123" → "ABC 123" (solo para mostrar). */
export function verPatente(p: string) {
  const m = p.match(/^([A-Z]{2})(\d{3})([A-Z]{2})$/) || p.match(/^([A-Z]{3})(\d{3})$/);
  return m ? m.slice(1).join(' ') : p;
}

/** ¿Este tipo de documento es la licencia de conducir? */
export function esLicencia(tipo: string | null | undefined) {
  const t = String(tipo ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return t.includes('licencia') || t.includes('conducir') || t.includes('registro de manejo');
}

type DocEstado = { personal_id: string; tipo: string; condicion: string };

/** Personas con la licencia de conducir vigente (o por vencer, que todavía sirve). */
export function conLicenciaVigente(docs: DocEstado[]) {
  const ok = new Set<string>();
  for (const d of docs) if (esLicencia(d.tipo) && (d.condicion === 'vigente' || d.condicion === 'por_vencer')) ok.add(d.personal_id);
  return ok;
}

export type PersonaVeh = { id: string; nombre: string; cargo: string; cuadrilla_id: number | null; licencia: boolean };

/** "Godoy, Aníbal" → ["anibal","godoy"]: sin tildes, minúsculas, sin importar el orden. */
export const palabras = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter((w) => w.length > 1);

/**
 * Persona que coincide con lo escrito: todas las palabras escritas (al menos dos) están en su nombre,
 * en cualquier orden, y es la única que cumple. "anibal godoy" → GODOY ANIBAL ALEJANDRO.
 */
export function coincidencia(texto: string, personas: PersonaVeh[]): PersonaVeh | null {
  const t = palabras(texto);
  if (t.length < 2) return null;
  const exactas = personas.filter((p) => { const n = palabras(p.nombre); return n.length === t.length && t.every((w) => n.includes(w)); });
  if (exactas.length === 1) return exactas[0];
  const contienen = personas.filter((p) => { const n = palabras(p.nombre); return t.every((w) => n.includes(w)); });
  return contienen.length === 1 ? contienen[0] : null;
}

