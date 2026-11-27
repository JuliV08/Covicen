import { afterEach, describe, expect, it, vi } from 'vitest';
import { esquemaSello } from '@/lib/datos/esquemas';
import { selloDelArmado } from '@/lib/sello';
import { GET } from '@/pages/publicado.json.ts';

// La página del sello lee la colección y la config: las dos se reemplazan acá (vi.mock se eleva por encima de los
// imports). `ajuste` deja cambiar entre el sitio entero y la portada sola de un test a otro.
const ajuste = vi.hoisted(() => ({ sitioCompleto: true }));
vi.mock('@/lib/config', async (original) => {
  const real = await original<typeof import('@/lib/config')>();
  return { config: { ...real.config, fuenteDatos: 'local', get sitioCompleto() { return ajuste.sitioCompleto; } } };
});
vi.mock('astro:content', () => ({
  getCollection: async () => [
    { id: '2026-08-24-adjudicacion-tramo-centro', digest: 'd1', data: {} },
    { id: '2026-10-11-nuevo-cuadro-tarifario', digest: 'd2', data: {} },
  ],
}));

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

describe('/publicado.json', () => {
  afterEach(() => {
    ajuste.sitioCompleto = true;
  });
  const leer = async () => esquemaSello.parse(await (await GET({} as never)).json());

  it('con el sitio entero lista cada novedad de la colección', async () => {
    expect((await leer()).colecciones).toEqual({ novedades: { '2026-08-24-adjudicacion-tramo-centro': 'd1', '2026-10-11-nuevo-cuadro-tarifario': 'd2' } });
  });

  // Con la portada sola el armado borra las páginas de las novedades (scripts/lib/solo-portada.ts): si el sello las
  // listara, el sistema diría «En la web» de algo que no se ve.
  it('con la portada sola no lista ninguna novedad', async () => {
    ajuste.sitioCompleto = false;
    const sello = await leer();
    expect(sello.colecciones).toEqual({ novedades: {} });
    expect(sello.fuente).toBe('local');
  });
});
