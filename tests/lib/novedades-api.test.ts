import { readFileSync } from 'node:fs';
import type { LoaderContext } from 'astro/loaders';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NovedadApi } from '@/lib/datos/esquemas';
import { acomodarEnlaces, cargadorNovedadesApi, neutralizarHtml, telefonosSinCortes, traerTodas } from '@/lib/datos/fuentes/novedades-api';

// La colección `novedades` en modo API (spec del gestor de contenidos, §8.7 y §7.3): trae todas las páginas de
// /api/v1/novedades/, las valida, renderiza el cuerpo sin HTML crudo y acomoda los enlaces propios a la `base`.
// El loader lee la config: acá, una API y una base de prueba (vi.mock se eleva por encima de los imports).
vi.mock('@/lib/config', async (original) => {
  const real = await original<typeof import('@/lib/config')>();
  return { config: { ...real.config, apiUrl: 'https://api.covicen.test', base: '/Covicen/', sitio: 'https://juliv08.github.io' } };
});

const API = 'https://api.covicen.test';
const fixture = JSON.parse(readFileSync('tests/fixtures/api/novedades.json', 'utf8')) as { results: NovedadApi[] };
// Por lo que traen y no por su lugar: desde C1 el fixture es la salida real del sistema y su orden es el de la API.
const conFoto = fixture.results.find((n) => n.portada)!;
const sinFoto = fixture.results.find((n) => !n.portada)!;
const pagina = (results: unknown[], count = results.length, next: string | null = null) => ({ count, next, previous: null, results });
const comoRespuesta = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
/** Cada llamada a fetch recibe la respuesta siguiente (una Response no se puede leer dos veces). */
const responder = (...cuerpos: unknown[]) => {
  const espia = vi.spyOn(globalThis, 'fetch');
  for (const c of cuerpos) espia.mockResolvedValueOnce(comoRespuesta(c));
  return espia;
};
const fallaCon = (promesa: Promise<unknown>) => promesa.then(() => new Error('no falló'), (e: unknown) => e as Error);

afterEach(() => vi.restoreAllMocks());

