import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquemaPaginaNovedades, esquemaTarifario, esquemaTramo } from '@/lib/datos/esquemas';
import { levantarApiDePrueba, PUERTO_DE_PRUEBA, type ApiDePrueba } from '../../scripts/api-de-prueba.ts';
import { chequeosDelHtmlInyectado, chequeosDelModoApi, conApiDePrueba, correr, cortar, DIST_API } from '../../scripts/verificar-api.ts';

// `pnpm verificar:api` (spec del gestor de contenidos, §8.7): arma la web contra una API de prueba con los fixtures y
// la verifica. Acá se prueba lo que no necesita un armado: que la API de prueba sirve lo que el sistema serviría, que se
// baja siempre (bien, mal o cortada) y los chequeos propios del modo API. El armado entero lo corre `pnpm verificar:api`.
// Puerto 0: el sistema operativo elige uno libre, así esto no choca con un verificar:api corriendo al mismo tiempo.

const temporales: string[] = [];
const carpetaTemporal = () => {
  const d = mkdtempSync(join(tmpdir(), 'covicen-verificar-api-'));
  temporales.push(d);
  return d;
};
afterEach(() => {
  for (const d of temporales.splice(0)) rmSync(d, { recursive: true, force: true });
});
/** true si nadie atiende en esa dirección (el servidor está abajo y el puerto, libre). */
const estaAbajo = (url: string) => fetch(`${url}/api/v1/tramo/`).then(() => false, () => true);
const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));
// Si el proceso sigue corriendo. En Linux, un proceso que ya terminó pero al que nadie le recogió la salida (un zombi)
// sigue contestando a `kill(pid, 0)`: no corre, no atiende ni usa nada, y cuenta como terminado. Pasa donde el proceso
// 1 no recoge a los huérfanos, como el contenedor en el que arma Amplify: ahí estas pruebas daban «el paso siguió
// corriendo» con el paso ya cortado, y frenaron la publicación del 04/12/2026 (en GitHub Actions pasaban).
const vive = (pid: number) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform !== 'linux') return true;
  try {
    // /proc/<pid>/stat es «pid (nombre) ESTADO …», y el nombre puede traer espacios y paréntesis: el estado es la letra
    // que sigue al último `)`. Z es zombi.
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.charAt(stat.lastIndexOf(')') + 2) !== 'Z';
  } catch {
    return false;
  }
};
/** true si el proceso se termina en los próximos 5 s. */
const muere = async (pid: number) => {
  for (let i = 0; i < 50 && vive(pid); i++) await esperar(100);
  return !vive(pid);
};
/** El PID que el paso anotó en el archivo, apenas lo anota. */
const pidAnotado = async (archivo: string) => {
  for (let i = 0; i < 100; i++) {
    const texto = existsSync(archivo) ? readFileSync(archivo, 'utf8') : '';
    if (texto) return Number(texto);
    await esperar(100);
  }
  throw new Error('el paso no anotó su PID');
};
/** Un paso que NO se va solo (revisión de W3: el de antes se iba cuando la API dejaba de contestar, y así no se sabía
 *  si lo cortaba alguien). Anota su PID y espera. El `&& echo` impide que la shell se reemplace por node: queda un árbol
 *  de verdad, shell y node, como con `pnpm build`. A los 60 s se va igual, para no dejar nada colgado si el test se cae. */
const pasoQueNoSeVa = `node -e "require('node:fs').writeFileSync(process.env.ARCHIVO_PID, String(process.pid)); setTimeout(() => {}, 60000)" && echo fin`;

/** Cuántas novedades trae el fixture: sale del archivo, que desde C1 es la salida real del sistema. */
const EN_EL_FIXTURE = esquemaPaginaNovedades.parse(JSON.parse(readFileSync('tests/fixtures/api/novedades.json', 'utf8'))).count;

