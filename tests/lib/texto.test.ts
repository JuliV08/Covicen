import { describe, expect, it } from 'vitest';
import { conMinuscula, enumerar } from '@/lib/texto';

// Una sola función para todas las listas que salen de un dato (bug #1): antes estaba copiada en cinco lugares.
describe('enumerar', () => {
  it('uno, dos y tres elementos: «A», «A y B», «A, B y C»', () => {
    expect(enumerar(['RN 9'])).toBe('RN 9');
    expect(enumerar(['RN 9', 'RN 19'])).toBe('RN 9 y RN 19');
    expect(enumerar(['Carcarañá', 'James Craik', 'Franck'])).toBe('Carcarañá, James Craik y Franck');
  });
  it('sin elementos, nada', () => {
    expect(enumerar([])).toBe('');
  });
  // Las estaciones con su km (preguntas frecuentes) traen comas adentro: «Franck (RN 19, km 19,95)». La «y» va entre
  // los dos últimos elementos, no en la última coma del texto.
  it('elementos con comas adentro: la «y» va antes del último elemento', () => {
    expect(enumerar(['Carcarañá (RN 9, km 340)', 'Franck (RN 19, km 19,95)'])).toBe('Carcarañá (RN 9, km 340) y Franck (RN 19, km 19,95)');
    expect(enumerar(['A (RN 9, km 1)', 'B (RN 9, km 2)', 'C (RN 34, km 3)'])).toBe('A (RN 9, km 1), B (RN 9, km 2) y C (RN 34, km 3)');
  });
});

describe('conMinuscula', () => {
  it('baja solo la primera letra, para meter un texto del dato en el medio de una oración', () => {
    expect(conMinuscula('Autopista Rosario–Córdoba')).toBe('autopista Rosario–Córdoba');
    expect(conMinuscula('Él')).toBe('él');
    expect(conMinuscula('')).toBe('');
  });
});