describe('traerTodas', () => {
  it('trae todas las páginas', async () => {
    const todas = Array.from({ length: 150 }, (_, i) => ({ ...sinFoto, slug: `2026-11-24-novedad-${i}` }));
    // El `next` apunta a otro host a propósito: no se sigue (puede no ser el de API_URL); se pide por offset.
    const espia = responder(pagina(todas.slice(0, 100), 150, 'http://interno:8000/api/v1/novedades/?limit=100&offset=100'), pagina(todas.slice(100), 150));
    const novedades = await traerTodas(API);
    expect(novedades).toHaveLength(150);
    expect(novedades.map((n) => n.slug)).toEqual(todas.map((n) => n.slug));
    expect(espia).toHaveBeenCalledTimes(2);
    const urls = espia.mock.calls.map(([u]) => new URL(String(u)));
    expect(urls.map((u) => u.searchParams.get('offset'))).toEqual(['0', '100']);
    for (const u of urls) {
      expect(`${u.origin}${u.pathname}`).toBe(`${API}/api/v1/novedades/`);
      expect(u.searchParams.get('limit')).toBe('100');
    }
  });

  it('sin novedades hace un solo pedido', async () => {
    const espia = responder(pagina([], 0));
    expect(await traerTodas(API)).toEqual([]);
    expect(espia).toHaveBeenCalledTimes(1);
  });

  it('una respuesta fuera de contrato rompe el armado y dice qué campo', async () => {
    const { version: _, ...sinVersion } = sinFoto;
    responder(pagina([sinVersion]));
    const error = await fallaCon(traerTodas(API));
    expect(error.message).toMatch(/no cumple el contrato/);
    expect(error.message).toMatch(/results\.0\.version/);
  });

  it('una respuesta que no es JSON también dice que no cumple el contrato', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('<html>mantenimiento</html>', { status: 200 }));
    expect((await fallaCon(traerTodas(API))).message).toMatch(/no cumple el contrato/);
  });

  it('API caída rompe el armado', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    expect((await fallaCon(traerTodas(API))).message).toMatch(/no se pudo conectar/);
  });

  it('un error del servidor rompe el armado', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(comoRespuesta({ detail: 'error' }, 500));
    expect((await fallaCon(traerTodas(API))).message).toMatch(/respondió 500/);
  });

  // Si la API dice que hay más y manda una página vacía, publicar las que llegaron sería publicar de menos sin avisar.
  it('una página vacía antes de juntar el total rompe el armado', async () => {
    responder(pagina([sinFoto], 3), pagina([], 3));
    expect((await fallaCon(traerTodas(API))).message).toMatch(/dijo que hay 3 novedades y mandó 1/);
  });

  // Cada dirección es única: dos veces la misma quiere decir que la lista se movió mientras se pedía (o que el sistema
  // se equivocó). Publicar con una repetida sería publicar una de más y, quizás, una de menos.
  it('una novedad repetida frena el armado y dice cuál', async () => {
    responder(pagina([sinFoto, conFoto, sinFoto]));
    const error = await fallaCon(traerTodas(API));
    expect(error.message).toMatch(/vino dos veces/);
    expect(error.message).toContain(sinFoto.slug);
  });

  // Se publicó una novedad entre la página 1 y la 2: todo corre un lugar y la última de la página 1 vuelve a venir en
  // la 2. Si `count` cambió en el medio, se vuelve a pedir todo desde el principio, una vez.
  const conSlugs = (cantidad: number, desde = 0) => Array.from({ length: cantidad }, (_, i) => ({ ...sinFoto, slug: `2026-11-24-novedad-${desde + i}` }));
  it('si la cantidad cambia entre páginas, vuelve a traer todo desde el principio una vez', async () => {
    const antes = conSlugs(150);
    const despues = [...conSlugs(1, 999), ...antes];
    const espia = responder(pagina(antes.slice(0, 100), 150), pagina(despues.slice(100), 151), pagina(despues.slice(0, 100), 151), pagina(despues.slice(100), 151));
    const novedades = await traerTodas(API);
    expect(novedades.map((n) => n.slug)).toEqual(despues.map((n) => n.slug));
    expect(espia.mock.calls.map(([u]) => new URL(String(u)).searchParams.get('offset'))).toEqual(['0', '100', '0', '100']);
  });

  it('si cambia otra vez en el segundo intento, frena y lo dice en criollo', async () => {
    const antes = conSlugs(150);
    responder(pagina(antes.slice(0, 100), 150), pagina(antes.slice(100), 151), pagina(antes.slice(0, 100), 151), pagina(antes.slice(100), 152));
    const error = await fallaCon(traerTodas(API));
    expect(error.message).toMatch(/cambió mientras se traían/);
    expect(error.message).toMatch(/No se publica la web con datos a medias/);
  });
});

describe('neutralizarHtml', () => {
  it('neutralizarHtml no deja etiquetas', () => {
    const resultado = neutralizarHtml('<script>alert(1)</script>\n\n<img src=x onerror=y>');
    expect(resultado).not.toContain('<');
    expect(resultado).toContain('&lt;script>');
  });

  it('el Markdown del repertorio queda igual', () => {
    const cuerpo = '## Subtítulo\n\nTexto con **negrita**, *cursiva* y [un enlace](/tarifas/).\n\n- uno\n- dos\n\n1. tres';
    expect(neutralizarHtml(cuerpo)).toBe(cuerpo);
  });
});

