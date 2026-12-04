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

/** Las direcciones de un srcset (cada candidato, sin su ancho o densidad). */
const candidatosDe = (srcset: string): string[] => srcset.split(',').map((c) => c.trim().split(/\s+/)[0]!).filter(Boolean);

/** Cada dirección que una página pide, enlaza o comparte: los valores de src, href, content, poster y action, y cada
 *  candidato de srcset e imagesrcset por separado. Los `data-*` no cuentan (el navegador no los pide), ni el texto. */
const direccionesDe = (html: string): string[] =>
  [...html.matchAll(/\s(src|srcset|imagesrcset|href|content|poster|action)\s*=\s*"([^"]*)"/gi)].flatMap((m) =>
    /srcset$/i.test(m[1]!) ? candidatosDe(m[2]!) : [m[2]!.trim()],
  );

/** La dirección resuelta contra el sitio (una ruta relativa es del sitio), o null si no es una dirección. */
const resolver = (direccion: string, sitio: string): URL | null => {
  try {
    return new URL(direccion, `${sitio}/`);
  } catch {
    return null;
  }
};

/** Las direcciones de una página que van al servidor de la API: mismo host CON puerto que `apiUrl`, con cada dirección
 *  resuelta contra el sitio. Tiene que dar vacío: ninguna página publicada depende del sistema (spec del gestor de
 *  contenidos, §8.7). Se compara el host y no el nombre como texto: con la API en localhost:8000 y el sitio en
 *  localhost:4321, el canonical y el og.png no son de la API; y 127.0.0.1 no es 127.0.0.10. */
export const referenciasAlServidor = (html: string, apiUrl: string, sitio: string): string[] => {
  const servidor = new URL(apiUrl).host;
  return direccionesDe(html).filter((d) => resolver(d, sitio)?.host === servidor);
};

const CLAVES_DE_IMAGEN = new Set(['image', 'logo', 'thumbnailUrl']);

/** Las direcciones de imagen de un bloque JSON-LD: `image`, `logo` y `thumbnailUrl`, como texto, lista u objeto
 *  (`url` o `contentUrl`), a cualquier profundidad. */
const imagenesDelJsonLd = (nodo: unknown, esImagen = false): string[] => {
  if (typeof nodo === 'string') return esImagen ? [nodo] : [];
  if (Array.isArray(nodo)) return nodo.flatMap((n) => imagenesDelJsonLd(n, esImagen));
  if (nodo && typeof nodo === 'object') {
    return Object.entries(nodo).flatMap(([clave, valor]) =>
      imagenesDelJsonLd(valor, CLAVES_DE_IMAGEN.has(clave) || (esImagen && (clave === 'url' || clave === 'contentUrl'))),
    );
  }
  return [];
};

/** Las imágenes que una página pide o comparte (img src y srcset, source srcset, og:image, twitter:image y las del
 *  JSON-LD) con dirección absoluta y de otro origen que el sitio, sin repetir y en el orden en que aparecen. Una foto
 *  que Astro no pudo optimizar queda con su dirección original: así se ve aunque no sea del dominio de la API. Las
 *  relativas son del sitio; las `data:` no se piden a nadie. */
export const imagenesDeAfuera = (html: string, sitio: string): string[] => {
  const { document } = parseHTML(html);
  const origen = new URL(sitio).origin;
  const enLaPagina = [...document.querySelectorAll('img, source')].flatMap((e) => [
    ...(e.getAttribute('src') ? [e.getAttribute('src')!.trim()] : []),
    ...candidatosDe(e.getAttribute('srcset') ?? ''),
  ]);
  const alCompartir = [...document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')].map((m) => (m.getAttribute('content') ?? '').trim());
  const enElJsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
    try {
      return imagenesDelJsonLd(JSON.parse(s.textContent ?? 'null'));
    } catch {
      return []; // Un JSON-LD roto lo dice el chequeo 3.
    }
  });
  const deAfuera = (u: string) => /^(https?:)?\/\//i.test(u) && resolver(u, sitio)?.origin !== origen;
  return [...new Set([...enLaPagina, ...alCompartir, ...enElJsonLd].filter(deAfuera))];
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

// S5 (30/11/2026): las reglas de textos de verificar.ts se buscan en el HTML crudo, para agarrar también lo que vive en
// meta, alt, aria-label y JSON-LD. Pero el mapa escribe en el crudo sus coordenadas tal cual y números que salen de
// cuentas sobre ellas: una ciudad que el panel pone en x = 681 frenaba el armado por «el 681», y el panel no tenía forma
// de verlo. Lo que se saca acá es lo que nadie lee:
// - los atributos de dibujo: posiciones, medidas, trazos, encuadre y transformaciones. Son números, nunca texto. Los
//   `width` y `height` de una imagen tampoco se leen.
// - los `data-*` del dibujo, uno por uno, después de mirar qué hace cada script con ellos: `data-red` (scripts/mapa.ts
//   calcula el viaje del auto), `data-geometria-km` (scripts/estado-traza.ts ubica los avisos; el título de cada aviso
//   sale del aviso, no de acá), `data-rumbo` (hacia dónde mira el auto) y `data-vp` (el punto de fuga del parallax).
//   Es una lista cerrada y no «todos los data-* menos los que se leen»: un `data-*` nuevo que un script pase a texto
//   (como `data-contador`, que scripts/contador.ts escribe en pantalla) se sigue mirando sin que nadie se acuerde de
//   agregarlo, y si es de dibujo y da una falsa alarma, la alarma se ve.
// Todo lo demás se sigue mirando: el texto, los rótulos (<text>) y títulos (<title>) del mapa, aria-label, alt, title,
// los meta, el JSON-LD, las direcciones y los id (van en la dirección de un subtítulo) y el `style` (el CSS puede
// mostrar una variable con `content:`, como el paso del formulario del CRM).
const NO_SE_LEEN = new Set([
  'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'dx', 'dy', 'points', 'viewBox',
  'transform', 'width', 'height', 'pathLength', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'offset',
  'stdDeviation', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity',
  'data-red', 'data-geometria-km', 'data-rumbo', 'data-vp',
]);
// Un atributo con su valor entre comillas dobles, simples o sin comillas. Con el valor entero adentro del patrón, un
// «>», un espacio o un «x=» dentro de un valor no se toman por otra cosa.
const VALOR = String.raw`(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>\x60]+))?`;
const ATRIBUTO = new RegExp(String.raw`\s+([^\s=/>]+)${VALOR}`, 'g');
const ETIQUETA = new RegExp(String.raw`<[a-zA-Z][^\s/>]*(?:\s+[^\s=/>]+${VALOR})*\s*\/?>`, 'g');

/** El HTML crudo sin lo que nadie lee: los atributos de dibujo y los datos del dibujo, solo adentro de las etiquetas.
 *  Para las reglas de textos de verificar.ts; las de estructura (links, meta, alt…) siguen con el HTML tal cual. */
export const sinDibujo = (html: string): string =>
  html.replace(ETIQUETA, (etiqueta) => etiqueta.replace(ATRIBUTO, (atributo, nombre: string) => (NO_SE_LEEN.has(nombre) ? '' : atributo)));
