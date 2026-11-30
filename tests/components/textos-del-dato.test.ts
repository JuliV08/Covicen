import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Home from '@/components/home/Home.astro';
import Proximamente from '@/layouts/Proximamente.astro';
import ElTramo from '@/pages/el-tramo.astro';
import Emergencias from '@/pages/emergencias.astro';
import Peaje, { getStaticPaths } from '@/pages/peajes/[slug].astro';
import QuienesSomos from '@/pages/quienes-somos.astro';
import SeguridadVial from '@/pages/seguridad-vial.astro';
import Tarifas from '@/pages/tarifas.astro';
import type { Tarifario, Tramo } from '@/lib/datos/esquemas';
import { numero } from '@/lib/formato';

// Bug #1 (spec §8): los textos que repetían a mano un dato del tramo o del tarifario salen del dato. Las páginas leen
// los datos adentro, así que acá se reemplazan con un mock (vi.mock se eleva por encima de los imports): `ajuste`
// transforma el tramo y el tarifario de cada test, y vuelve a dejarlos como están después. Con los datos de hoy, cada
// texto da el de hoy (lo prueban los tests de cada página); acá se prueba que cambia con el dato.
const ajuste = vi.hoisted(() => ({
  tramo: (t: Tramo): Tramo => t,
  tarifario: (t: Tarifario): Tarifario => t,
}));
vi.mock('@/lib/datos', async (original) => {
  const real = await original<typeof import('@/lib/datos')>();
  return {
    ...real,
    datos: {
      ...real.datos,
      tramo: async () => ajuste.tramo(await real.datos.tramo()),
      tarifario: async () => ajuste.tarifario(await real.datos.tarifario()),
    },
  };
});
// «Qué asume Covicen» y «Quién nos controla» (Quiénes somos) están escondidos, pero los dos nombran los km: se prenden
// acá para que el día que vuelvan no traigan un número escrito a mano.
vi.mock('@/lib/publicado', async (original) => {
  const real = await original<typeof import('@/lib/publicado')>();
  return { publicado: Object.freeze({ ...real.publicado, queAsumimos: true, quienNosControla: true }) };
});

const render = async (Pagina: unknown, url: string, extra: Record<string, unknown> = {}) =>
  (await AstroContainer.create()).renderToString(Pagina as never, { request: new Request(`https://covicen.test${url}`), ...extra });
const peaje = async (slug: string) => {
  const rutas = await getStaticPaths();
  return render(Peaje, `/peajes/${slug}/`, { params: { slug }, props: rutas.find((r) => r.params.slug === slug)!.props });
};
const descripcion = (html: string) => /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/[  ]/g, ' ').replace(/\s+/g, ' ');

afterEach(() => {
  ajuste.tramo = (t) => t;
  ajuste.tarifario = (t) => t;
});

describe('los km salen del tramo', () => {
  it('un tramo de 700,5 km: cada página dice el número que da `numero` y ninguna dice 679', async () => {
    ajuste.tramo = (t) => ({ ...t, km: 700.5 });
    const [km, km2] = [numero(700.5), numero(700.5, 2)];
    const home = await render(Home, '/');
    expect(descripcion(home)).toContain(`Concesiones: ${km} km sobre`);
    expect(texto(home)).toContain(`Covicen opera y conserva los ${km} km del Tramo Centro`);
    const tramo = await render(ElTramo, '/el-tramo/');
    expect(descripcion(tramo)).toContain(`Concesiones: ${km2} km sobre`);
    expect(texto(tramo)).toContain(`${km} km entre Santa Fe y Córdoba`);
    const quienes = await render(QuienesSomos, '/quienes-somos/');
    expect(descripcion(quienes)).toContain(`Covicen cuida ${km} km de las rutas nacionales`);
    expect(texto(quienes)).toContain(`Tramo Centro de la Red Federal de Concesiones: ${km2} km de las rutas nacionales`);
    expect(texto(quienes)).toContain(`Conservar los ${km} km`);
    expect(texto(quienes)).toContain(`Centro: ${km2} km sobre`);
    const proximamente = await render(Proximamente, '/');
    expect(texto(proximamente)).toContain(`Concesiones: ${km2} km sobre`);
    // Sobre el HTML entero, con el <head>: la descripción y el JSON-LD también cuentan.
    for (const [pagina, html] of [['home', home], ['el tramo', tramo], ['quiénes somos', quienes], ['próximamente', proximamente]] as const) {
      expect(texto(html), `${pagina} todavía dice 679`).not.toMatch(/679(,03)?\s*km/);
      expect(descripcion(html), `la descripción de ${pagina} todavía dice 679`).not.toContain('679');
    }
  });
});

describe('las estaciones salen del cuadro', () => {
  it('un cuadro que rige solo en Leones: /tarifas/ y las estaciones que todavía no cobran lo nombran', async () => {
    ajuste.tarifario = (t) => ({ ...t, cabinas: ['leones'] });
    expect(descripcion(await render(Tarifas, '/tarifas/'))).toContain('peajes del Tramo Centro (Leones): ');
    expect(texto(await peaje('totoras'))).toContain('cuando esté construida, con el mismo cuadro tarifario que Leones.');
    // La estación no se nombra a sí misma como referencia: sin otra donde rija, la frase termina en «construida».
    const leones = texto(await peaje('leones'));
    expect(leones).toContain('la habilita Vialidad Nacional cuando esté construida.');
    expect(leones).not.toContain('mismo cuadro tarifario que Leones');
  });
});