describe('acomodarEnlaces', () => {
  // Como los arma el loader: el dominio oficial (sin base) y el sitio de este armado CON su base (Pages vive bajo /Covicen/).
  const propios = ['https://www.covicen.com.ar', 'https://covicen.com.ar', 'https://juliv08.github.io/Covicen/'];
  const enlace = (href: string) => `<p><a href="${href}">t</a></p>`;
  const acomodado = (href: string, base = '/Covicen/') => acomodarEnlaces(enlace(href), base, propios);

  it('acomodarEnlaces', () => {
    expect(acomodado('/tarifas/')).toBe(enlace('/Covicen/tarifas/'));
    expect(acomodado('https://www.covicen.com.ar/tarifas/')).toBe(enlace('/Covicen/tarifas/'));
    expect(acomodado('https://www.argentina.gob.ar/x')).toBe(enlace('https://www.argentina.gob.ar/x'));
    expect(acomodado('mailto:a@b.c')).toBe(enlace('mailto:a@b.c'));
    expect(acomodado('/tarifas/', '/')).toBe(enlace('/tarifas/'));
  });

  it('cualquier origen propio, con o sin ruta, consulta o ancla', () => {
    expect(acomodado('https://covicen.com.ar/tarifas/')).toBe(enlace('/Covicen/tarifas/'));
    expect(acomodado('https://juliv08.github.io/Covicen/contacto/')).toBe(enlace('/Covicen/contacto/'));
    expect(acomodado('https://www.covicen.com.ar')).toBe(enlace('/Covicen/'));
    expect(acomodado('https://www.covicen.com.ar/')).toBe(enlace('/Covicen/'));
    expect(acomodado('https://www.covicen.com.ar/tarifas/?x=1#peajes')).toBe(enlace('/Covicen/tarifas/?x=1#peajes'));
    expect(acomodado('https://WWW.Covicen.com.ar/tarifas/')).toBe(enlace('/Covicen/tarifas/'));
    expect(acomodado('https://www.covicen.com.ar/tarifas/', '/')).toBe(enlace('/tarifas/'));
  });

  it('lo que no es propio queda igual', () => {
    for (const href of ['tel:140', '#arriba', '../../tarifas/', '//otro.sitio/x', 'https://www.covicen.com.ar.otro.sitio/x', 'http://otro.sitio/tarifas/']) {
      expect(acomodado(href), href).toBe(enlace(href));
    }
  });

  // Revisión de W3: con el sitio bajo una base, el enlace absoluto a Pages ya trae /Covicen/ y se le sumaba otra vez
  // (/Covicen/Covicen/tarifas/), y cualquier otro proyecto del mismo dominio pasaba por página propia.
  it('bajo una base: el enlace absoluto que ya la trae no la vuelve a sumar', () => {
    expect(acomodado('https://juliv08.github.io/Covicen/tarifas/')).toBe(enlace('/Covicen/tarifas/'));
    expect(acomodado('https://juliv08.github.io/Covicen/')).toBe(enlace('/Covicen/'));
    expect(acomodado('https://juliv08.github.io/Covicen')).toBe(enlace('/Covicen/'));
    expect(acomodado('https://juliv08.github.io/Covicen/tarifas/?x=1#peajes')).toBe(enlace('/Covicen/tarifas/?x=1#peajes'));
    expect(acomodado('https://Juliv08.GitHub.io/Covicen/tarifas/')).toBe(enlace('/Covicen/tarifas/'));
  });

  it('bajo una base: otro proyecto del mismo dominio no es página propia', () => {
    for (const href of ['https://juliv08.github.io/otro/x/', 'https://juliv08.github.io/', 'https://juliv08.github.io', 'https://juliv08.github.io/CovicenViejo/x/']) {
      expect(acomodado(href), href).toBe(enlace(href));
    }
  });

  it('acomoda todos los enlaces del cuerpo, no solo el primero', () => {
    const html = '<p><a href="/a/">a</a> y <a href="https://www.covicen.com.ar/b/">b</a></p>';
    expect(acomodarEnlaces(html, '/Covicen/', propios)).toBe('<p><a href="/Covicen/a/">a</a> y <a href="/Covicen/b/">b</a></p>');
  });
});

// El sistema deja escribir `[0800 444-7777](tel:08004447777)`, y el validador de HTML de `pnpm verificar` (regla
// tel-non-breaking) no acepta espacios ni guiones comunes en el texto de un enlace tel:, porque el número se puede
// partir en dos renglones: el armado se caía. En el texto visible van el espacio duro (U+00A0) y el guion que no corta
// (U+2011); el href no se toca.
describe('telefonosSinCortes', () => {
  const [duro, guion] = ['\u00a0', '\u2011'];
  it('en el texto de los enlaces tel:, espacios duros y guiones que no cortan', () => {
    expect(telefonosSinCortes('<p>Llamá al <a href="tel:08004447777">0800 444-7777</a> hoy.</p>')).toBe(`<p>Llamá al <a href="tel:08004447777">0800${duro}444${guion}7777</a> hoy.</p>`);
  });

  it('también adentro de una negrita, y con varios espacios o un salto de línea seguidos', () => {
    expect(telefonosSinCortes('<a href="tel:140"><strong>Emergencias  140</strong>\n- las 24 h</a>')).toBe(`<a href="tel:140"><strong>Emergencias${duro}140</strong>${duro}${guion}${duro}las${duro}24${duro}h</a>`);
  });

  it('los demás enlaces, el href y el texto de afuera quedan igual', () => {
    const html = '<p>Una línea - <a href="https://x.com/a-b">a b-c</a> y <a href="mailto:a@b.c">a b</a> - <a href="tel:0800-444-7777">0800</a></p>';
    expect(telefonosSinCortes(html)).toBe(html);
  });
});

