import { describe, expect, it } from 'vitest';
import {
  REPERTORIO_DEL_EDITOR,
  etiquetasFueraDelRepertorio,
  hrefsConEsquemaProhibido,
  jsonLdDe,
  linksInternos,
  normalizarHref,
  referenciasAHost,
  textoVisible,
} from '../../scripts/lib/html.ts';

describe('linksInternos', () => {
  it('devuelve solo hrefs internos, sin anclas ni externos ni tel/mailto', () => {
    const html = `<a href="/tarifas/">a</a><a href="/obras/#x">b</a><a href="https://x.com">c</a><a href="tel:1">d</a><a href="mailto:a@b">e</a><a href="#arriba">f</a>`;
    expect(linksInternos(html)).toEqual(['/tarifas/', '/obras/']);
  });

  // La ruta termina en `?` o en `#`: `/tarifas/?x=1` y `/tarifas/#cuadro` son /tarifas/. Sin cortar la consulta, el
  // chequeo de links rotos buscaba un archivo llamado «?x=1». El sistema replica esta regla para revisar los enlaces de
  // una novedad antes de publicarla.
  it('corta la consulta y el ancla antes de comparar con las rutas', () => {
    const html = `<a href="/tarifas/?x=1">a</a><a href="/tarifas/#cuadro">b</a><a href="/?utm=1#arriba">c</a><a href="/obras/#x?y">d</a><a href="/?">e</a>`;
    expect(linksInternos(html)).toEqual(['/tarifas/', '/tarifas/', '/', '/obras/', '/']);
  });
});

describe('referenciasAHost', () => {
  it('encuentra el host en src, srcset, href y content, y no marca lo de /_astro/', () => {
    const html = [
      '<img src="http://127.0.0.1:4329/media/x.jpg" alt="a">',
      '<img src="/_astro/x.webp" srcset="/_astro/x-480.webp 480w, http://127.0.0.1:4329/media/x.jpg 1600w" alt="b">',
      '<img data-src="http://127.0.0.1:4329/media/y.jpg" src="/_astro/x.webp" srcset="/_astro/x.webp 1x" alt="c">',
      '<meta property="og:image" content="http://127.0.0.1:4329/media/x.jpg">',
      '<a href="HTTP://127.0.0.1:4329/admin/">d</a>',
      '<p>El texto que nombra 127.0.0.1 no es una referencia.</p>',
    ].join('');
    expect(referenciasAHost(html, '127.0.0.1')).toEqual([
      'http://127.0.0.1:4329/media/x.jpg',
      '/_astro/x-480.webp 480w, http://127.0.0.1:4329/media/x.jpg 1600w',
      'http://127.0.0.1:4329/media/x.jpg',
      'HTTP://127.0.0.1:4329/admin/',
    ]);
    expect(referenciasAHost('<img src="/_astro/x.webp" srcset="/_astro/x-480.webp 480w" alt="">', '127.0.0.1')).toEqual([]);
  });
});

describe('normalizarHref', () => {
  it('quita base y resuelve a index.html', () => {
    expect(normalizarHref('/covicen/tarifas/', '/covicen/')).toBe('tarifas/index.html');
    expect(normalizarHref('/covicen/og.png', '/covicen/')).toBe('og.png');
    expect(normalizarHref('/', '/')).toBe('index.html');
  });
});

describe('jsonLdDe', () => {
  it('parsea todos los bloques', () => {
    const html = `<script type="application/ld+json">{"@type":"A"}</script><p></p><script type="application/ld+json">{"@type":"B"}</script>`;
    expect(jsonLdDe(html).map((x) => (x as { '@type': string })['@type'])).toEqual(['A', 'B']);
  });
});

describe('textoVisible', () => {
  it('saca scripts, estilos y etiquetas, deja el texto', () => {
    expect(textoVisible('<head><script>x=681</script><style>.a{}</style></head><body><p class="k681">Hola <b>mundo</b></p></body>').replace(/\s+/g, ' ').trim()).toBe('Hola mundo');
  });
});

