/**
 * ¿Corresponde avisar hoy? Devuelve el umbral (días antes, o 0 = ya venció) o null.
 * Avisa exactamente el día en que faltan N días (N en avisos), y una vez cuando vence.
 */
export function umbralDeAviso(dias: number | null, avisos: number[]): number | null {
  if (dias == null) return null;
  if (dias <= 0) return 0;
  return avisos.includes(dias) ? dias : null;
}

export function textoVencimiento(nombre: string, tipo: string, vence: string, dias: number) {
  const nom = nombre.split(' ')[0];
  if (dias < 0) return `${nom}, tu ${tipo} venció el ${vence}. Hasta renovarlo no podés salir a campo. Mandá la renovación por acá (opción "Enviar documento").`;
  if (dias === 0) return `${nom}, tu ${tipo} vence HOY (${vence}). Mandá la renovación por acá (opción "Enviar documento").`;
  return `${nom}, tu ${tipo} vence el ${vence} (en ${dias} días). Cuando lo renueves, mandá la foto por acá (opción "Enviar documento").`;
}
