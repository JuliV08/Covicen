import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseHTML } from 'linkedom';

/** Lista recursiva de TODOS los archivos bajo un directorio. */
export const archivosDe = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const r = join(dir, n);
    return statSync(r).isDirectory() ? archivosDe(r) : [r];
  });

/** Lista recursiva de archivos .html bajo un directorio. */
export const paginasDe = (dir: string): string[] => {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...paginasDe(ruta));
    else if (nombre.endsWith('.html')) salida.push(ruta);
  }
  return salida;
};

/** hrefs internos (empiezan con "/"), sin consulta ni ancla, sin duplicar el protocolo. La ruta termina en el primer `?`
 *  o `#`: `/tarifas/?x=1` y `/tarifas/#cuadro` son /tarifas/ (el sistema replica esta regla para revisar los enlaces de
 *  una novedad antes de publicarla). */
export const linksInternos = (html: string): string[] =>
  [...html.matchAll(/href="([^"]+)"/g)]
    .map((m) => m[1]!)
    .filter((h) => h.startsWith('/') && !h.startsWith('//'))
    .map((h) => h.split(/[?#]/)[0]!)
    .filter((h) => h !== '');

/** Los valores de `src`, `srcset`, `href` y `content` que nombran un host (sin distinguir mayúsculas): lo que una página
 *  le pediría a ese servidor (una foto, un enlace, la imagen al compartir). Con el dominio de la API, tiene que dar
 *  vacío: ninguna página publicada depende del sistema (spec del gestor de contenidos, §8.7). El texto que se lee no
 *  cuenta; `data-src` y parecidos tampoco (el navegador no los pide). */
export const referenciasAHost = (html: string, host: string): string[] => {
  const buscado = host.toLowerCase();
  return [...html.matchAll(/\s(?:src|srcset|href|content)\s*=\s*"([^"]*)"/gi)].map((m) => m[1]!).filter((v) => v.toLowerCase().includes(buscado));
};

/** Las etiquetas que puede tener el cuerpo de una novedad: las del repertorio del editor del sistema (spec del gestor de
 *  contenidos). Lo que la web le agrega sola a esas etiquetas son atributos (los `id` de los títulos), no etiquetas. */
export const REPERTORIO_DEL_EDITOR: ReadonlySet<string> = new Set(['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'br']);

/** Las etiquetas del cuerpo de una nota (`article .prose-covicen`: ni el encabezado ni la foto de portada) que no son
 *  del repertorio del editor, sin repetir y en el orden en que aparecen. `null` si la página no tiene ese cuerpo: así
 *  un cambio de clase no se lee como «está todo bien». Es la última barrera en modo API: el validador del sistema y el
 *  procesador de Markdown de la web no leen igual (markdown-it contra el de Astro), y algo que allá pasó como texto acá
 *  puede salir como una foto externa, código o una nota al pie. */
export const etiquetasFueraDelRepertorio = (html: string): string[] | null => {
  const cuerpo = parseHTML(html).document.querySelector('article .prose-covicen');
  if (!cuerpo) return null;
  const etiquetas = [...cuerpo.querySelectorAll('*')].map((e) => e.tagName.toLowerCase());
  return [...new Set(etiquetas.filter((t) => !REPERTORIO_DEL_EDITOR.has(t)))];
};

/** Los únicos esquemas de href que el sitio usa. Todo lo demás (javascript:, data:, vbscript:…) es un fallo. */
const ESQUEMAS_HREF = new Set(['http', 'https', 'tel', 'mailto']);

/** hrefs de dist/ cuyo esquema no está permitido. Las anclas (#x) y las rutas (/x) no tienen esquema: pasan.
 * El navegador descarta espacios y saltos de línea antes de leer el esquema, así que acá también. */
export const hrefsConEsquemaProhibido = (html: string): string[] =>
  [...html.matchAll(/href="([^"]*)"/g)]
    .map((m) => m[1]!.replace(/[\t\n\r]/g, '').trim())
    .filter((h) => {
      const esquema = /^([a-z][a-z0-9+.-]*):/i.exec(h)?.[1];
      return esquema !== undefined && !ESQUEMAS_HREF.has(esquema.toLowerCase());
    });

/** '/covicen/tarifas/' + base '/covicen/' → 'tarifas/index.html' */
export const normalizarHref = (href: string, base: string): string => {
  const sinBase = href.startsWith(base) ? href.slice(base.length) : href.replace(/^\//, '');
  if (sinBase === '' || sinBase.endsWith('/')) return `${sinBase}index.html`;
  return sinBase;
};

export const existeDestino = (dist: string, base: string, href: string): boolean =>
  existsSync(join(dist, normalizarHref(href, base)));

export const jsonLdDe = (html: string): unknown[] =>
  [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));

/** Solo lo que un lector ve: sin <script>, <style> ni etiquetas (los atributos y los hashes de assets no cuentan). */
export const textoVisible = (html: string): string =>
  html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
