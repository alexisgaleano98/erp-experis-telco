/** Reglas del pedido de EPP/herramientas desde la app de técnicos. */

// `valor` es lo que se guarda (los mismos motivos que usa el ERP); `label` es lo que ve el técnico.
export const MOTIVOS_APP = [
  { valor: 'Rotura', label: 'Rotura' },
  { valor: 'Desgaste', label: 'Desgaste' },
  { valor: 'Pérdida', label: 'Pérdida o robo' },
  { valor: 'Ingreso nuevo', label: 'Ingreso nuevo' },
  { valor: 'Otro', label: 'Otro' },
] as const;

/** Motivos en los que no hay nada que fotografiar: la foto es opcional. En el resto es obligatoria. */
export const FOTO_OPCIONAL: string[] = ['Pérdida', 'Ingreso nuevo'];

export const fotoObligatoria = (motivo: string) => !!motivo && !FOTO_OPCIONAL.includes(motivo);
