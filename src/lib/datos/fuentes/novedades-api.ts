// La colección `novedades` en modo API (spec del gestor de contenidos, §8.7 y §7.3). Con FUENTE_DATOS=api,
// content.config.ts usa este loader en lugar del `glob` de los .md: trae todas las páginas de /api/v1/novedades/, las
// valida con el contrato y guarda cada novedad con su cuerpo ya renderizado. Las páginas siguen usando `getCollection`
// y `render` sin enterarse de dónde salió el texto.
//
// Tres cosas que hace al renderizar, porque el procesador de Markdown de Astro deja pasar HTML crudo y no sabe de `base`:
// - neutraliza el HTML (`<` pasa a `&lt;`): el sistema ya rechaza HTML al guardar; esta es la segunda defensa, como la
//   de los textos de la cinta. Lo que llegue sale como texto, nunca como elemento.
// - acomoda los enlaces a la propia web (`/tarifas/` o `https://www.covicen.com.ar/tarifas/`) para que anden con y sin
//   `base` (Pages vive bajo /Covicen/).
// - deja sin cortes el texto de los enlaces `tel:` (el validador de HTML de `pnpm verificar` no acepta un teléfono que
//   se pueda partir en dos renglones, y el sistema deja escribir `[0800 444-7777](tel:08004447777)`).
import type { Loader } from 'astro/loaders';
import { config } from '@/lib/config';
import { esquemaPaginaNovedades, type NovedadApi } from '../esquemas';
import { leerApi } from './api';

const RUTA = '/api/v1/novedades/';
/** El máximo que acepta la paginación pública del sistema (`PaginacionPublica`). */
const POR_PAGINA = 100;

/** Una página de novedades, validada, con el mismo lector que el tramo y el tarifario (fuentes/api.ts). */
const leerPagina = (apiUrl: string, offset: number) => leerApi(apiUrl, `${RUTA}?limit=${POR_PAGINA}&offset=${offset}`, esquemaPaginaNovedades);

/** Una pasada entera, de offset 0 hasta juntar `count`. Devuelve null si `count` cambió en el medio: se publicó o se
 *  despublicó algo mientras se pedía, y las páginas ya no encajan (una se repite o una se pierde). */
async function unaPasada(apiUrl: string): Promise<NovedadApi[] | null> {
  const todas: NovedadApi[] = [];
  let total: number | undefined;
  do {
    const pagina = await leerPagina(apiUrl, todas.length);
    if (total !== undefined && pagina.count !== total) return null;
    total = pagina.count;
    if (pagina.results.length === 0) {
      if (todas.length < total) {
        // Publicar las que llegaron sería publicar de menos sin que nadie se entere: mejor que el armado lo diga.
        throw new Error(`FuenteApi: ${RUTA} dijo que hay ${total} novedades y mandó ${todas.length}. No se publica la web con datos a medias.`);
      }
      break;
    }
    todas.push(...pagina.results);
  } while (todas.length < total);
  return todas;
}

/** Todas las novedades publicadas: pide de a 100 por `offset` hasta juntar `count`. No sigue `next`, porque el sistema
 *  lo arma con su propio host, que puede no ser el de API_URL (detrás de un proxy, o una dirección interna).
 *  Si `count` cambia entre páginas, vuelve a pedir todo desde el principio una vez; si cambia otra vez, frena. Y cada
 *  dirección tiene que venir una sola vez: una repetida frena el armado. */
export async function traerTodas(apiUrl: string): Promise<NovedadApi[]> {
  const todas = (await unaPasada(apiUrl)) ?? (await unaPasada(apiUrl));
  if (todas === null) {
    throw new Error(
      `FuenteApi: la cantidad de novedades de ${RUTA} cambió mientras se traían, dos veces seguidas (alguien está publicando o despublicando en este momento). No se publica la web con datos a medias: el próximo armado las trae.`,
    );
  }
  const vistas = new Set<string>();
  for (const { slug } of todas) {
    if (vistas.has(slug)) {
      throw new Error(`FuenteApi: la novedad «${slug}» vino dos veces en ${RUTA}, y cada dirección es única. No se publica la web con datos repetidos.`);
    }
    vistas.add(slug);
  }
  return todas;
}