describe('cargadorNovedadesApi', () => {
  const contextoFalso = (html = '<p><a href="/tarifas/">t</a></p>') => {
    const store = { set: vi.fn((_: unknown) => true), clear: vi.fn() };
    const renderMarkdown = vi.fn(async (_: string) => ({ html }));
    const parseData = vi.fn(async ({ data }: { id: string; data: Record<string, unknown> }) => data);
    const contexto = { store, renderMarkdown, parseData, logger: { info: vi.fn() } } as unknown as LoaderContext;
    return { contexto, store, renderMarkdown, parseData };
  };

  it('el loader guarda los datos, el cuerpo y lo renderizado', async () => {
    const conHtml = { ...conFoto, cuerpo: `${conFoto.cuerpo}\n\n<script>alert(1)</script>` };
    const espia = responder(pagina([sinFoto, conHtml]));
    const { contexto, store, renderMarkdown, parseData } = contextoFalso();
    const cargador = cargadorNovedadesApi();
    expect(cargador.name).toBe('novedades-api');
    await cargador.load(contexto);

    expect(String(espia.mock.calls[0]![0])).toBe(`${API}/api/v1/novedades/?limit=100&offset=0`);
    expect(store.clear).toHaveBeenCalledOnce();
    expect(store.clear.mock.invocationCallOrder[0]!).toBeLessThan(store.set.mock.invocationCallOrder[0]!);
    expect(store.set).toHaveBeenCalledTimes(2);
    const { slug, cuerpo, ...resto } = conHtml;
    expect(parseData).toHaveBeenCalledWith({ id: slug, data: resto });
    expect(store.set).toHaveBeenCalledWith({
      id: slug,
      data: resto,
      body: cuerpo,
      rendered: { html: '<p><a href="/Covicen/tarifas/">t</a></p>' },
      digest: conHtml.version,
    });
    // Lo que va al procesador de Markdown ya no trae etiquetas: el HTML crudo sale como texto.
    expect(renderMarkdown).toHaveBeenCalledWith(neutralizarHtml(cuerpo));
    expect(renderMarkdown.mock.calls.every(([md]) => !md.includes('<'))).toBe(true);
  });

  // La config de este archivo es la de Pages: sitio https://juliv08.github.io y base /Covicen/.
  it('el loader toma como propio el sitio con su base, no el dominio entero', async () => {
    responder(pagina([sinFoto]));
    const { contexto, store } = contextoFalso('<p><a href="https://juliv08.github.io/Covicen/tarifas/">t</a> <a href="https://juliv08.github.io/otro/">o</a></p>');
    await cargadorNovedadesApi().load(contexto);
    expect(store.set).toHaveBeenCalledWith(
      expect.objectContaining({ rendered: { html: '<p><a href="/Covicen/tarifas/">t</a> <a href="https://juliv08.github.io/otro/">o</a></p>' } }),
    );
  });

  it('los enlaces tel: del cuerpo salen sin cortes', async () => {
    responder(pagina([sinFoto]));
    const { contexto, store } = contextoFalso('<p><a href="tel:08004447777">0800 444-7777</a></p>');
    await cargadorNovedadesApi().load(contexto);
    expect(store.set).toHaveBeenCalledWith(expect.objectContaining({ rendered: { html: '<p><a href="tel:08004447777">0800\u00a0444\u20117777</a></p>' } }));
  });

  it('la novedad sin foto va con portada null', async () => {
    responder(pagina([sinFoto]));
    const { contexto, store } = contextoFalso();
    await cargadorNovedadesApi().load(contexto);
    expect(store.set).toHaveBeenCalledWith(expect.objectContaining({ id: sinFoto.slug, data: expect.objectContaining({ portada: null }) }));
  });

  // Primero se trae y después se vacía: si la API falla, el armado se cae sin haber borrado nada.
  it('si la API falla, rompe sin vaciar la colección', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const { contexto, store } = contextoFalso();
    await expect(cargadorNovedadesApi().load(contexto)).rejects.toThrow(/no se pudo conectar/);
    expect(store.clear).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
  });
});
