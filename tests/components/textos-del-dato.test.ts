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

// W7 (M3 y M4 de la revisión final): la cantidad de rutas, las rutas y las provincias también salen del tramo. Hasta W7
// el título de la sección del tramo en la portada decía «Tres rutas» escrito a mano, Quiénes somos decía «en tres rutas
// y dos provincias», varias descripciones decían «Córdoba y Santa Fe», y el Hero, el pie, el JSON-LD, Quiénes somos y
// Próximamente leían las rutas y las provincias de la empresa: dos fuentes para el mismo dato. Una ruta que sale del
// tramo en el panel dejaba «Tres rutas» al lado de un contador que decía 2.
describe('las rutas y las provincias salen del tramo, en todas partes', () => {
  const organizacion = (html: string) =>
    [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>).find((b) => b['@type'] === 'Organization');
  const ESCRITO_A_MANO = /[Tt]res rutas|dos provincias|Córdoba y Santa Fe/;

  it('dos rutas y tres provincias: la portada, El tramo, Quiénes somos, el pie, el JSON-LD y Próximamente lo dicen', async () => {
    ajuste.tramo = (t) => ({ ...t, rutas: t.rutas.filter((r) => r.nombre !== 'RN 34'), provincias: [...t.provincias, 'Buenos Aires'] });
    const PROVINCIAS = 'Córdoba, Santa Fe y Buenos Aires';

    const home = await render(Home, '/');
    expect(texto(home)).toContain('Dos rutas nacionales bajo una misma concesión');
    expect(texto(home)).toMatch(/Concesionaria del Tramo Centro · RN 9 · RN 19 (?!·)/);
    expect(texto(home)).toContain(`RN 9 y RN 19 , entre ${PROVINCIAS}.`);
    expect(descripcion(home)).toContain(`km sobre RN 9 y RN 19 en ${PROVINCIAS}. Tarifas`);
    expect(texto(home), 'el pie').toContain(`Concesiones . RN 9 · RN 19 · ${PROVINCIAS}.`);
    expect(organizacion(home)?.description).toBe(`Concesionaria del Tramo Centro de la Red Federal de Concesiones: RN 9, RN 19 en ${PROVINCIAS}.`);
    expect(organizacion(home)?.areaServed).toEqual(['Córdoba', 'Santa Fe', 'Buenos Aires'].map((name) => ({ '@type': 'AdministrativeArea', name })));

    const tramo = await render(ElTramo, '/el-tramo/');
    expect(descripcion(tramo)).toContain(`RN 19, en ${PROVINCIAS}. Mapa interactivo`);
    // La bajada nombra las provincias al revés que el dato: ver el comentario en src/pages/el-tramo.astro.
    expect(texto(tramo)).toContain('km entre Buenos Aires, Santa Fe y Córdoba: la autopista Rosario–Córdoba');
    // El contador de provincias: la lista con comas y una sola «y», no «Córdoba y Santa Fe y Buenos Aires».
    expect(texto(tramo)).toContain(`3 provincias ${PROVINCIAS}`);
    expect(texto(tramo)).not.toContain('Santa Fe y Buenos Aires y');
    expect(texto(tramo)).not.toContain('Córdoba y Santa Fe y');

    const quienes = await render(QuienesSomos, '/quienes-somos/');
    expect(descripcion(quienes)).toContain(`km de las rutas nacionales 9 y 19 entre ${PROVINCIAS}: el Tramo Centro`);
    expect(texto(quienes)).toContain(`km de las rutas nacionales 9 y 19, entre ${PROVINCIAS}.`);
    expect(texto(quienes)).toContain('en dos rutas y tres provincias');
    expect(texto(quienes)).toContain('forestación de las dos rutas, todos los días');
    expect(texto(quienes)).toContain(`km sobre RN 9, RN 19, en ${PROVINCIAS}.`);

    const proximamente = await render(Proximamente, '/');
    expect(texto(proximamente)).toMatch(/Concesionaria del Tramo Centro · RN 9 · RN 19 (?!·)/);
    expect(texto(proximamente)).toContain(`km sobre RN 9, RN 19, entre ${PROVINCIAS}.`);
    expect(organizacion(proximamente)?.areaServed).toHaveLength(3);

    for (const [pagina, html] of [['home', home], ['quiénes somos', quienes], ['próximamente', proximamente]] as const) {
      expect(texto(html), `${pagina} todavía repite un dato del tramo a mano`).not.toMatch(ESCRITO_A_MANO);
      expect(descripcion(html), `la descripción de ${pagina} todavía repite un dato del tramo a mano`).not.toMatch(ESCRITO_A_MANO);
    }
    expect(descripcion(tramo)).not.toMatch(ESCRITO_A_MANO);
  });

  it('una ruta y una provincia: todo en singular', async () => {
    ajuste.tramo = (t) => ({ ...t, rutas: [t.rutas[0]!], provincias: ['Córdoba'] });
    const home = await render(Home, '/');
    expect(texto(home)).toContain('Una ruta nacional bajo una misma concesión');
    expect(texto(home)).toMatch(/RN 9\s*, entre Córdoba\./);
    expect(texto(home), 'la etiqueta del contador de rutas').toContain('ruta: RN 9');
    expect(texto(home)).not.toContain('rutas: RN 9');
    const quienes = await render(QuienesSomos, '/quienes-somos/');
    expect(descripcion(quienes)).toContain('km de la ruta nacional 9 entre Córdoba: el Tramo Centro');
    expect(texto(quienes)).toContain('en una ruta y una provincia');
    expect(texto(quienes)).toContain('forestación de la ruta, todos los días');
    const tramo = await render(ElTramo, '/el-tramo/');
    expect(texto(tramo), 'el contador de provincias').toContain('1 provincia Córdoba');
    expect(texto(tramo)).not.toContain('1 provincias');
  });

  it('con los datos de hoy, los textos de hoy', async () => {
    const home = await render(Home, '/');
    expect(texto(home)).toContain('Tres rutas nacionales bajo una misma concesión');
    expect(texto(home)).toMatch(/RN 9, RN 19 y RN 34\s*, entre Córdoba y Santa Fe\./);
    expect(texto(home)).toContain('Concesionaria del Tramo Centro · RN 9 · RN 19 · RN 34');
    expect(texto(home), 'el pie').toContain('Concesiones . RN 9 · RN 19 · RN 34 · Córdoba y Santa Fe.');
    expect(organizacion(home)?.description).toBe('Concesionaria del Tramo Centro de la Red Federal de Concesiones: RN 9, RN 19, RN 34 en Córdoba y Santa Fe.');
    expect(texto(await render(ElTramo, '/el-tramo/'))).toContain('679 km entre Santa Fe y Córdoba: la autopista');
    const quienes = await render(QuienesSomos, '/quienes-somos/');
    expect(descripcion(quienes)).toContain('Covicen cuida 679 km de las rutas nacionales 9, 19 y 34 entre Córdoba y Santa Fe: el Tramo Centro');
    expect(texto(quienes)).toContain('en tres rutas y dos provincias');
    expect(texto(quienes)).toContain('forestación de las tres rutas, todos los días');
  });
});

