/** Convierte las filas que manda GuardarTodo en FormData, para reutilizar la lógica de guardar de a una. */
export function filasDe(form: FormData): FormData[] {
  let crudo: unknown;
  try { crudo = JSON.parse(String(form.get('filas') || '[]')); } catch { return []; }
  if (!Array.isArray(crudo)) return [];
  return crudo.slice(0, 500).map((o) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) f.set(k, String(v));
    return f;
  });
}
