// La colección `novedades` en modo API (spec del gestor de contenidos, §8.7 y §7.3). Con FUENTE_DATOS=api,
// content.config.ts usa este loader en lugar del `glob` de los .md: trae todas las páginas de /api/v1/novedades/, las
// valida con el contrato y guarda cada novedad con su cuerpo ya renderizado. Las páginas siguen usando `getCollection`
// y `render` sin enterarse de dónde salió el texto.
//
// Dos cosas que hace al renderizar, porque el procesador de Markdown de Astro deja pasar HTML crudo y no sabe de `base`:
// - neutraliza el HTML (`<` pasa a `&lt;`): el sistema ya rechaza HTML al guardar; esta es la segunda defensa, como la
//   de los textos de la cinta. Lo que llegue sale como texto, nunca como elemento.
// - acomoda los enlaces a la propia web (`/tarifas/` o `https://www.covicen.com.ar/tarifas/`) para que anden con y sin
//   `base` (Pages vive bajo /Covicen/).
import type { Loader } from 'astro/loaders';
import { config } from '@/lib/config';
import { esquemaPaginaNovedades, type NovedadApi } from '../esquemas';

const RUTA = '/api/v1/novedades/';
/** El máximo que acepta la paginación pública del sistema (`PaginacionPublica`). */
const POR_PAGINA = 100;

/** Una página de novedades, validada. Los errores dicen lo mismo que `leer` de fuentes/api.ts: rompen el armado. */
async function leerPagina(apiUrl: string, offset: number) {
  const ruta = `${RUTA}?limit=${POR_PAGINA}&offset=${offset}`;
  const url = `${apiUrl}${ruta}`;
  let respuesta: Response;
  try {
    respuesta = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (e) {
    throw new Error(`FuenteApi: no se pudo conectar a ${url} (${(e as Error).message}). No se publica la web sin datos.`);
  }
  if (!respuesta.ok) {
    throw new Error(`FuenteApi: ${ruta} respondió ${respuesta.status}. No se publica la web sin datos válidos.`);
  }
  let cuerpo: unknown;
  try {
    cuerpo = await respuesta.json();
  } catch {
    throw new Error(`FuenteApi: la respuesta de ${ruta} no cumple el contrato: no es JSON.`);
  }
  const resultado = esquemaPaginaNovedades.safeParse(cuerpo);
  if (!resultado.success) {
    const detalle = resultado.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`FuenteApi: la respuesta de ${ruta} no cumple el contrato:\n${detalle}`);
  }
  return resultado.data;
}

/** Todas las novedades publicadas: pide de a 100 por `offset` hasta juntar `count`. No sigue `next`, porque el sistema
 *  lo arma con su propio host, que puede no ser el de API_URL (detrás de un proxy, o una dirección interna). */
export async function traerTodas(apiUrl: string): Promise<NovedadApi[]> {
  const todas: NovedadApi[] = [];
  let total = 0;
  do {
    const pagina = await leerPagina(apiUrl, todas.length);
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

/** `<` → `&lt;`: el HTML que traiga el cuerpo sale como texto. El repertorio del editor (subtítulos, párrafos, negrita,
 *  cursiva, listas y enlaces) no usa `<`, así que lo que el sistema deja guardar queda igual. */
export const neutralizarHtml = (markdown: string): string => markdown.replaceAll('<', '&lt;');

/** Los enlaces del HTML renderizado que van a la propia web, con la `base` del armado: `href="/x/"` → `${base}x/`, y
 *  `https://www.covicen.com.ar/x/` (o cualquier origen de `sitiosPropios`) → la misma ruta con `base`. Los externos,
 *  `mailto:`, `tel:`, las anclas, los relativos (`../../tarifas/`, como los escriben los .md) y los `//otro.sitio`
 *  quedan igual. */
export function acomodarEnlaces(html: string, base: string, sitiosPropios: string[]): string {
  const origenes = sitiosPropios.map((s) => s.replace(/\/+$/, '').toLowerCase()).filter((s) => s !== '');
  const conBase = (ruta: string) => `${base}${ruta.replace(/^\//, '')}`;
  return html.replace(/(\shref=")([^"]*)"/g, (entero, antes: string, href: string) => {
    const enMinusculas = href.toLowerCase();
    const origen = origenes.find((o) => enMinusculas.startsWith(o) && (href.length === o.length || /^[/?#]/.test(href.slice(o.length))));
    if (origen !== undefined) {
      const resto = href.slice(origen.length);
      return `${antes}${conBase(resto.startsWith('/') ? resto : `/${resto}`)}"`;
    }
    if (/^\/(?!\/)/.test(href)) return `${antes}${conBase(href)}"`;
    return entero;
  });
}

/** Los orígenes que cuentan como la propia web: el dominio oficial con y sin www, y el sitio de este armado. */
const sitiosPropios = () => ['https://www.covicen.com.ar', 'https://covicen.com.ar', config.sitio];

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
        rendered: { ...rendered, html: acomodarEnlaces(rendered.html, config.base, sitiosPropios()) },
        digest: version,
      });
    }
    logger.info(`${novedades.length} novedades de la API del sistema`);
  },
});