// W7 (M6 de la revisión final): el contador de El tramo en la portada cortaba los decimales (`Math.floor`) y el Hero
// redondeaba (`numero`). Con 679,6 km la misma portada decía 680 arriba y 679 abajo. Ahora los dos redondean como el
// resto del sitio.
describe('el largo se redondea de una sola manera en la portada', () => {
  it('679,6 km: el Hero, el contador de El tramo y la descripción dicen 680', async () => {
    ajuste.tramo = (t) => ({ ...t, km: 679.6 });
    expect(numero(679.6)).toBe('680');
    const home = await render(Home, '/');
    expect(texto(home)).toContain('los 680 km del Tramo Centro');
    expect(descripcion(home)).toContain(': 680 km sobre');
    expect(home).toMatch(/data-contador="680"[^>]*>680</);
    expect(home).not.toMatch(/data-contador="679"|>679</);
  });

  it('679,4 km: los tres dicen 679', async () => {
    ajuste.tramo = (t) => ({ ...t, km: 679.4 });
    const home = await render(Home, '/');
    expect(texto(home)).toContain('los 679 km del Tramo Centro');
    expect(home).toMatch(/data-contador="679"[^>]*>679</);
  });

  // El mismo corte estaba en la página El tramo: la bajada decía 680 y el contador de al lado, 679.
  it('679,6 km: en /el-tramo/, la bajada y el contador dicen 680', async () => {
    ajuste.tramo = (t) => ({ ...t, km: 679.6 });
    const pagina = await render(ElTramo, '/el-tramo/');
    expect(texto(pagina)).toContain('680 km entre Santa Fe y Córdoba');
    expect(pagina).toMatch(/data-contador="680"[^>]*>680</);
    expect(pagina).not.toMatch(/data-contador="679"|>679</);
  });
});
