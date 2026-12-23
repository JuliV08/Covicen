import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NovedadesRecientes from '@/components/home/NovedadesRecientes.astro';
import PortadaNovedad from '@/components/novedades/PortadaNovedad.astro';
import type { Novedad, Portada } from '@/lib/datos/esquemas';
import PaginaNovedad from '@/pages/novedades/[slug].astro';
import ListadoNovedades from '@/pages/novedades/index.astro';

// La foto de portada en la web (spec del gestor de contenidos, §7.4 y §8.7): en la tarjeta del inicio y del listado, y
// en la nota, entre el encabezado y el cuerpo. Nunca texto sobre la foto (§4). Y sin foto, la tarjeta y la nota quedan
// como hoy: las seis novedades que existen no tienen.
//
// Las páginas leen la colección (astro:content), que fuera de un armado está vacía: acá se reemplaza por las novedades
// de `estado` y un cuerpo de prueba. vitest.config.ts suma 127.0.0.1 (la API de prueba) a los dominios de imágenes: fuera
// de un armado, Astro sirve la foto optimizada desde /_image; que en el armado de verdad salga de /_astro/ lo mira
// `pnpm verificar:api` (scripts/verificar-api.ts). Una foto de otro dominio frena el armado (último describe).
const estado = vi.hoisted(() => ({ novedades: [] as { slug: string; [k: string]: unknown }[] }));
vi.mock('astro:content', async () => {
  const { createComponent, render } = await import('astro/runtime/server/index.js');
  const Cuerpo = createComponent(() => render`<p>Texto del cuerpo de la novedad.</p>`);
  const entrada = ({ slug, ...data }: { slug: string }) => ({ id: slug, data });
  return {
    getCollection: async () => estado.novedades.map(entrada),
    getEntry: async (_: string, id: string) => estado.novedades.filter((n) => n.slug === id).map(entrada)[0],
    render: async () => ({ Content: Cuerpo }),
  };
});

const foto: Portada = { url: 'http://127.0.0.1:4329/media/portada-de-prueba.jpg', alt: 'Ruta nacional 9 en el Tramo Centro', ancho: 1600, alto: 900 };
const novedad = (n: number, portada: Portada | null = null): Novedad => ({
  slug: `2026-11-2${n}-novedad-${n}`,
  titulo: `Novedad número ${n}`,
  fecha: `2026-11-2${n}`,
  resumen: `Resumen de la novedad número ${n}.`,
  etiquetas: ['Peajes'],
  destacada: false,
  portada,
});
// Lo que ocupa la foto en cada lugar (los pasa quien usa PortadaNovedad). El contenedor mide 100vw − 2,5rem, hasta 80rem.
const TAMANO_INICIO = '(min-width: 82.5rem) 26rem, (min-width: 48rem) calc(33.33vw - 1.5rem), calc(100vw - 2.5rem)';
// En el listado, desde el 22/12/2026, media página menos la ruta y su mojón (RutaNovedades.astro).
const TAMANO_LISTADO = '(min-width: 82.5rem) 31rem, (min-width: 64rem) calc(50vw - 10rem), calc(100vw - 5.5rem)';
const TAMANO_NOTA = '(min-width: 58.5rem) 56rem, calc(100vw - 2.5rem)';
const renderizar = async (C: unknown, opciones: Record<string, unknown>) => parseHTML(await (await AstroContainer.create()).renderToString(C as never, opciones)).document;
/** La tarjeta (el enlace) de una novedad, por su dirección. */
const tarjetaDe = (documento: Document, n: Novedad) => documento.querySelector(`a.tarjeta[href$="/novedades/${n.slug}/"]`)!;
/** Los anchos del srcset, en orden. */
const anchosDe = (img: Element) => (img.getAttribute('srcset') ?? '').split(',').map((v) => Number(/(\d+)w\s*$/.exec(v.trim())?.[1]));

beforeEach(() => {
  estado.novedades = [];
});

