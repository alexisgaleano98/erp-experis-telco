import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';

export type Rol = 'admin' | 'aprobador' | 'deposito' | 'ehs' | 'administracion' | 'consulta';
export type Perfil = { id: string; email: string; nombre: string | null; roles: Rol[]; activo: boolean };

export const ROLES: { id: Rol; nombre: string }[] = [
  { id: 'admin', nombre: 'Administrador' },
  { id: 'aprobador', nombre: 'Aprobador' },
  { id: 'deposito', nombre: 'Depósito' },
  { id: 'ehs', nombre: 'EHS' },
  { id: 'administracion', nombre: 'Administración' },
  { id: 'consulta', nombre: 'Consulta' },
];

export function tiene(perfil: Perfil, ...roles: Rol[]) {
  return perfil.roles.includes('admin') || roles.some((r) => perfil.roles.includes(r));
}

/** Devuelve el usuario logueado con su perfil, o manda al login. */
export async function getPerfil(): Promise<Perfil> {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login');
  const { data } = await sb.from('profiles').select('id,email,nombre,roles,activo').eq('id', user.id).single();
  if (!data || !data.activo || data.roles.length === 0) redirect('/sin-acceso');
  return data as Perfil;
}

export async function requireRol(...roles: Rol[]) {
  const p = await getPerfil();
  if (!tiene(p, ...roles)) redirect('/sin-acceso');
  return p;
}
