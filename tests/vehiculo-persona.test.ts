import { describe, expect, test } from 'vitest';
import { coincidencia } from '../lib/vehiculos';

const gente = [
  { id: '1', nombre: 'GODOY ANIBAL ALEJANDRO', cargo: 'T. Leader', cuadrilla_id: 6, licencia: true },
  { id: '2', nombre: 'SEBASTIAN EZEQUIEL CASTRO', cargo: 'Torrista', cuadrilla_id: 6, licencia: true },
  { id: '3', nombre: 'Franco Dominguez', cargo: 'T. Leader', cuadrilla_id: 1, licencia: true },
  { id: '4', nombre: 'Juan Dominguez', cargo: 'Torrista', cuadrilla_id: 2, licencia: false },
];

describe('quién maneja: nombre libre que coincide con Personal', () => {
  test('en cualquier orden, sin tildes ni mayúsculas', () => {
    expect(coincidencia('aníbal godoy', gente)?.id).toBe('1');
    expect(coincidencia('Godoy Anibal Alejandro', gente)?.id).toBe('1');
    expect(coincidencia('castro sebastian', gente)?.id).toBe('2');
  });
  test('con una sola palabra no adivina', () => {
    expect(coincidencia('godoy', gente)).toBeNull();
  });
  test('si hay dos posibles, no elige', () => {
    expect(coincidencia('dominguez', gente)).toBeNull();
    expect(coincidencia('franco dominguez', gente)?.id).toBe('3');
  });
  test('alguien que no está en Personal', () => {
    expect(coincidencia('Pedro Pérez', gente)).toBeNull();
  });
});
