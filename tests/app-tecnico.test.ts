import { describe, expect, test, vi } from 'vitest';
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
import { huella, limpiarCodigo, nuevoCodigo, puedeUsarApp, verCodigo } from '../lib/app-tecnico';

describe('códigos de acceso a la app', () => {
  test('8 caracteres sin letras que se confundan', () => {
    for (let i = 0; i < 200; i++) expect(nuevoCodigo()).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });
  test('se puede tipear con guion, espacios o en minúsculas', () => {
    expect(limpiarCodigo(' k7pq-4xma ')).toBe('K7PQ4XMA');
    expect(verCodigo('K7PQ4XMA')).toBe('K7PQ-4XMA');
  });
  test('solo se guarda la huella, nunca el código', () => {
    expect(huella('K7PQ4XMA')).toHaveLength(64);
    expect(huella('K7PQ4XMA')).not.toContain('K7PQ');
  });
  test('solo team leaders y torristas pueden usar la app', () => {
    expect(puedeUsarApp('T. Leader')).toBe(true);
    expect(puedeUsarApp('Torrista')).toBe(true);
    expect(puedeUsarApp('Installer')).toBe(false);
    expect(puedeUsarApp('Chofer')).toBe(false);
    expect(puedeUsarApp(null)).toBe(false);
  });
});
