import crypto from 'node:crypto';
import { cookies } from 'next/headers';

const LETRAS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Contraseña temporal legible, sin caracteres que se confundan (0/O, 1/l). */
export function generarClave() {
  const b = crypto.randomBytes(10);
  let s = '';
  for (const x of b) s += LETRAS[x % LETRAS.length];
  return `Telco-${s.slice(0, 5)}-${s.slice(5)}`;
}

/** Guarda una contraseña temporal para mostrarla una sola vez (cookie privada de 2 minutos, nunca en la URL). */
export type ClaveTemporal = { email: string; clave: string; nombre?: string; reinicio?: boolean };

export async function mostrarUnaVez(datos: ClaveTemporal) {
  (await cookies()).set('clave_temporal', JSON.stringify(datos), { httpOnly: true, secure: true, sameSite: 'strict', maxAge: 120, path: '/usuarios' });
}

export async function leerUnaVez(): Promise<ClaveTemporal | null> {
  const v = (await cookies()).get('clave_temporal')?.value;
  if (!v) return null;
  try {
    return JSON.parse(v) as ClaveTemporal;
  } catch {
    return null;
  }
}
