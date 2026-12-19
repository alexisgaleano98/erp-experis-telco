/** Cargos del personal. */

/** Gente de campo: va en cuadrillas y se le exige la documentación. */
export const CARGOS_CAMPO = ['T. Leader', 'Torrista', 'Installer', 'Chofer', 'Otro'];

/**
 * Personal de estructura (depósito, oficina): no va en cuadrillas y no se le exige documentación de campo
 * (apto médico, altura, EPP…). Solo se le pide un documento si en Configuración se tilda su cargo a mano.
 */
export const CARGOS_ESTRUCTURA = ['Depósito', 'Oficina'];

export const CARGOS = [...CARGOS_CAMPO, ...CARGOS_ESTRUCTURA];

export const esEstructura = (cargo: string | null | undefined) => CARGOS_ESTRUCTURA.includes(String(cargo ?? ''));