describe('la API de prueba', () => {
  let api: ApiDePrueba;
  beforeEach(async () => {
    api = await levantarApiDePrueba({ puerto: 0 });
  });
  afterEach(() => api.cerrar());

  it('sirve el tramo y el tarifario de los fixtures, y cumplen el contrato', async () => {
    esquemaTramo.parse(await (await fetch(`${api.url}/api/v1/tramo/`)).json());
    esquemaTarifario.parse(await (await fetch(`${api.url}/api/v1/tarifario/`)).json());
  });

  it('pagina las novedades por limit y offset, como el sistema', async () => {
    const todas = esquemaPaginaNovedades.parse(await (await fetch(`${api.url}/api/v1/novedades/?limit=100&offset=0`)).json());
    expect(todas.count).toBe(EN_EL_FIXTURE);
    expect(todas.results).toHaveLength(EN_EL_FIXTURE);
    expect(todas.next).toBeNull();
    const segunda = esquemaPaginaNovedades.parse(await (await fetch(`${api.url}/api/v1/novedades/?limit=1&offset=1`)).json());
    expect(segunda.count).toBe(EN_EL_FIXTURE);
    expect(segunda.results.map((n) => n.slug)).toEqual([todas.results[1]!.slug]);
    expect(segunda.previous).toBe(`${api.url}/api/v1/novedades/?limit=1&offset=0`);
    // Más de 100 no: el máximo del sistema.
    const primera = esquemaPaginaNovedades.parse(await (await fetch(`${api.url}/api/v1/novedades/?limit=1`)).json());
    expect(primera.next).toBe(`${api.url}/api/v1/novedades/?limit=1&offset=1`);
  });

  it('sirve la foto de prueba: JPEG de 1600×900, el tamaño que declara el fixture', async () => {
    const respuesta = await fetch(`${api.url}/media/portada-de-prueba.jpg`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-type')).toBe('image/jpeg');
    const { width, height, format } = await sharp(Buffer.from(await respuesta.arrayBuffer())).metadata();
    const portada = esquemaPaginaNovedades.parse(JSON.parse(readFileSync('tests/fixtures/api/novedades.json', 'utf8'))).results.find((n) => n.portada)!.portada!;
    expect({ width, height, format }).toEqual({ width: portada.ancho, height: portada.alto, format: 'jpeg' });
    expect(portada.url).toBe(`http://127.0.0.1:${PUERTO_DE_PRUEBA}/media/portada-de-prueba.jpg`);
  });

  // Revisión de W3: las rutas se buscan en un Map, no en un objeto, así `constructor` o `__proto__` no encuentran nada
  // del prototipo.
  it('los nombres del prototipo de Object también son 404', async () => {
    for (const camino of ['/__proto__', '/constructor', '/hasOwnProperty', '/toString', '/api/v1/__proto__/', '/media/__proto__', '/media/x.constructor']) {
      expect((await fetch(`${api.url}${camino}`)).status, camino).toBe(404);
    }
  });

  it('lo demás es 404, y nada fuera de media/', async () => {
    for (const camino of ['/', '/api/v1/novedades', '/api/v1/obras/', '/media/no-existe.jpg', '/media/..%2Fnovedades.json', '/media/../tramo.json', '/media/novedades.json']) {
      expect((await fetch(`${api.url}${camino}`)).status, camino).toBe(404);
    }
  });

  it('cerrar la baja, y se puede llamar dos veces', async () => {
    await api.cerrar();
    await api.cerrar();
    expect(await estaAbajo(api.url)).toBe(true);
  });
});

// Estos tests lanzan procesos (una shell por paso): con la máquina cargada, 5 s no alcanzan (revisión de C1).
describe('conApiDePrueba', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('los pasos corren con la API arriba, FUENTE_DATOS=api, API_URL y el sitio entero; después la baja', async () => {
    let url = '';
    const paso = `node -e "const e = process.env; if (e.FUENTE_DATOS !== 'api' || e.PUBLIC_SITIO_COMPLETO !== 'true') process.exit(5); fetch(e.API_URL + '/api/v1/novedades/?limit=100&offset=0').then((r) => r.json()).then((j) => process.exit(j.count === ${EN_EL_FIXTURE} ? 0 : 6), () => process.exit(7))"`;
    expect(await conApiDePrueba([paso], { puerto: 0, alLevantar: (u) => (url = u) })).toBe(0);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(await estaAbajo(url)).toBe(true);
  });

  it('si un paso falla, devuelve su código, no corre los siguientes y la baja igual', async () => {
    let url = '';
    const codigo = await conApiDePrueba(['node -e "process.exit(3)"', 'node -e "process.exit(4)"'], { puerto: 0, alLevantar: (u) => (url = u) });
    expect(codigo).toBe(3);
    expect(await estaAbajo(url)).toBe(true);
  });

  it('con el puerto ocupado lo dice en criollo', async () => {
    const otra = await levantarApiDePrueba({ puerto: 0 });
    const puerto = Number(new URL(otra.url).port);
    await expect(conApiDePrueba(['node -e "0"'], { puerto })).rejects.toThrow(`el puerto ${puerto} está ocupado`);
    await otra.cerrar();
  });

  // Ctrl+C a mitad de un paso. En Linux (CI) la señal llega al manejador, que corta el paso entero y baja la API (sale
  // con 130); en Windows `kill` termina el proceso de golpe sin pasar por el manejador: el puerto se libera con él y el
  // paso queda vivo (se lo baja acá). En los dos casos, nadie queda atendiendo.
  it('ante Ctrl+C la baja, y en Linux corta el paso aunque no se vaya solo', async () => {
    const carpeta = carpetaTemporal();
    const conductor = join(carpeta, 'conductor.mjs');
    const archivoPid = join(carpeta, 'pid');
    const modulo = pathToFileURL(resolve('scripts/verificar-api.ts')).href;
    writeFileSync(
      conductor,
      `import { conApiDePrueba } from ${JSON.stringify(modulo)};\n` +
        `process.exit(await conApiDePrueba([${JSON.stringify(pasoQueNoSeVa)}], { puerto: 0, alLevantar: (u) => console.log('URL ' + u) }));\n`,
    );
    const hijo = spawn(process.execPath, [conductor], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ARCHIVO_PID: archivoPid } });
    const url = await new Promise<string>((listo, fallo) => {
      let salida = '';
      hijo.stdout.on('data', (d: Buffer) => {
        salida += d.toString();
        const m = /URL (http:\/\/127\.0\.0\.1:\d+)/.exec(salida);
        if (m) listo(m[1]!);
      });
      hijo.once('exit', (codigo) => fallo(new Error(`el conductor salió antes de levantar la API (código ${codigo})`)));
    });
    const pid = await pidAnotado(archivoPid);
    try {
      expect(await estaAbajo(url)).toBe(false);
      const salida = new Promise<number | null>((listo) => hijo.once('exit', (codigo) => listo(codigo)));
      hijo.kill('SIGINT');
      const codigo = await salida;
      expect(await estaAbajo(url)).toBe(true);
      if (process.platform !== 'win32') {
        expect(codigo).toBe(130);
        expect(await muere(pid), 'el paso siguió corriendo después de Ctrl+C').toBe(true);
      }
    } finally {
      if (vive(pid)) process.kill(pid);
    }
  }, 30_000);

  // Revisión de W3: en Linux `kill` al paso mataba solo la shell y el armado seguía corriendo huérfano. Ahora el paso
  // arranca en su propio grupo de procesos y se corta el grupo entero; en Windows, `taskkill /T` baja el árbol.
  it('cortar baja el paso entero, no solo la shell', async () => {
    const archivoPid = join(carpetaTemporal(), 'pid');
    const hijos = new Set<ChildProcess>();
    const termino = correr(pasoQueNoSeVa, { ...process.env, ARCHIVO_PID: archivoPid }, hijos);
    const pid = await pidAnotado(archivoPid);
    try {
      expect(hijos.size).toBe(1);
      for (const hijo of hijos) cortar(hijo);
      expect(await termino).not.toBe(0);
      expect(await muere(pid), 'el paso siguió corriendo después de cortarlo').toBe(true);
    } finally {
      if (vive(pid)) process.kill(pid);
    }
  }, 30_000);
});

