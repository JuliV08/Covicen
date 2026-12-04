import { describe, expect, it } from 'vitest';
import {
  REPERTORIO_DEL_EDITOR,
  etiquetasFueraDelRepertorio,
  hrefsConEsquemaProhibido,
  jsonLdDe,
  linksInternos,
  normalizarHref,
  imagenesDeAfuera,
  referenciasAlServidor,
  sinDibujo,
  textoVisible,
} from '../../scripts/lib/html.ts';

// S5 (30/11/2026): las reglas de textos se buscan en el HTML crudo, y el mapa escribe ahí sus coordenadas y números que
// salen de cuentas sobre ellas. Una ciudad que el panel pone en x = 681 frenaba el armado por «el 681». `sinDibujo`
// saca del crudo lo que nadie lee (la geometría y los datos del dibujo) y deja todo lo que se lee.
describe('sinDibujo', () => {
  it('saca la geometría del SVG y los datos del dibujo', () => {
    const svg =
      '<svg viewBox="0 0 681 400" data-red="{&quot;x&quot;:681}" data-geometria-km="{&quot;RN 9&quot;:{&quot;pkFinal&quot;:681}}">' +
      '<path d="M681 1L2 3" stroke-width="681" pathLength="681"></path><rect x="681" y="681" width="681" height="681" rx="681" ry="681"></rect>' +
      '<circle cx="681" cy="681" r="681"></circle><line x1="681" y1="681" x2="681" y2="681"></line><polyline points="681,1 2,3"></polyline>' +
      '<g class="auto" transform="translate(681 2) rotate(681)" data-rumbo="681"></g><stop offset="681" stop-opacity="0.681"></stop>' +
      '<g data-vp="0.681,0.5"></g></svg>';
    expect(sinDibujo(svg)).not.toMatch(/681/);
    expect(sinDibujo(svg)).toContain('<g class="auto">');
  });

  it('deja todo lo que se lee: texto, rótulos, title, aria-label, alt, meta, JSON-LD y el contador', () => {
    const leibles = [
      '<meta name="description" content="681">',
      '<title>681</title>',
      '<text>681</text>',
      'aria-label="681"',
      'title="681"',
      'alt="681"',
      'data-contador="681"',
      '<p>681</p>',
      '<script type="application/ld+json">{"x":"681"}</script>',
      // Tampoco se tocan las direcciones, los id (van en la dirección de un subtítulo) ni el estilo (el CSS puede
      // mostrar una variable con `content:`, como el paso del formulario del CRM).
      'href="/n/681/"',
      'id="km-681"',
      'style="--paso: 681"',
    ];
    const html =
      `${leibles[0]}<svg>${leibles[1]}<text x="1" y="2">681</text></svg>` +
      `<a href="/n/681/" id="km-681" style="--paso: 681" aria-label="681" title="681"><img alt="681" src="/a.png" width="681" height="681"></a>` +
      `<span data-contador="681"></span>${leibles[7]}${leibles[8]}`;
    const resultado = sinDibujo(html);
    // `<text>681</text>` sale de `<text x="1" y="2">681</text>`: se van las coordenadas y queda el rótulo.
    for (const l of leibles) expect(resultado, l).toContain(l);
    expect(resultado).not.toContain('width=');
  });

  it('no se confunde con comillas, espacios ni «>» dentro de un valor', () => {
    expect(sinDibujo('<a aria-label="d=&quot;1&quot; > x=681 y" x="681" class="a b">ok</a>')).toBe('<a aria-label="d=&quot;1&quot; > x=681 y" class="a b">ok</a>');
    expect(sinDibujo('<rect x=681 y=\'681\' />')).toBe('<rect />');
  });

  it('fuera de una etiqueta no toca nada, aunque el texto diga x="681"', () => {
    expect(sinDibujo('<p>Escribí x="681" en el campo.</p>')).toBe('<p>Escribí x="681" en el campo.</p>');
  });
});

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