describe('la tarjeta de una novedad', () => {
  it('tarjeta sin portada queda como hoy', async () => {
    const n = novedad(1);
    const documento = await renderizar(NovedadesRecientes, { props: { novedades: [n] } });
    const tarjeta = tarjetaDe(documento, n);
    expect(tarjeta.querySelector('img')).toBeNull();
    expect(tarjeta.querySelector('figure')).toBeNull();
    expect(tarjeta.querySelector('.tarjeta-medio')).toBeNull();
    // Como hoy: lo primero de la tarjeta es la fecha, y después el título y el resumen.
    expect(tarjeta.firstElementChild!.getAttribute('class')).toBe('eyebrow mb-3');
    expect(tarjeta.querySelector('h3')!.textContent).toBe(n.titulo);
    expect(tarjeta.textContent).toContain(n.resumen);
  });

  it('tarjeta con portada lleva la foto antes del título, decorativa (alt vacío)', async () => {
    const [conFoto, sinFoto] = [novedad(1, foto), novedad(2)];
    const documento = await renderizar(NovedadesRecientes, { props: { novedades: [conFoto, sinFoto] } });
    const tarjeta = tarjetaDe(documento, conFoto);
    const img = tarjeta.querySelector('img')!;
    // Decisión del controlador (27/11/2026): en la tarjeta la foto no se describe. El enlace ya se nombra con el título,
    // y el lector de pantalla no tiene que oír la descripción antes; la foto se describe en la nota.
    expect(img.hasAttribute('alt')).toBe(true);
    expect(img.getAttribute('alt')).toBe('');
    const html = tarjeta.outerHTML;
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('<h3'));
    // De borde a borde, arriba de todo: lo primero de la tarjeta es la foto y después la fecha.
    expect(tarjeta.firstElementChild!.classList.contains('tarjeta-medio')).toBe(true);
    expect(tarjeta.firstElementChild!.nextElementSibling!.getAttribute('class')).toBe('eyebrow mb-3');
    // Adentro del enlace: el foco y el clic cubren la tarjeta entera, foto incluida.
    expect(img.closest('a')).toBe(tarjeta);
    // Diferida (las tarjetas están más abajo del primer vistazo), en 16:9 y con variantes para que el navegador elija.
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('fetchpriority')).toBeNull();
    expect(Number(img.getAttribute('width')) / Number(img.getAttribute('height'))).toBeCloseTo(16 / 9, 2);
    expect(anchosDe(img).length).toBeGreaterThanOrEqual(3);
    // La grilla del inicio es de tres columnas.
    expect(img.getAttribute('sizes')).toBe(TAMANO_INICIO);
    // Optimizada: una dirección del sitio, nunca la de la API.
    expect(img.getAttribute('src')!.startsWith('/_image/?href=')).toBe(true);
    // La otra tarjeta de la misma grilla sigue sin foto.
    expect(tarjetaDe(documento, sinFoto).querySelector('img')).toBeNull();
  });

  it('el listado de novedades también lleva la foto en la tarjeta que la tiene', async () => {
    const [conFoto, sinFoto] = [novedad(1, foto), novedad(2)];
    estado.novedades = [conFoto, sinFoto];
    const documento = await renderizar(ListadoNovedades, { request: new Request('https://covicen.test/novedades/') });
    expect(tarjetaDe(documento, conFoto).querySelector('img')!.getAttribute('alt')).toBe('');
    // El listado es de dos columnas.
    expect(tarjetaDe(documento, conFoto).querySelector('img')!.getAttribute('sizes')).toBe(TAMANO_LISTADO);
    expect(tarjetaDe(documento, conFoto).firstElementChild!.classList.contains('tarjeta-medio')).toBe(true);
    expect(tarjetaDe(documento, sinFoto).querySelector('img')).toBeNull();
    expect(tarjetaDe(documento, sinFoto).firstElementChild!.getAttribute('class')).toBe('eyebrow mb-3');
  });
});

