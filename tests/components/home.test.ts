import { readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import ElTramo from '@/components/home/ElTramo.astro';
import Home from '@/components/home/Home.astro';
import Hero from '@/components/home/Hero.astro';
import NovedadesRecientes from '@/components/home/NovedadesRecientes.astro';
import TarifaDestacada from '@/components/home/TarifaDestacada.astro';
import Faq from '@/components/Faq.astro';
import type { Tarifario } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { numero } from '@/lib/formato';

const render = async (C: unknown, props: Record<string, unknown>) => (await AstroContainer.create()).renderToString(C as never, { props });
// El Hero recibe el tramo (bug #1 y W7): los km, las rutas y las provincias salen de ahí, no de la empresa.
const propsHero = async () => ({ tramo: await fuenteLocalJson.tramo() });
// Intl separa "$" del número con un espacio no separable (U+00A0 o U+202F): se normaliza con escapes, no con literales.
const sinEspaciosDuros = (html: string) => html.replace(/[  ]/g, ' ');

// La home se renderiza entera para mirar su FORMA: qué secciones trae y cuáles no. Ojo: la colección `novedades`
// (astro:content) está vacía fuera de un build, así que NovedadesRecientes no aparece acá y no se puede afirmar
// nada sobre ella desde este test; su lugar en la home lo verifica `pnpm verificar` sobre dist/.
const renderHome = async () =>
  (await AstroContainer.create()).renderToString(Home, { request: new Request('https://covicen.test/') });

describe('Home', () => {
  // La home acordada el 20/09/2026: portada, accesos, El tramo con el mapa, novedades y cierre de contacto. Nada
  // más. Los cuatro componentes que salieron siguen en el repo (la decisión fue de recorte, no de contenido), así
  // que lo único que impide que vuelvan sin que nadie lo decida es este test.
  it('la home trae las cinco secciones acordadas y ninguna más', async () => {
    const html = await renderHome();
    // Solo El tramo lleva id de los que quedan: portada, accesos y cierre no lo necesitan, y NovedadesRecientes no
    // aparece acá porque astro:content está vacío fuera de un build (su lugar lo verifica `pnpm verificar`).
    expect([...html.matchAll(/<section[^>]*id="([^"]+)"/g)].map((m) => m[1])).toEqual(['tramo']);
    for (const [seccion, marca] of [['la tarifa destacada', 'id="tarifa"'], ['obras', 'id="obras"'],
                                    ['servicios', 'id="servicios"'], ['el consorcio', 'id="consorcio"'],
                                    ['las preguntas frecuentes', 'id="faq"']] as const) {
      expect(html, `volvió ${seccion} a la home`).not.toContain(marca);
    }
    // El mapa interactivo viaja adentro de El tramo (está en la home desde septiembre, no hubo que moverlo).
    expect(html, 'la home perdió el mapa interactivo').toContain('data-estacion=');
    // Sin números de sección (24/09/2026): el «01» de El tramo se fue con los del resto del sitio.
    expect(html, 'volvió un número de sección').not.toMatch(/>0\d</);
  });

  // Call del 20/09/2026: obras se esconde y el estado de la traza no va a la home (los datos de estado-ruta.json
  // son de ejemplo, y un corte inventado que se lee como real es el error más caro del sitio).
  it('la home no habla de obras ni muestra el estado de la traza de ejemplo', async () => {
    const html = await renderHome();
    expect(html, 'volvió el enlace a obras').not.toContain('href="/obras/"');
    expect(html, 'volvió el estado de la traza con datos de muestra').not.toContain('Datos de ejemplo');
    expect(html).not.toContain('Primero las obras');
    expect(html).not.toContain('id="obras"');
  });

  // Bug #1: la descripción y la etiqueta de las rutas salen del tramo. Con los datos de hoy, el texto de hoy; con datos
  // cambiados lo prueba textos-del-dato.test.ts (la home lee los datos adentro, hay que reemplazarlos con un mock).
  it('con los datos de hoy, la descripción y la etiqueta de las rutas dicen lo de hoy', async () => {
    const html = await renderHome();
    expect(/<meta name="description" content="([^"]*)"/.exec(html)?.[1]).toBe(
      'Covicen, concesionaria del Tramo Centro de la Red Federal de Concesiones: 679 km sobre RN 9, RN 19 y RN 34 en Córdoba y Santa Fe. Tarifas, peajes, medios de pago y emergencias.',
    );
    expect(html).toContain('>rutas: RN 9, RN 19 y RN 34<');
  });
});

