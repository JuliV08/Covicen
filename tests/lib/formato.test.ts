import { describe, expect, it } from 'vitest';
import { conIva, fechaConDia, fechaCorta, fechaHoraLarga, fechaLarga, hora, kmTexto, moneda, numero } from '@/lib/formato';

const sinNbsp = (s: string) => s.replace(/[  ]/g, ' ');

describe('formato es-AR', () => {
  it('moneda sin decimales con punto de miles', () => expect(sinNbsp(moneda(1399))).toBe('$ 1.399'));
  it('moneda con centavos solo cuando los hay', () => expect(sinNbsp(moneda(1692.79))).toBe('$ 1.692,79'));
  it('conIva redondea al peso', () => expect(conIva(1399, 0.21)).toBe(1693));
  it('fechaLarga no corre un día por zona horaria', () => expect(fechaLarga('2026-10-07')).toBe('7 de octubre de 2026'));
  // Para las preguntas frecuentes (bug #1): «Desde el domingo 11 de octubre de 2026». Sin coma después del día.
  it('fechaConDia lleva el día de la semana y no corre un día por zona horaria', () => {
    expect(fechaConDia('2026-10-11')).toBe('domingo 11 de octubre de 2026');
    expect(fechaConDia('2027-01-03')).toBe('domingo 3 de enero de 2027');
    expect(fechaConDia('2026-10-07')).toBe('miércoles 7 de octubre de 2026');
  });
  it('fechaCorta', () =>expect(fechaCorta('2026-10-07')).toBe('07/10/2026'));
  it('numero con coma decimal', () => expect(numero(679.03, 2)).toBe('679,03'));
  it('kmTexto: coma decimal solo si hay decimales', () => { expect(kmTexto(340)).toBe('340'); expect(kmTexto(19.95)).toBe('19,95'); });
  it('fechaHoraLarga en hora argentina', () => {
    expect(fechaHoraLarga(new Date('2026-09-13T18:04:00Z'))).toBe('13 de septiembre de 2026, 15:04');
  });
  // La hora del incidente (spec §10.1). Reloj de 24 h y siempre en hora argentina: el dato puede venir con cualquier offset.
  it('hora en 24 h y en hora argentina', () => {
    expect(hora(new Date('2026-09-13T10:40:00Z'))).toBe('07:40');
    expect(hora(new Date('2026-09-13T09:00:00-03:00'))).toBe('09:00');
  });
});