// Chequeo 18 (revisión de W4, vuelta 1): se compara el host CON puerto de cada dirección, resuelta contra el sitio, con
// el de API_URL; y cada candidato del srcset por separado. Buscar el nombre del host como texto marcaba el canonical y
// el og.png cuando la API y el sitio comparten nombre (localhost:8000 y localhost:4321), y 127.0.0.1 encontraba
// 127.0.0.10.
describe('referenciasAlServidor', () => {
  it('encuentra el servidor en src, srcset (cada candidato), href y content, y no marca lo de /_astro/', () => {
    const html = [
      '<img src="http://127.0.0.1:4329/media/x.jpg" alt="a">',
      '<img src="/_astro/x.webp" srcset="/_astro/x-480.webp 480w, http://127.0.0.1:4329/media/x.jpg 1600w" alt="b">',
      '<img data-src="http://127.0.0.1:4329/media/y.jpg" src="/_astro/x.webp" srcset="/_astro/x.webp 1x" alt="c">',
      '<meta property="og:image" content="http://127.0.0.1:4329/media/x.jpg">',
      '<a href="HTTP://127.0.0.1:4329/admin/">d</a>',
      '<a href="//127.0.0.1:4329/sin-protocolo/">e</a>',
      '<p>El texto que nombra 127.0.0.1:4329 no es una referencia.</p>',
    ].join('');
    expect(referenciasAlServidor(html, 'http://127.0.0.1:4329', 'https://covicen.test')).toEqual([
      'http://127.0.0.1:4329/media/x.jpg',
      'http://127.0.0.1:4329/media/x.jpg',
      'http://127.0.0.1:4329/media/x.jpg',
      'HTTP://127.0.0.1:4329/admin/',
      '//127.0.0.1:4329/sin-protocolo/',
    ]);
    expect(referenciasAlServidor('<img src="/_astro/x.webp" srcset="/_astro/x-480.webp 480w" alt="">', 'http://127.0.0.1:4329', 'https://covicen.test')).toEqual([]);
  });

  it('la API y el sitio con el mismo nombre de host: solo cuenta el puerto de la API', () => {
    const html = [
      '<link rel="canonical" href="http://localhost:4321/novedades/">',
      '<meta property="og:image" content="http://localhost:4321/og.png">',
      '<a href="/tarifas/">t</a>',
      '<img src="http://localhost:8000/media/a.jpg" alt="">',
    ].join('');
    expect(referenciasAlServidor(html, 'http://localhost:8000', 'http://localhost:4321')).toEqual(['http://localhost:8000/media/a.jpg']);
  });

  it('127.0.0.1 no encuentra 127.0.0.10, ni el mismo host en otro puerto', () => {
    const html = '<a href="http://127.0.0.10:4329/x">a</a><a href="http://127.0.0.1:8000/y">b</a><a href="http://127.0.0.1:4329/z">c</a>';
    expect(referenciasAlServidor(html, 'http://127.0.0.1:4329', 'https://covicen.test')).toEqual(['http://127.0.0.1:4329/z']);
  });
});

// Chequeo 18, segunda parte (revisión de W4, vuelta 1): una foto que Astro no pudo optimizar queda con su dirección
// original, y puede no ser del dominio de API_URL. Toda imagen que la página pide o comparte (img src y srcset, source
// srcset, og:image, twitter:image y las imágenes del JSON-LD) tiene que ser del sitio.
describe('imagenesDeAfuera', () => {
  it('marca las imágenes absolutas de otro origen y deja pasar las del sitio y las relativas', () => {
    const html = [
      '<html><head>',
      '<meta property="og:image" content="http://fotos.test/og.jpg">',
      '<meta name="twitter:image" content="https://covicen.test/og.png">',
      '<script type="application/ld+json">',
      JSON.stringify({ '@type': 'Article', image: 'https://cdn.test/articulo.jpg', publisher: { logo: { url: 'https://covicen.test/logo.png' } } }),
      '</script>',
      '<script type="application/ld+json">',
      JSON.stringify({ '@type': 'Organization', logo: 'https://otra.test/logo.png', image: ['https://covicen.test/a.jpg', { url: 'https://otra.test/b.jpg' }] }),
      '</script></head><body>',
      '<img src="/_astro/a.webp" srcset="/_astro/a-480.webp 480w, https://cdn.test/a-960.webp 960w" alt="">',
      '<img src="https://covicen.test/_astro/b.webp" alt="">',
      '<img src="https://otro.test/foto.jpg" alt="">',
      '<img src="data:image/gif;base64,R0lGOD" alt="">',
      '<picture><source srcset="//cdn.test/c.avif 1x"><img src="/_astro/c.webp" alt=""></picture>',
      '<a href="https://otro.test/">un enlace no es una imagen</a>',
      '</body></html>',
    ].join('');
    expect(imagenesDeAfuera(html, 'https://covicen.test')).toEqual([
      'https://cdn.test/a-960.webp',
      'https://otro.test/foto.jpg',
      '//cdn.test/c.avif',
      'http://fotos.test/og.jpg',
      'https://cdn.test/articulo.jpg',
      'https://otra.test/logo.png',
      'https://otra.test/b.jpg',
    ]);
  });

  it('las del sitio, con o sin puerto igual al del sitio, pasan', () => {
    const html = '<meta property="og:image" content="http://localhost:4321/_astro/a.jpg"><img src="http://localhost:4321/x.png" alt="">';
    expect(imagenesDeAfuera(html, 'http://localhost:4321')).toEqual([]);
    expect(imagenesDeAfuera(html, 'http://localhost:4322')).toEqual(['http://localhost:4321/x.png', 'http://localhost:4321/_astro/a.jpg']);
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