describe('ElTramo (home)', () => {
  // ElTramo recibe el tramo como prop: el dato cambiado entra directo, sin mock.
  it('la etiqueta de las rutas sale de tramo.rutas', async () => {
    const tramo = await fuenteLocalJson.tramo();
    const html = await render(ElTramo, { tramo: { ...tramo, rutas: tramo.rutas.slice(0, 2) } });
    expect(html).toContain('>rutas: RN 9 y RN 19<');
  });
});

describe('Hero', () => {
  it('un h1, los km del dato y los dos CTAs', async () => {
    const html = await render(Hero, await propsHero());
    expect(html.match(/<h1/g)?.length).toBe(1);
    expect(html).toContain('Viajá por nuestras rutas en el centro del país');
    expect(html).toContain('679 km del Tramo Centro');
    expect(html).toContain('href="/tarifas/"');
    expect(html).toContain('href="/el-tramo/"');
  });
  it('el párrafo: con los datos de hoy, el de hoy; los km salen del tramo', async () => {
    const parrafo = (html: string) => /<p class="mt-6 max-w-2xl[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    expect(parrafo(await render(Hero, await propsHero()))).toBe(
      'Covicen opera y conserva los 679 km del Tramo Centro de la Red Federal de Concesiones: RN 9, RN 19 y RN 34, entre Córdoba y Santa Fe.',
    );
    const otro = parrafo(await render(Hero, { tramo: { ...(await propsHero()).tramo, km: 700.5 } }));
    expect(otro).toContain(`los ${numero(700.5)} km del Tramo Centro`);
    expect(otro).not.toContain('679');
  });
  // Pedido del 24/09/2026: que la portada se lea definitiva. La fecha de inicio salía TRES veces sobre la foto: en el
  // párrafo, en la cuenta regresiva y en el aviso de la cinta que va pegada al borde del hero. Se fueron las tres.
  // Se mira la home entera y no el Hero solo, porque la cinta entra por un slot desde Home.astro. (Las tarjetas de
  // novedades, que sí nombran el 7 de octubre en sus títulos, no aparecen acá: fuera de un build la colección está
  // vacía. Son noticias con fecha y quedan como están.)
  // Se mira hasta el <footer>: el pie lleva «Última actualización» con la fecha del build, y un build de octubre
  // («1 de octubre de 2026, 19:41») hacía fallar este test todo el mes (se vio el 01/10/2026).
  it('la portada no anuncia la fecha de inicio: ni el párrafo, ni la cuenta regresiva, ni la cinta', async () => {
    const html = (await renderHome()).split('<footer')[0];
    expect(html, 'la home volvió a anunciar la fecha de inicio').not.toContain('de octubre');
    expect(html).not.toContain('data-cuenta-regresiva');
    // Salvo el enlace a la página de la póliza en el menú (05/10/2026), que desde el 06/10 vive en
    // /responsabilidad-civil/: es un enlace, no un anuncio en la portada.
    expect(html.replaceAll('Póliza de responsabilidad civil', '').replaceAll('/responsabilidad-civil/', '')).not.toContain('responsabilidad');
    expect(html, 'la cinta de avisos desapareció de la home').toContain('Emergencias en la ruta');
  });
  // Decisión de Juli (15/09/2026): la primera pantalla del sitio dice UNA cosa y la dice quieta. El hero tenía un
  // carrusel que alternaba la portada con las novedades destacadas y se sacó; las destacadas siguen en la home, en
  // NovedadesRecientes. De paso desapareció la razón por la que el hero cambiaba de alto cada 8 segundos, que le
  // descuadraba el recorte a la foto.
  it('el hero no rota: ni diapositivas, ni controles, ni novedades adentro', async () => {
    const html = await render(Hero, await propsHero());
    for (const marca of ['data-carrusel', 'data-slide', 'data-portada', 'data-pista', 'data-siguiente', 'data-anterior', 'data-pausa', 'rotacion']) {
      expect(html, `el hero volvió a traer ${marca}`).not.toContain(marca);
    }
    expect(html).not.toContain('/novedades/');
  });
  // El párrafo del hero cae sobre la foto a pantalla completa: en texto-2 (gris) daba 3,1:1 sobre el asfalto de la foto
  // de día en tema claro. Va en color pleno, y quien mide que eso alcance es tests/styles/hero-foto.test.ts, que asume
  // justamente --color-texto: si acá vuelve a texto-2, aquella guarda mediría el color equivocado y no se enteraría.
  it('el párrafo del hero va en color pleno, no en texto-2', async () => {
    const html = await render(Hero, await propsHero());
    const parrafo = html.match(/<p class="mt-6 max-w-2xl[^"]*"/)?.[0] ?? '';
    expect(parrafo, 'no encontré el párrafo del hero').toContain('text-texto');
    expect(parrafo).not.toContain('text-texto-2');
  });
  // Con una foto por tema, conmutar es un corte seco (el CSS las alterna con `display`) y el canvas del parallax se
  // remonta: el velo de la disolvencia lo tapa. scripts/tema.ts lo levanta antes de cambiar el tema y lo baja después.
  it('con las dos fotos, el hero trae el velo de la disolvencia de tema', async () => {
    const html = await render(Hero, await propsHero());
    expect(html).toContain('data-velo-tema');
    expect(html).toContain('class="velo-tema"');
    expect(html).toMatch(/data-velo-tema[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-velo-tema/);
    // El velo tapa el hero entero, texto incluido: tiene que quedar fuera del árbol de accesibilidad y sin capturar el puntero.
    expect(readFileSync('src/styles/global.css', 'utf8')).toMatch(/\.velo-tema\s*\{[^}]*pointer-events:\s*none/);
  });
  // Regresión medida en producción (15/09/2026): la foto del tema opuesto nace dentro de un `display: none` y, con
  // carga diferida, el navegador no la baja NUNCA, ni siquiera cuando después se la muestra (quedaba en
  // naturalWidth 0). Donde no corre el canvas del parallax —celular, ventana angosta, menos movimiento— el hero se
  // quedaba sin foto al cambiar de tema. Las dos van `eager`; la que no se ve arranca con prioridad baja.
  it('ninguna de las dos fotos del hero va con carga diferida', async () => {
    const html = await render(Hero, await propsHero());
    const fotos = (html.match(/<img[^>]*>/g) ?? []).filter((i) => i.includes('parallax-2d-img'));
    expect(fotos.length, 'esperaba las dos fotos del hero').toBe(2);
    fotos.forEach((img) => expect(img, 'una foto del hero quedó diferida').not.toContain('loading="lazy"'));
    expect(fotos.filter((i) => i.includes('fetchpriority="high"')).length, 'solo la visible lleva prioridad alta').toBe(1);
    expect(fotos.filter((i) => i.includes('fetchpriority="low"')).length, 'la oculta va en prioridad baja').toBe(1);
  });
  // WCAG 2.2.2 (pausar, detener, ocultar): lo único que se mueve solo en el hero es la foto (dolly lento, que ya se
  // frena con "menos movimiento"). Texto quieto = nada que pausar.
  it('el hero no necesita controles de pausa porque no rota nada', async () => {
    const html = await render(Hero, await propsHero());
    expect(html).not.toContain('data-pausa');
    expect(html).not.toContain('aria-roledescription');
  });
  // `zona-noche` era el parche de cuando la única foto era la nocturna: en tema claro se mostraba esa misma foto, así
  // que la sección entera volvía al tema oscuro para no perder el 4,5:1 del pliego 61.7. Con la foto de día cargada
  // cada tema usa la suya y el parche sobra; el contraste de las dos lo mide tests/styles/hero-foto.test.ts.
  // (El panel del Consorcio sí la sigue llevando: esa foto no tiene versión de día.)
  it('con una foto por tema, el hero sigue el tema y ya no es zona noche', async () => {
    const html = await render(Hero, await propsHero());
    expect(html).not.toMatch(/<section[^>]*class="[^"]*zona-noche/);
    // Una foto por tema: global.css muestra la que corresponde con `display` según html[data-tema].
    expect(html.match(/parallax[^"]*solo-oscuro/g)?.length, 'falta la foto nocturna').toBe(1);
    expect(html.match(/parallax[^"]*solo-claro/g)?.length, 'falta la foto de día').toBe(1);
  });
});

// En la home entera NovedadesRecientes no aparece (astro:content está vacío fuera de un build), así que se prueba
// suelta con novedades armadas acá. Pedido del 24/09/2026: el título es «Novedades», sin número, sin volanta y sin
// «Lo último».
describe('NovedadesRecientes', () => {
  it('se titula «Novedades», sin número ni volanta', async () => {
    const novedad = (n: number) => ({ slug: `n-${n}`, titulo: `Novedad ${n}`, fecha: '2026-09-13', resumen: 'Resumen.', etiquetas: [], destacada: false });
    const html = await render(NovedadesRecientes, { novedades: [novedad(1), novedad(2)] });
    // Se mira el encabezado de la sección: las fechas de las tarjetas también usan la clase eyebrow, y está bien.
    const encabezado = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? '';
    expect(encabezado).toMatch(/<h2[^>]*>Novedades<\/h2>/);
    expect(encabezado, 'volvió la volanta sobre el título').not.toContain('eyebrow');
    expect(html).not.toContain('Lo último');
    expect(html, 'volvió un número de sección').not.toMatch(/>0\d</);
  });
});

describe('TarifaDestacada', () => {
  // El cuadro del 11/10/2026 llegó como comunicado de Covicen, sin número de resolución: no se nombra ninguna ni se
  // enlaza el Boletín Oficial (ese enlace va con la resolución; lo prueba tests/components/tarifas.test.ts).
  it('muestra la categoría destacada al público y la vigencia, sin resolución mientras no la haya', async () => {
    // Intl separa "$" del número con un espacio no separable (U+00A0 o U+202F): se normaliza con escapes, no con literales.
    const html = (await render(TarifaDestacada, { tarifario: await fuenteLocalJson.tarifario(), tramo: await fuenteLocalJson.tramo() })).replace(/[  ]/g, ' ');
    expect(html).toContain('$ 1.850,10');
    expect(html).toContain('Autos');
    expect(html).toContain('$ 1.529,01');
    expect(html).toContain('11 de octubre de 2026');
    expect(html).toContain('Cuadro vigente');
    expect(html).not.toContain('248/2026');
    expect(html).not.toContain('Boletín Oficial');
    expect(html).not.toContain('Tarifa ofertada');
  });
  // `montoSinIva` es nullable en el contrato y significa "sin valor publicado": va el criterio de la casa (esconder,
  // no a confirmar), no un throw que se lleve puesto el build entero del home.
  it('sin valor publicado: no renderiza la sección en vez de romper el build', async () => {
    const base = await fuenteLocalJson.tarifario();
    const sinPrecio = { ...base, tarifas: [{ ...base.tarifas[0]!, montoSinIva: null, montoConIva: null }, ...base.tarifas.slice(1)] };
    const html = await render(TarifaDestacada, { tarifario: sinPrecio, tramo: await fuenteLocalJson.tramo() });
    expect(html).not.toContain('id="tarifa"');
    expect(html).not.toContain('Cuadro vigente');
    expect(html).not.toContain('Tarifario completo por categoría');
  });

  // Bug #1: «Rige en …» sale de las cabinas del cuadro, y la segunda mitad, del pago en la vía de la destacada.
  describe('dónde rige y cómo se paga en la vía salen del dato', async () => {
    const [base, tramo] = await Promise.all([fuenteLocalJson.tarifario(), fuenteLocalJson.tramo()]);
    const detalle = async (tarifario: Tarifario) => sinEspaciosDuros(await render(TarifaDestacada, { tarifario, tramo }));
    const conDestacada = (cambios: Partial<Tarifario['tarifas'][number]>): Tarifario => ({ ...base, tarifas: [{ ...base.tarifas[0]!, ...cambios }, ...base.tarifas.slice(1)] });

    it('con los datos de hoy, el texto de hoy', async () => {
      expect(await detalle(base)).toContain('>Rige en Carcarañá, James Craik y Franck; igual con TelePASE que con pago en la vía.<');
    });
    it('un cuadro que rige solo en Leones', async () => {
      expect(await detalle({ ...base, cabinas: ['leones'] })).toContain('>Rige en Leones; igual con TelePASE que con pago en la vía.<');
    });
    it('la destacada con monto propio en la vía: la frase dice el monto, con el precio con IVA del sistema', async () => {
      const html = await detalle(conDestacada({ montoManualSinIva: 1600.01, montoManualConIva: 1936.01 }));
      expect(html).toContain('>Rige en Carcarañá, James Craik y Franck; con pago en la vía, $ 1.936,01.<');
    });
    it('la destacada sin valor en la vía: solo con TelePASE', async () => {
      expect(await detalle(conDestacada({ montoManualSinIva: null }))).toContain('>Rige en Carcarañá, James Craik y Franck; solo con TelePASE.<');
    });
    it('el pago que se describe es el de la destacada, no el de la primera tarifa', async () => {
      const segunda = { ...base.tarifas[1]!, montoManualSinIva: null };
      const html = await detalle({ ...base, categoriaDestacada: segunda.categoria, tarifas: [base.tarifas[0]!, segunda, ...base.tarifas.slice(2)] });
      expect(html).toContain('; solo con TelePASE.<');
    });
  });
});

describe('Faq', () => {
  it('usa details/summary nativos', async () => {
    const html = await render(Faq, { preguntas: (await fuenteLocalJson.faq()).slice(0, 2) });
    expect(html.match(/<details/g)?.length).toBe(2);
    expect(html).toContain('<summary');
  });
});
