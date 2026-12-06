import { describe, expect, it } from 'vitest';
import { avisosVigentes, copiasDeLaCinta, hoyArgentina } from '@/lib/avisos';
import type { Aviso } from '@/lib/datos/esquemas';

const a = (id: string, extra: Partial<Aviso> = {}): Aviso => ({ id, texto: id, tono: 'info', ...extra });

describe('avisosVigentes', () => {
  it('deja pasar los que no tienen fechas y filtra por desde/hasta inclusive', () => {
    const lista = [a('siempre'), a('futuro', { desde: '2026-10-07' }), a('vencido', { hasta: '2026-09-01' }), a('hoy', { desde: '2026-09-13', hasta: '2026-09-13' })];
    expect(avisosVigentes(lista, '2026-09-13').map((x) => x.id)).toEqual(['siempre', 'hoy']);
    expect(avisosVigentes(lista, '2026-10-07').map((x) => x.id)).toEqual(['siempre', 'futuro']);
  });
  it('hoyArgentina devuelve YYYY-MM-DD', () => {
    expect(hoyArgentina()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// La cinta corre media pista por vuelta: al final de cada vuelta queda a la vista la mitad de las copias, y tiene que
// llenar la pantalla más ancha (3440 px) o se ve un hueco. El aviso del 140 mide 376 px en el navegador (06/12/2026,
// Archivo a 14 px, con la marca de carril); un incidente corto («RN 34 · Banquina en reparación.»), unos 250.
describe('copiasDeLaCinta', () => {
  it('con el aviso del 140 solo, la mitad de las copias llena 3440 px', () => {
    const copias = copiasDeLaCinta(['Emergencias en la ruta: llamá al 140, las 24 horas.']);
    expect(copias % 2).toBe(0);
    expect((copias / 2) * 376).toBeGreaterThanOrEqual(3440);
  });
  it('sin avisos fijos alcanza para un incidente corto, que llega después', () => {
    expect((copiasDeLaCinta([]) / 2) * 250).toBeGreaterThanOrEqual(3440);
  });
  it('con avisos que ya llenan la pantalla, dos copias, como siempre', () => {
    expect(copiasDeLaCinta(['x'.repeat(700)])).toBe(2);
  });
});
