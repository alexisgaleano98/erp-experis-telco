/** Reglas de las cuadrillas: cómo se arma una completa en cada proyecto y qué estado mostrar en el tablero. */

export type Miembro = { id: string; cargo: string; telefono_whatsapp: string | null };
export type Estado = { tono: 'ok' | 'warn' | 'crit' | 'neutral'; texto: string };

/**
 * Composición de una cuadrilla completa, por nombre de proyecto.
 * Para cambiarla (o sumar un proyecto nuevo) se edita esta tabla.
 */
export const COMPOSICION: Record<string, Record<string, number>> = {
  SWAP: { 'T. Leader': 1, Torrista: 1, Installer: 1 },
  TSS: { 'T. Leader': 1, Torrista: 1 },
};
export const NOMBRE_CARGO: Record<string, string> = { 'T. Leader': 'team leader', Torrista: 'torrista', Installer: 'installer', Chofer: 'chofer', Otro: 'otro' };
export const enLista = (xs: string[]) => xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0];

/** Qué falta y qué sobra respecto de la composición del proyecto (null si el proyecto no tiene una definida). */
export function revisarComposicion(miembros: { cargo: string }[], proyecto?: string) {
  const regla = proyecto ? COMPOSICION[proyecto.trim().toUpperCase()] : undefined;
  if (!regla) return null;
  const hay: Record<string, number> = {};
  for (const m of miembros) hay[m.cargo] = (hay[m.cargo] ?? 0) + 1;
  const faltan: string[] = [], sobran: string[] = [];
  for (const [cargo, n] of Object.entries(regla)) for (let i = hay[cargo] ?? 0; i < n; i++) faltan.push(NOMBRE_CARGO[cargo] ?? cargo);
  for (const [cargo, n] of Object.entries(hay)) for (let i = regla[cargo] ?? 0; i < n; i++) sobran.push(NOMBRE_CARGO[cargo] ?? cargo);
  return { faltan, sobran, regla };
}

export function estadoDe(miembros: Miembro[], bloqueado: Map<string, boolean>, proyecto?: string): Estado {
  if (!miembros.length) return { tono: 'neutral', texto: 'Vacía' };
  const tls = miembros.filter((m) => m.cargo === 'T. Leader');
  if (!tls.length) return { tono: 'crit', texto: 'Sin team leader' };
  const bloq = miembros.filter((m) => bloqueado.get(m.id)).length;
  if (bloq) return { tono: 'crit', texto: `${bloq} con doc. vencida` };
  const comp = revisarComposicion(miembros, proyecto);
  if (comp?.faltan.length) return { tono: 'warn', texto: `Falta ${enLista(comp.faltan)}` };
  if (tls.every((t) => !t.telefono_whatsapp)) return { tono: 'warn', texto: 'TL sin celular' };
  if (comp?.sobran.length) return { tono: 'warn', texto: `Sobra ${enLista(comp.sobran)}` };
  return { tono: 'ok', texto: comp ? 'Completa' : 'En orden' };
}
