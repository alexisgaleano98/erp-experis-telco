const nf = (d = 0) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });

export const num = (v: number | null | undefined, d = 0) => (v == null || Number.isNaN(v) ? '—' : nf(d).format(v).replace('-', '−'));

/** "2026-12-01" o Date → "01/12/2026" (sin corrimiento de zona horaria para fechas puras) */
export function fecha(v: string | Date | null | undefined) {
  if (!v) return '—';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-');
    return `${d}/${m}/${y}`;
  }
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(v));
}

export function fechaHora(v: string | Date | null | undefined) {
  if (!v) return '—';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(v));
}

/** Hace cuánto: "6 h", "2 d" */
export function hace(v: string | Date) {
  const min = Math.max(0, Math.round((Date.now() - new Date(v).getTime()) / 60000));
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} d`;
}

export const ESTADOS_SOLICITUD: Record<string, { label: string; tono: string }> = {
  pendiente: { label: 'Pendiente', tono: 'warn' },
  en_compra: { label: 'En compra', tono: 'info' },
  lista_para_retirar: { label: 'Lista para retirar', tono: 'info' },
  entregada: { label: 'Entregada', tono: 'ok' },
  rechazada: { label: 'Rechazada', tono: 'crit' },
};

export const CONDICION_DOC: Record<string, { label: string; tono: string }> = {
  vigente: { label: 'Vigente', tono: 'ok' },
  por_vencer: { label: 'Por vencer', tono: 'warn' },
  vencido: { label: 'Vencido', tono: 'crit' },
  sin_dato: { label: 'Sin dato', tono: 'crit' },
};

export function diasTexto(dias: number | null, condicion: string) {
  if (condicion === 'sin_dato') return 'Cargar documento';
  if (dias == null) return 'Sin vencimiento';
  if (dias < 0) return `Vencido hace ${-dias} d`;
  if (dias === 0) return 'Vence hoy';
  if (dias <= 30) return `Vence en ${dias} d`;
  return 'Vigente';
}

/** Normaliza un celular argentino al formato de WhatsApp: 549 + área + número (13 dígitos). */
export function normalizarTelefono(input: string): string | null {
  let d = (input || '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('54')) {
    d = d.slice(2);
    if (d.startsWith('9')) d = d.slice(1);
  }
  if (d.startsWith('0')) d = d.slice(1);
  // "11 15 2345 6789" → saca el 15 que va después del código de área
  if (d.length === 12) {
    for (const area of [2, 3, 4]) {
      if (d.slice(area, area + 2) === '15') { d = d.slice(0, area) + d.slice(area + 2); break; }
    }
  }
  return d.length === 10 ? '549' + d : null;
}

/** Compara sin importar mayúsculas ni tildes: "garcia" encuentra "García". */
export function normalizar(s: string | null | undefined) {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