describe('chequeosDelModoApi', () => {
  const fixture = esquemaPaginaNovedades.parse(JSON.parse(readFileSync('tests/fixtures/api/novedades.json', 'utf8'))).results;
  const versiones = Object.fromEntries(fixture.map((n) => [n.slug, n.version]));
  const conFoto = fixture.find((n) => n.portada)!;
  const sinFoto = fixture.find((n) => !n.portada)!;
  const SITIO = 'https://covicen.test';
  const OG_FOTO = `${SITIO}/_astro/portada-og.jpg`;
  const opciones = { apiHost: '127.0.0.1', sitio: SITIO, base: '/' };
  const reglas = (patron: string) => ({ armadoEn: '2026-11-27T12:00:00.000Z', frases: [{ patron, banderas: 'i', motivo: 'Enlaza al servidor del sistema.' }], rutas: ['/'] });
  const armado = (archivos: Record<string, unknown>) => {
    const dist = carpetaTemporal();
    for (const [ruta, contenido] of Object.entries(archivos)) {
      mkdirSync(dirname(join(dist, ruta)), { recursive: true });
      writeFileSync(join(dist, ruta), typeof contenido === 'string' || Buffer.isBuffer(contenido) ? contenido : JSON.stringify(contenido));
    }
    return dist;
  };
  // Lo que deja un armado bien hecho: la nota con la foto entre el encabezado y el cuerpo, la tarjeta del listado con
  // sus variantes, el og:image de 1200×630 y el Article con la misma imagen.
  const jpeg = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#1E4870' } }).jpeg().toBuffer();
  let ogDeLaFoto: Buffer;
  let ogChico: Buffer;
  beforeAll(async () => {
    [ogDeLaFoto, ogChico] = await Promise.all([jpeg(1200, 630), jpeg(800, 600)]);
  });
  const figura = (alt: string, src = '/_astro/portada-1280.webp', adentro = '') =>
    `<figure class="portada-nota"><img src="${src}" srcset="/_astro/portada-960.webp 960w, /_astro/portada-1280.webp 1280w" alt="${alt}">${adentro}</figure>`;
  /** El cuerpo como lo deja la web: lo que traiga como HTML sale como texto. */
  const comoTexto = (cuerpo: string) => cuerpo.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const nota = (
    n: (typeof fixture)[number],
    {
      og = n.portada ? OG_FOTO : `${SITIO}/og.png`,
      medio = n.portada ? figura(n.portada.alt) : '',
      imagen = n.portada ? og : undefined,
      antes = '',
      cuerpo = `<p>${comoTexto(n.cuerpo)}</p>`,
    }: { og?: string; medio?: string; imagen?: string; antes?: string; cuerpo?: string } = {},
  ) =>
    `<html><head><meta property="og:image" content="${og}">` +
    `<script type="application/ld+json">${JSON.stringify({ '@type': 'Article', headline: n.titulo, ...(imagen ? { image: imagen } : {}) })}</script></head>` +
    `<body><article>${antes}<header><p>fecha</p><h1>${n.titulo}</h1><p>bajada</p></header>${medio}<div class="prose-covicen">${cuerpo}</div></article></body></html>`;
  const variantes = '/_astro/portada-480.webp 480w, /_astro/portada-960.webp 960w, /_astro/portada-1280.webp 1280w';
  const tarjeta = (n: (typeof fixture)[number], srcset = variantes) =>
    `<li><a href="/novedades/${n.slug}/" class="card tarjeta">` +
    (n.portada ? `<div class="tarjeta-medio"><img src="/_astro/portada-1280.webp" srcset="${srcset}" alt=""></div>` : '') +
    `<p class="eyebrow mb-3">fecha</p><div class="flex-1"><h2>${n.titulo}</h2></div></a></li>`;
  const listado = (tarjetas = fixture.map((n) => tarjeta(n))) => `<html><body><ul>${tarjetas.join('')}</ul></body></html>`;
  const bueno = (): Record<string, unknown> => ({
    ...Object.fromEntries(fixture.map((n) => [`novedades/${n.slug}/index.html`, nota(n)])),
    'novedades/index.html': listado(),
    '_astro/portada-480.webp': 'webp',
    '_astro/portada-960.webp': 'webp',
    '_astro/portada-1280.webp': 'webp',
    '_astro/portada-og.jpg': ogDeLaFoto,
    'publicado.json': { armadoEn: '2026-11-27T12:00:00.000Z', fuente: 'api', colecciones: { novedades: versiones } },
    'reglas-de-publicacion.json': reglas('127\\.0\\.0\\.1'),
  });
  const chequear = (archivos: Record<string, unknown>) => chequeosDelModoApi(armado(archivos), opciones);
  const paginaDe = (n: (typeof fixture)[number]) => `novedades/${n.slug}/index.html`;

  it('el armado se llama dist-api (no pisa el dist/ que publica Pages)', () => {
    expect(DIST_API).toBe('dist-api');
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^dist-\*\/$/m);
  });

  it('un armado bien hecho no tiene fallos', async () => {
    expect(await chequear(bueno())).toEqual([]);
  });

  it('el fixture trae una novedad con foto y una sin foto', () => {
    expect(conFoto).toBeDefined();
    expect(sinFoto).toBeDefined();
  });

  // Revisión de C1, vuelta 1: el fixture es la salida real del sistema más lo que el sistema no deja publicar. Si alguien
  // lo vuelve a generar desde el sistema, estas dos guardas avisan qué se perdió.
  it('el fixture trae la nota con HTML inyectado: sin ella, el chequeo del HTML inyectado no prueba nada', () => {
    const inyectadas = fixture.filter((n) => n.cuerpo.includes('<script>alert(1)</script>') && /<img\b[^>]*\bonerror=/i.test(n.cuerpo));
    expect(inyectadas.map((n) => n.slug)).toHaveLength(1);
  });

  // Lo que escribe el editor del panel (Tiptap con @tiptap/markdown), escrito como lo escribe. `pnpm verificar:api` es el
  // único lugar donde un cuerpo de la API se arma de verdad como página: el chequeo del repertorio del editor y la regla
  // de los teléfonos (tel-non-breaking) se prueban sobre esto, justo donde el lector del sistema y el de la web pueden
  // no leer igual.
  const CONSTRUCCIONES_DEL_EDITOR: [string, RegExp][] = [
    ['subtítulo (h2)', /^## \S/m],
    ['subtítulo chico (h3)', /^### \S/m],
    ['lista (ul)', /^- \S/m],
    ['lista numerada (ol)', /^\d+\. \S/m],
    ['negrita (strong)', /\*\*[^*\n]+\*\*/],
    // Con guion bajo, como la escribe el editor (`_…_`); con asteriscos no la escribe nunca.
    ['cursiva (em), con guion bajo', /(?<![\w\\])_[^_\s][^_\n]*(?<![\s\\])_(?!\w)/],
    ['salto de renglón (br), dos espacios y fin de renglón', / {2}\n\S/],
    ['enlace https', /\]\(https:\/\//],
    ['enlace mailto:', /\]\(mailto:/],
    ['enlace tel:', /\]\(tel:/],
    ['enlace a una página del sitio', /\]\(\/(?![/\\])/],
  ];
  it('el fixture trae todo el repertorio del editor', () => {
    const faltan = CONSTRUCCIONES_DEL_EDITOR.filter(([, patron]) => !fixture.some((n) => patron.test(n.cuerpo))).map(([nombre]) => nombre);
    expect(faltan).toEqual([]);
  });

  it('falta la página de una novedad de la API', async () => {
    const { [paginaDe(fixture[0]!)]: _, ...sinUna } = bueno();
    expect(await chequear(sinUna)).toEqual([`falta la página de la novedad ${fixture[0]!.slug}, que manda la API`]);
  });

  // Desde C1 el fixture es la salida real del sistema, que ya importó los .md del repo: la novedad local que la API no
  // trae se arma en una carpeta de .md propia del test.
  it('una novedad de los .md que la API no trae quiere decir que no leyó la API', async () => {
    const mdLocales = carpetaTemporal();
    writeFileSync(join(mdLocales, '2026-08-26-que-cambia-el-7-de-octubre.md'), '');
    writeFileSync(join(mdLocales, '2026-08-19-solo-en-el-repo.md'), '');
    const fallos = await chequeosDelModoApi(armado({ ...bueno(), 'novedades/2026-08-19-solo-en-el-repo/index.html': '' }), { ...opciones, mdLocales });
    expect(fallos).toEqual(['la novedad 2026-08-19-solo-en-el-repo es de los .md del repo y la API no la trae: el armado no leyó la API']);
  });

  it('el sello tiene que decir api y traer las versiones de la API, ni una más', async () => {
    const sello = { armadoEn: '2026-11-27T12:00:00.000Z', fuente: 'local', colecciones: { novedades: { ...versiones, [fixture[0]!.slug]: 'otra', sobra: 'x' } } };
    const fallos = await chequear({ ...bueno(), 'publicado.json': sello });
    expect(fallos).toEqual([
      'el sello dice fuente «local», tiene que decir «api»',
      `el sello dice que ${fixture[0]!.slug} está en la versión otra y la API mandó ${fixture[0]!.version}`,
      'el sello dice que sobra está en la versión x y la API mandó (ninguna)',
    ]);
  });

  it('las reglas tienen que traer el dominio de la API', async () => {
    const fallos = await chequear({ ...bueno(), 'reglas-de-publicacion.json': reglas('api\\.covicen\\.com\\.ar') });
    expect(fallos).toEqual(['las reglas no traen el dominio de la API (127.0.0.1)']);
  });

  // W4: encabezado → foto → cuerpo, y nunca texto sobre la foto (spec §4).
  it('la foto de la nota va entre el encabezado y el cuerpo', async () => {
    const fallos = await chequear({ ...bueno(), [paginaDe(conFoto)]: nota(conFoto, { medio: '', antes: figura(conFoto.portada!.alt) }) });
    expect(fallos).toEqual([`la novedad ${conFoto.slug} tiene foto y su página no la muestra entre el encabezado y el cuerpo`]);
  });

  it('la foto de la nota no lleva texto adentro', async () => {
    const fallos = await chequear({ ...bueno(), [paginaDe(conFoto)]: nota(conFoto, { medio: figura(conFoto.portada!.alt, undefined, '<figcaption>Foto: Covicen</figcaption>') }) });
    expect(fallos).toEqual([`la foto de la novedad ${conFoto.slug} tiene texto adentro («Foto: Covicen»): nunca texto sobre la foto`]);
  });

  it('la foto de la nota sale optimizada de /_astro/, con el alt de la API', async () => {
    const fallos = await chequear({ ...bueno(), [paginaDe(conFoto)]: nota(conFoto, { medio: figura('Otra cosa', conFoto.portada!.url) }) });
    expect(fallos).toEqual([
      `la foto de la novedad ${conFoto.slug} no salió optimizada en /_astro/: ${conFoto.portada!.url}`,
      `la foto de la novedad ${conFoto.slug} no tiene el texto alternativo que mandó la API`,
    ]);
  });

  it('se comparte con la foto: .jpg de 1200×630 del armado, absoluto y del sitio', async () => {
    expect(await chequear({ ...bueno(), [paginaDe(conFoto)]: nota(conFoto, { og: `${SITIO}/og.png` }) })).toEqual([
      `el og:image de ${conFoto.slug} tiene que ser su foto recortada (un .jpg en ${SITIO}/_astro/), y es ${SITIO}/og.png`,
    ]);
    expect(await chequear({ ...bueno(), '_astro/portada-og.jpg': ogChico })).toEqual([`el og:image de ${conFoto.slug} mide 800×600, y tiene que medir 1200×630`]);
    const { '_astro/portada-og.jpg': _, ...sinOg } = bueno();
    expect(await chequear(sinOg)).toEqual([`el og:image de ${conFoto.slug} apunta a ${OG_FOTO}, que no está en el armado`]);
  });

  it('el Article lleva la misma imagen que se comparte', async () => {
    const fallos = await chequear({ ...bueno(), [paginaDe(conFoto)]: nota(conFoto, { imagen: `${SITIO}/otra.jpg` }) });
    expect(fallos).toEqual([`el Article de ${conFoto.slug} no lleva la misma imagen que se comparte (${OG_FOTO})`]);
  });

  it('la novedad sin foto se comparte con la imagen de siempre y no muestra ninguna', async () => {
    const fallos = await chequear({ ...bueno(), [paginaDe(sinFoto)]: nota(sinFoto, { og: OG_FOTO, medio: figura('Una foto') }) });
    expect(fallos).toEqual([
      `la novedad ${sinFoto.slug} no tiene foto y su página muestra una`,
      `la novedad ${sinFoto.slug} no tiene foto y se comparte con ${OG_FOTO}: tiene que ser la imagen de siempre (${SITIO}/og.png)`,
    ]);
  });

  // Revisión de C1 (spec §9: la web no convierte en elementos un HTML inyectado). Con un parser, dentro del <article>.
  describe('el HTML que trae un cuerpo sale como texto', () => {
    const inyectada = { slug: '2026-11-28-inyectada', cuerpo: 'Antes.\n\n<script>alert(1)</script> y <img src=x onerror=alert(1)>\n\nDespués.' };
    const conArticulo = (adentro: string) => `<html><head><script type="application/ld+json">{}</script></head><body><article>${adentro}</article><script type="module" src="/_astro/x.js"></script></body></html>`;

    it('como texto, pasa (los <script> fuera del artículo no cuentan)', () => {
      expect(chequeosDelHtmlInyectado(conArticulo(`<div class="prose-covicen"><p>Antes.</p><p>${comoTexto('<script>alert(1)</script> y <img src=x onerror=alert(1)>')}</p></div>`), inyectada)).toEqual([]);
    });

    it('convertido en elementos, no pasa: el <script>, el onerror y el texto que falta', () => {
      expect(chequeosDelHtmlInyectado(conArticulo('<div class="prose-covicen"><p>Antes.</p><script>alert(1)</script> y <img src="x" onerror="alert(1)"></div>'), inyectada)).toEqual([
        `la nota ${inyectada.slug} tiene 1 <script> dentro del artículo`,
        `la nota ${inyectada.slug} tiene el atributo onerror en un <img> dentro del artículo`,
        `el cuerpo de ${inyectada.slug} trae <script> y la nota no lo muestra como texto`,
        `el cuerpo de ${inyectada.slug} trae </script> y la nota no lo muestra como texto`,
        `el cuerpo de ${inyectada.slug} trae <img src=x onerror=alert(1)> y la nota no lo muestra como texto`,
      ]);
    });

    it('las comillas tipográficas del Markdown cuentan como las rectas', () => {
      const conComillas = { slug: inyectada.slug, cuerpo: '<a href="x" onclick=\'y\'>' };
      expect(chequeosDelHtmlInyectado(conArticulo('<p>&lt;a href=“x” onclick=‘y’&gt;</p>'), conComillas)).toEqual([]);
    });

    it('sin <article>, lo dice', () => {
      expect(chequeosDelHtmlInyectado('<html><body><p>nada</p></body></html>', inyectada)).toEqual([`la página de la novedad ${inyectada.slug} no tiene <article>`]);
    });

    it('chequeosDelModoApi lo corre en cada nota de la API', async () => {
      const fallos = await chequear({ ...bueno(), [paginaDe(sinFoto)]: nota(sinFoto, { antes: '<script>alert(1)</script>' }) });
      expect(fallos).toEqual([`la nota ${sinFoto.slug} tiene 1 <script> dentro del artículo`]);
    });
  });

  it('la tarjeta del listado lleva la foto, con al menos dos variantes que están en el armado', async () => {
    expect(await chequear({ ...bueno(), 'novedades/index.html': listado([tarjeta(sinFoto), tarjeta({ ...conFoto, portada: null })]) })).toEqual([
      `la tarjeta de ${conFoto.slug} en /novedades/ no lleva la foto`,
    ]);
    expect(await chequear({ ...bueno(), 'novedades/index.html': listado([tarjeta(sinFoto), tarjeta(conFoto, '/_astro/portada-480.webp 480w, /_astro/no-esta.webp 960w')]) })).toEqual([
      `la tarjeta de ${conFoto.slug} en /novedades/ pide /_astro/no-esta.webp, que no está en el armado`,
    ]);
    expect(await chequear({ ...bueno(), 'novedades/index.html': listado([tarjeta(sinFoto), tarjeta(conFoto, '/_astro/portada-480.webp 480w')]) })).toEqual([
      `la tarjeta de ${conFoto.slug} en /novedades/ tiene 1 variante de la foto: hacen falta al menos 2 para que el navegador elija según la pantalla`,
    ]);
  });
});