// Desde S3 el panel deja publicar la destacada sin monto si lleva una nota que explique el guion: la descripción de
// /tarifas/ para buscadores no puede quedar con «: por auto» y dos espacios. Con monto, el texto de hoy (lo prueba
// tests/components/tarifas.test.ts letra por letra).
describe('la descripción de Tarifas sigue a la destacada', () => {
  const destacadaCon = (cambio: Partial<Tarifario['tarifas'][number]>) => (t: Tarifario): Tarifario => ({
    ...t,
    tarifas: t.tarifas.map((f) => (f.categoria === (t.categoriaDestacada ?? t.tarifas[0]!.categoria) ? { ...f, ...cambio } : f)),
  });
  const deTarifas = async () => descripcion(await render(Tarifas, '/tarifas/')).replace(/[  ]/g, ' ');
  const COLA = 'Cuadro tarifario por estación, TelePASE, pago en la vía y exenciones.';

  it('sin monto no inventa un precio ni deja el hueco', async () => {
    ajuste.tarifario = destacadaCon({ montoSinIva: null, montoConIva: null, nota: 'Se publica cuando Vialidad Nacional homologue el cuadro.' });
    expect(await deTarifas()).toBe(`Cuadro tarifario vigente en los peajes del Tramo Centro (Carcarañá, James Craik y Franck). ${COLA}`);
  });

  it('sin monto y con resolución, la resolución sigue a las estaciones', async () => {
    const sinMonto = destacadaCon({ montoSinIva: null, montoConIva: null, nota: 'A homologar.' });
    ajuste.tarifario = (t) => ({ ...sinMonto(t), resolucion: 'Resolución 248/2026' });
    expect(await deTarifas()).toBe(`Cuadro tarifario vigente en los peajes del Tramo Centro (Carcarañá, James Craik y Franck), Resolución 248/2026. ${COLA}`);
  });

  it('el precio es por el vehículo de la destacada, no siempre por auto', async () => {
    ajuste.tarifario = (t) => ({ ...t, categoriaDestacada: 'cat-2' });
    expect(await deTarifas()).toContain(': $ 3.700,20 por camioneta. ');
  });
});

describe('las rutas salen del tramo', () => {
  it('sin la RN 34: la home, el tramo, emergencias y seguridad vial nombran solo las que quedan', async () => {
    ajuste.tramo = (t) => ({ ...t, rutas: t.rutas.filter((r) => r.nombre !== 'RN 34') });
    expect(descripcion(await render(Home, '/'))).toContain('km sobre RN 9 y RN 19 en Córdoba y Santa Fe.');
    const tramo = await render(ElTramo, '/el-tramo/');
    expect(descripcion(tramo)).toContain('km sobre RN 9 (autopista Rosario–Córdoba) y RN 19, en Córdoba y Santa Fe.');
    expect(texto(tramo)).toContain('km entre Santa Fe y Córdoba: la autopista Rosario–Córdoba y la RN 19 desde Santo Tomé. Tocá');
    expect(descripcion(await render(Emergencias, '/emergencias/'))).toContain('en el Tramo Centro (RN 9 y RN 19): qué hacer');
    const seguridad = await render(SeguridadVial, '/seguridad-vial/');
    expect(descripcion(seguridad)).toContain('Consejos de seguridad vial para RN 9 y RN 19 y qué hacer');
    expect(texto(seguridad)).toContain('Recomendaciones para circular por la RN 9 y la RN 19.');
  });

  it('con los datos de hoy, emergencias y seguridad vial dicen lo de hoy', async () => {
    expect(descripcion(await render(Emergencias, '/emergencias/'))).toBe(
      'Emergencias y auxilio en ruta en el Tramo Centro (RN 9, RN 19 y RN 34): qué hacer ante un desperfecto o accidente y a quién llamar.',
    );
    const seguridad = await render(SeguridadVial, '/seguridad-vial/');
    expect(descripcion(seguridad)).toBe(
      'Consejos de seguridad vial para RN 9, RN 19 y RN 34 y qué hacer ante una emergencia en la ruta: salir de la calzada, protegerse, llamar al 140 y esperar el auxilio gratuito.',
    );
    expect(texto(seguridad)).toContain('Recomendaciones para circular por la RN 9, la RN 19 y la RN 34.');
  });

  it('con los datos de hoy, las secciones escondidas de Quiénes somos dicen lo de hoy', async () => {
    const quienes = texto(await render(QuienesSomos, '/quienes-somos/'));
    expect(quienes).toContain('Conservar los 679 km');
    expect(quienes).toContain('Centro: 679,03 km sobre RN 9, RN 19, RN 34, en Córdoba y Santa Fe.');
  });
});