/** `<` → `&lt;`: el HTML que traiga el cuerpo sale como texto. El repertorio del editor (subtítulos, párrafos, negrita,
 *  cursiva, listas y enlaces) no usa `<`, así que lo que el sistema deja guardar queda igual. */
export const neutralizarHtml = (markdown: string): string => markdown.replaceAll('<', '&lt;');

/** Los enlaces del HTML renderizado que van a la propia web, con la `base` del armado: `href="/x/"` → `${base}x/`, y
 *  los que empiezan con un sitio de `sitiosPropios` → la misma ruta con `base`. Un sitio propio puede traer camino
 *  (`https://juliv08.github.io/Covicen/`): solo cuenta lo que está debajo de ese camino, y lo que sigue se toma como
 *  ruta del sitio (así el enlace que ya trae la base no la suma otra vez, y otro proyecto del mismo dominio no pasa por
 *  propio). Los externos, `mailto:`, `tel:`, las anclas, los relativos (`../../tarifas/`, como los escriben los .md) y
 *  los `//otro.sitio` quedan igual. */
export function acomodarEnlaces(html: string, base: string, sitiosPropios: string[]): string {
  const prefijos = sitiosPropios.map((s) => s.replace(/\/+$/, '').toLowerCase()).filter((s) => s !== '');
  const conBase = (ruta: string) => `${base}${ruta.replace(/^\//, '')}`;
  return html.replace(/(\shref=")([^"]*)"/g, (entero, antes: string, href: string) => {
    const enMinusculas = href.toLowerCase();
    const prefijo = prefijos.find((o) => enMinusculas.startsWith(o) && (href.length === o.length || /^[/?#]/.test(href.slice(o.length))));
    if (prefijo !== undefined) {
      const resto = href.slice(prefijo.length);
      return `${antes}${conBase(resto.startsWith('/') ? resto : `/${resto}`)}"`;
    }
    if (/^\/(?!\/)/.test(href)) return `${antes}${conBase(href)}"`;
    return entero;
  });
}

/** El texto visible de los enlaces `tel:`, sin puntos de corte: los espacios (y los saltos de línea) pasan a espacio
 *  duro (U+00A0) y los guiones a guion que no corta (U+2011). Es lo que pide la regla `tel-non-breaking` del validador
 *  de HTML de `pnpm verificar`: un teléfono partido en dos renglones se lee mal. El href y las etiquetas de adentro (una
 *  negrita) quedan igual; los demás enlaces, también. */
export const telefonosSinCortes = (html: string): string =>
  html.replace(/(<a\b[^>]*\shref="tel:[^"]*"[^>]*>)([\s\S]*?)(<\/a>)/g, (_, apertura: string, adentro: string, cierre: string) => {
    const sinCortes = adentro.replace(/(<[^>]*>)|([^<]+)/g, (__, etiqueta: string | undefined, texto: string | undefined) =>
      etiqueta ?? texto!.replace(/[ \t\r\n]+/g, '\u00a0').replaceAll('-', '\u2011'),
    );
    return `${apertura}${sinCortes}${cierre}`;
  });

/** Los sitios que cuentan como la propia web: el dominio oficial, con y sin www, y el sitio de este armado CON su base
 *  (en Pages, `https://juliv08.github.io/Covicen/`: el resto de juliv08.github.io son otros proyectos). */
const sitiosPropios = () => ['https://www.covicen.com.ar', 'https://covicen.com.ar', `${config.sitio}${config.base}`];

export const cargadorNovedadesApi = (): Loader => ({
  name: 'novedades-api',
  load: async ({ store, parseData, renderMarkdown, logger }) => {
    // Primero se trae y después se vacía: si la API falla, el armado se cae sin haber borrado nada.
    const novedades = await traerTodas(config.apiUrl);
    store.clear();
    for (const { slug, cuerpo, titulo, fecha, resumen, etiquetas, destacada, portada, version } of novedades) {
      const data = await parseData({ id: slug, data: { titulo, fecha, resumen, etiquetas, destacada, portada, version } });
      const rendered = await renderMarkdown(neutralizarHtml(cuerpo));
      store.set({
        id: slug,
        data,
        body: cuerpo,
        rendered: { ...rendered, html: telefonosSinCortes(acomodarEnlaces(rendered.html, config.base, sitiosPropios())) },
        digest: version,
      });
    }
    logger.info(`${novedades.length} novedades de la API del sistema`);
  },
});