describe('hrefsConEsquemaProhibido', () => {
  it('deja pasar rutas, anclas, http(s), tel y mailto', () => {
    const html = `<a href="/tarifas/">a</a><a href="#arriba">b</a><a href="https://x.com">c</a><a href="HTTP://x.com">d</a><a href="tel:140">e</a><a href="mailto:a@b">f</a><a href="">g</a><use href="#icono" />`;
    expect(hrefsConEsquemaProhibido(html)).toEqual([]);
  });
  it('caza javascript:, data: y cualquier otro esquema', () => {
    const html = `<a href="javascript:alert(1)">a</a><a href="data:text/html,x">b</a><a href="ftp://a/b">c</a>`;
    expect(hrefsConEsquemaProhibido(html)).toEqual(['javascript:alert(1)', 'data:text/html,x', 'ftp://a/b']);
  });
  it('no se lo engaña con espacios ni saltos de línea (el navegador los descarta antes de leer el esquema)', () => {
    expect(hrefsConEsquemaProhibido(`<a href="  javascript:alert(1)">a</a>`)).toEqual(['javascript:alert(1)']);
    expect(hrefsConEsquemaProhibido(`<a href="java\nscript:alert(1)">a</a>`)).toEqual(['javascript:alert(1)']);
    expect(hrefsConEsquemaProhibido(`<a href="JaVaScRiPt:alert(1)">a</a>`)).toEqual(['JaVaScRiPt:alert(1)']);
  });
});

// Modo API (pedido del controlador, 27/11/2026): el cuerpo de una novedad llega del sistema, y el validador del sistema
// y el procesador de Markdown de la web no leen igual (markdown-it contra el de Astro). La web es la última barrera: en
// el cuerpo armado solo puede haber las etiquetas del repertorio del editor. El encabezado y la foto de portada no son
// el cuerpo (no cuentan).
describe('etiquetasFueraDelRepertorio', () => {
  const pagina = (cuerpo: string) =>
    `<!doctype html><html><body><main><article><header><p>fecha</p><h1>Título</h1><p>bajada</p></header>` +
    `<figure class="tarjeta portada-nota"><img src="/_astro/foto.webp" alt="Ruta"></figure>` +
    `<div class="prose-covicen revelar mx-auto">${cuerpo}</div><div class="revelar"><a href="/novedades/">Todas</a></div></article></main></body></html>`;

  it('el repertorio es el del editor del sistema', () => {
    expect([...REPERTORIO_DEL_EDITOR]).toEqual(['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'br']);
  });

  it('un cuerpo con todo el repertorio pasa (el h1 del encabezado y la img de la portada no cuentan)', () => {
    const cuerpo =
      '<p>Texto con <strong>negrita</strong>, <em>cursiva</em> y <a href="/tarifas/">un enlace</a>.<br>Otra línea.</p>' +
      '<h2 id="cuanto-es">Cuánto es</h2><h3 id="detalle">Detalle</h3>' +
      '<ul><li><strong>Categoría 1:</strong> $1.850,10</li></ul><ol><li>Uno</li><li><a href="tel:140">140</a></li></ol>';
    expect(etiquetasFueraDelRepertorio(pagina(cuerpo))).toEqual([]);
  });

  it.each([
    ['img', '<p><img src="https://otro.test/foto.jpg" alt=""></p>'],
    ['code', '<p>Usá <code>x</code></p>'],
    ['pre', '<pre>bloque</pre>'],
    ['del', '<p><del>tachado</del></p>'],
    ['input', '<ul><li><input type="checkbox" disabled> tarea</li></ul>'],
    ['section', '<section class="footnotes"><p>nota</p></section>'],
    ['sup', '<p>texto<sup>1</sup></p>'],
    ['table', '<table><tbody><tr><td>celda</td></tr></tbody></table>'],
    ['blockquote', '<blockquote><p>cita</p></blockquote>'],
    ['hr', '<p>a</p><hr><p>b</p>'],
    ['h1', '<h1>Otro título</h1>'],
    ['h4', '<h4>Subtítulo chico</h4>'],
  ])('<%s> en el cuerpo no pasa', (etiqueta, cuerpo) => {
    expect(etiquetasFueraDelRepertorio(pagina(cuerpo))).toContain(etiqueta);
  });

  it('las encuentra aunque estén adentro de una permitida, sin repetir y en el orden en que aparecen', () => {
    const cuerpo = '<p><strong>Ojo: <img src="/x.jpg" alt=""></strong></p><table><tbody><tr><td>a</td></tr></tbody></table><p><img src="/y.jpg" alt=""></p>';
    expect(etiquetasFueraDelRepertorio(pagina(cuerpo))).toEqual(['img', 'table', 'tbody', 'tr', 'td']);
  });

  it('sin cuerpo para revisar da null (no se toma como «está todo bien»)', () => {
    expect(etiquetasFueraDelRepertorio('<html><body><article><header><h1>x</h1></header></article></body></html>')).toBeNull();
  });
});
