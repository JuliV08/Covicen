import { describe, expect, it } from 'vitest';
import { esquemaSello } from '@/lib/datos/esquemas';
import { selloDelArmado } from '@/lib/sello';

// El sello /publicado.json (spec §7.6): qué versión de cada novedad quedó en la web en este armado. El sistema lo lee
// para pasar una publicación a «En la web desde las HH:MM»; si la versión no coincide, a los 30 minutos dice «No llegó».
const armadoEn = new Date('2026-11-24T06:07:12.000Z');

describe('selloDelArmado', () => {
  it('usa la versión de la API y, en local, el digest', () => {
    const sello = selloDelArmado(
      [
        { id: '2026-11-24-peaje-sur', digest: 'd1', data: { version: 'a1b2c3d4e5f6' } },
        { id: '2026-08-24-adjudicacion-tramo-centro', digest: '9f8e7d6c', data: {} },
      ],
      armadoEn,
      'api',
    );
    expect(sello).toEqual({
      armadoEn: '2026-11-24T06:07:12.000Z',
      fuente: 'api',
      colecciones: { novedades: { '2026-11-24-peaje-sur': 'a1b2c3d4e5f6', '2026-08-24-adjudicacion-tramo-centro': '9f8e7d6c' } },
    });
  });

  // Astro tipa el digest como texto o número; el contrato pide texto.
  it('un digest numérico va como texto', () => {
    expect(selloDelArmado([{ id: 'a', digest: 123456, data: {} }], armadoEn, 'local').colecciones).toEqual({ novedades: { a: '123456' } });
  });

  it('cumple esquemaSello', () => {
    const sello = selloDelArmado([{ id: 'a', digest: 'd1', data: {} }], armadoEn, 'local');
    expect(esquemaSello.safeParse(sello).success).toBe(true);
  });

  it('sin novedades, la colección va vacía y sigue cumpliendo', () => {
    const sello = selloDelArmado([], armadoEn, 'local');
    expect(sello.colecciones).toEqual({ novedades: {} });
    expect(esquemaSello.safeParse(sello).success).toBe(true);
  });

  // Sin versión el sistema nunca podría confirmarla: mejor que el armado lo diga que publicar un sello que miente.
  it('una entrada sin versión ni digest frena el armado', () => {
    expect(() => selloDelArmado([{ id: 'sin-version', data: {} }], armadoEn, 'api')).toThrow(/sin-version/);
  });
});
