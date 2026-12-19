/** Clave normalizada: minúsculas, sin acentos ni espacios dobles. */
export const clave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Lee un CSV (separado por ; o ,) y devuelve filas con las columnas por clave normalizada. */
export function leerCsv(texto: string): Record<string, string>[] {
  const t = texto.replace(/^﻿/, '');
  const primera = t.split(/\r?\n/)[0] ?? '';
  const sep = (primera.match(/;/g)?.length ?? 0) >= (primera.match(/,/g)?.length ?? 0) ? ';' : ',';
  const filas: string[][] = [];
  let campo = '', fila: string[] = [], comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  const [cab, ...resto] = filas.filter((f) => f.some((x) => x.trim()));
  if (!cab) return [];
  const claves = cab.map(clave);
  return resto.map((f) => Object.fromEntries(claves.map((k, i) => [k, (f[i] ?? '').trim()])));
}

/** "18/9/2026", "2026-09-18" o número de serie de Excel → "2026-09-18". */
export function parseFecha(v: string | undefined | null): string | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const d = Number(m[1]), mo = Number(m[2]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  if (/^\d{5}$/.test(s)) { // serie de Excel
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

export function normalizarCargo(v: string) {
  const c = clave(v);
  if (c.includes('leader') || c === 'tl') return 'T. Leader';
  if (c.includes('torr')) return 'Torrista';
  if (c.includes('install') || c.includes('instal')) return 'Installer';
  if (c.includes('chofer')) return 'Chofer';
  if (c.includes('deposito') || c.includes('almacen') || c.includes('warehouse')) return 'Depósito';
  if (c.includes('oficina') || c.includes('administra') || c.includes('document') || c.includes('ehs')) return 'Oficina';
  return 'Otro';
}