describe('la nota de una novedad', () => {
  const nota = async (n: Novedad) => {
    estado.novedades = [n];
    return renderizar(PaginaNovedad, { params: { slug: n.slug }, request: new Request(`https://covicen.test/novedades/${n.slug}/`) });
  };

  it('nota: la foto va entre el encabezado y el cuerpo, sin texto encima', async () => {
    const documento = await nota(novedad(1, foto));
    const header = documento.querySelector('article > header')!;
    const figure = header.nextElementSibling!;
    expect(figure.tagName).toBe('FIGURE');
    expect(figure.nextElementSibling!.classList.contains('prose-covicen')).toBe(true);
    expect(figure.textContent!.trim()).toBe('');
    const img = figure.querySelector('img')!;
    expect(img.getAttribute('alt')).toBe(foto.alt);
    // Es lo primero grande que se ve: se pide ya y con prioridad, y sin el fundido de entrada, que la mostraría tarde
    // (decisión del controlador, 27/11/2026). El encabezado y el cuerpo siguen con el suyo.
    expect(figure.classList.contains('revelar')).toBe(false);
    expect(header.classList.contains('revelar')).toBe(true);
    expect(figure.nextElementSibling!.classList.contains('revelar')).toBe(true);
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(Number(img.getAttribute('width')) / Number(img.getAttribute('height'))).toBeCloseTo(16 / 9, 2);
    expect(img.getAttribute('sizes')).toBe(TAMANO_NOTA);
    expect(img.getAttribute('src')!.startsWith('/_image/?href=')).toBe(true);
    // Las esquinas, las del interior de la tarjeta, con una clase (sin <style> en la página: revisión de W4, vuelta 1).
    expect(img.classList.contains('rounded-[calc(var(--tarjeta-radio)-1.5px)]')).toBe(true);
    // Se comparte la foto optimizada, desde el sitio.
    expect(documento.querySelector('meta[property="og:image"]')!.getAttribute('content')!.startsWith('https://covicen.test/_image/?href=')).toBe(true);
    // El encabezado no se movió: fecha, título y bajada, en ese orden.
    expect([...header.children].map((e) => e.tagName)).toEqual(['P', 'H1', 'P']);
  });

  it('nota sin foto: ni figure ni img, el cuerpo sigue al encabezado y se comparte con la imagen de siempre', async () => {
    const documento = await nota(novedad(1));
    const articulo = documento.querySelector('article')!;
    expect(articulo.querySelector('figure')).toBeNull();
    expect(articulo.querySelector('img')).toBeNull();
    expect(documento.querySelector('article > header')!.nextElementSibling!.classList.contains('prose-covicen')).toBe(true);
    expect(documento.querySelector('meta[property="og:image"]')!.getAttribute('content')).toBe('https://covicen.test/og.png');
    // El HTML de la nota sin foto, como antes de W4: sin los atributos de estilo con alcance (data-astro-cid-*).
    for (const e of [articulo, documento.querySelector('article > header')!, documento.querySelector('.prose-covicen')!]) {
      expect([...e.attributes].map((a) => a.name).filter((n) => n.startsWith('data-astro-cid'))).toEqual([]);
    }
  });
});

describe('PortadaNovedad', () => {
  // sharp no agranda: una variante más ancha que la foto saldría del tamaño de la foto y el srcset mentiría. El tope es
  // el ancho que da la foto recortada a 16:9 (una panorámica de 2400×900 da 1600 de ancho, no 2400).
  it('no pide variantes más anchas que lo que da la foto recortada a 16:9', async () => {
    const chica: Portada = { ...foto, ancho: 1200, alto: 900 };
    const img = (await renderizar(PortadaNovedad, { props: { portada: chica, variante: 'nota', sizes: TAMANO_NOTA } })).querySelector('img')!;
    expect(Math.max(...anchosDe(img))).toBe(1200);
    expect(Number(img.getAttribute('width'))).toBe(1200);
    expect(Number(img.getAttribute('height'))).toBe(675);
    const panoramica: Portada = { ...foto, ancho: 2400, alto: 900 };
    const img2 = (await renderizar(PortadaNovedad, { props: { portada: panoramica, variante: 'nota', sizes: TAMANO_NOTA } })).querySelector('img')!;
    expect(Math.max(...anchosDe(img2))).toBe(1600);
  });
});

// Revisión de W4, vuelta 1: Astro solo optimiza las fotos de los dominios permitidos (el de API_URL). Una foto de otro
// dominio quedaba con su dirección original: la página publicada la pedía al sistema y el og:image salía
// «https://covicen.testhttp://…». Ahora el armado se frena y el mensaje nombra los dos dominios.
describe('una foto que no se puede optimizar frena el armado', () => {
  const ajena: Portada = { ...foto, url: 'https://otro.test/media/foto.jpg' };

  it('en la tarjeta y en la nota', async () => {
    await expect(renderizar(PortadaNovedad, { props: { portada: ajena, variante: 'tarjeta', sizes: TAMANO_LISTADO } })).rejects.toThrow(/otro\.test.*dominio de la API/s);
    estado.novedades = [novedad(1, ajena)];
    await expect(
      renderizar(PaginaNovedad, { params: { slug: novedad(1).slug }, request: new Request(`https://covicen.test/novedades/${novedad(1).slug}/`) }),
    ).rejects.toThrow(/otro\.test/);
  });
});
