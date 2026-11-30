import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it } from 'vitest';
import MapaTramo from '@/components/ilustraciones/MapaTramo.astro';
import type { Tramo } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { levantarApiDePrueba, type ApiDePrueba } from '../../scripts/api-de-prueba.ts';
import { NUMERO_681, reglasDePublicacion } from '../../scripts/lib/reglas.ts';
import { publicado } from '@/lib/publicado';

const carpetas: string[] = [];
const apis: ApiDePrueba[] = [];
afterEach(async () => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
  for (const a of apis.splice(0)) await a.cerrar();
});

const verificar = (dist: string, env: NodeJS.ProcessEnv = {}) =>
  spawnSync(process.execPath, ['scripts/verificar.ts', dist], { encoding: 'utf8', env: { ...process.env, ...env } });
/** Lo mismo sin bloquear: con una API de prueba en este mismo proceso, `spawnSync` no la deja contestar. */
const verificarSinBloquear = (dist: string, env: NodeJS.ProcessEnv = {}) =>
  new Promise<{ status: number | null; stderr: string }>((listo) => {
    const proceso = spawn(process.execPath, ['scripts/verificar.ts', dist], { env: { ...process.env, ...env } });
    let stderr = '';
    proceso.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));
    proceso.stdout.resume();
    proceso.on('close', (status) => listo({ status, stderr }));
  });
const carpetaTemporal = () => {
  const c = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
  carpetas.push(c);
  return c;
};
/** Una API de prueba que sirve este tramo (el resto no hace falta: verificar solo pide el tramo). */
const apiConTramo = async (tramo: Tramo) => {
  const carpeta = carpetaTemporal();
  writeFileSync(join(carpeta, 'tramo.json'), JSON.stringify(tramo));
  const api = await levantarApiDePrueba({ puerto: 0, carpeta });
  apis.push(api);
  return api;
};
const tramoDelFixture = (): Tramo => JSON.parse(readFileSync('tests/fixtures/api/tramo.json', 'utf8')) as Tramo;
/** Un armado mínimo: las páginas que se le pasen, con su texto adentro. */
const armado = (paginas: Record<string, string>) => {
  const dist = carpetaTemporal();
  mkdirSync(join(dist, '_astro'));
  for (const [ruta, texto] of Object.entries(paginas)) {
    mkdirSync(join(dist, ruta, '..'), { recursive: true });
    writeFileSync(join(dist, ruta), `<!doctype html><html lang="es-AR"><head><title>x</title></head><body><h1>x</h1><p>${texto}</p></body></html>`);
  }
  return dist;
};
const SEIS = ['carcarana', 'james-craik', 'franck', 'leones', 'san-francisco', 'totoras'];
const conEstaciones = (slugs: string[]) => Object.fromEntries(slugs.map((s) => [`peajes/${s}/index.html`, s]));

// `node scripts/verificar.ts <carpeta>` (lo usa pnpm verificar:api con dist-api). Revisión de W3: con la carpeta mal
// escrita moría con un ENOENT de readdirSync, que no dice qué hacer.
// Cada test lanza `node scripts/verificar.ts`: con la máquina cargada, 5 s no alcanzan (revisión de C1).
describe('scripts/verificar.ts', { timeout: 30_000 }, () => {
  it('una carpeta que no existe lo dice en criollo y sale con 1', () => {
    const r = verificar('dist-que-no-existe');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no existe la carpeta dist-que-no-existe/');
    expect(r.stderr).not.toContain('ENOENT');
  });

  // Chequeo 18 (W4, spec del gestor de contenidos §8.7): en modo API, ninguna página publicada le pide nada al
  // servidor del sistema; las fotos salen optimizadas del armado. Un armado mínimo: falla por muchas cosas más, acá
  // se mira solo este fallo.
  it('en modo API, una página que apunta al dominio de la API no pasa', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    const foto = 'http://127.0.0.1:4329/media/portadas/ruta.jpg';
    writeFileSync(join(dist, 'index.html'), `<!doctype html><html lang="es-AR"><head><title>x</title></head><body><h1>x</h1><img src="${foto}" alt="Ruta"><p>127.0.0.1 en el texto no cuenta</p></body></html>`);
    const conApi = verificar(dist, { FUENTE_DATOS: 'api', API_URL: 'http://127.0.0.1:4329', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(conApi.status).toBe(1);
    expect(conApi.stderr).toContain(`- index.html: apunta al servidor del sistema (127.0.0.1:4329) → ${foto}`);
    expect(conApi.stderr.match(/apunta al servidor del sistema/g)).toHaveLength(1);
    // Sin modo API no hay dominio de la API que buscar.
    const local = verificar(dist, { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(local.stderr).not.toContain('apunta al servidor del sistema');
  });

  // Revisión de W4, vuelta 1: la API y el sitio con el mismo nombre de host (localhost:8000 y localhost:4321, sin
  // PUBLIC_SITE_URL). Antes se buscaba «localhost» como texto y caían el canonical y el og.png de todas las páginas.
  // Además, una foto de otro dominio (Astro no la optimiza y deja su dirección) se marca como imagen de afuera.
  it('en modo API, compara host con puerto y marca las imágenes de afuera del sitio', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    writeFileSync(
      join(dist, 'index.html'),
      '<!doctype html><html lang="es-AR"><head><title>x</title><link rel="canonical" href="http://localhost:4321/">' +
        '<meta property="og:image" content="http://localhost:4321/og.png"></head><body><h1>x</h1>' +
        '<img src="http://localhost:8000/media/a.jpg" alt="A"><img src="https://otro.test/foto.jpg" alt="B">' +
        '<a href="http://127.0.0.10:8000/x">c</a></body></html>',
    );
    const r = verificar(dist, { FUENTE_DATOS: 'api', API_URL: 'http://localhost:8000', PUBLIC_SITE_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr.match(/apunta al servidor del sistema/g)).toHaveLength(1);
    expect(r.stderr).toContain('- index.html: apunta al servidor del sistema (localhost:8000) → http://localhost:8000/media/a.jpg');
    // La foto del sistema ya se dijo arriba: no se repite como imagen de afuera.
    expect(r.stderr.match(/pide una imagen de afuera del sitio/g)).toHaveLength(1);
    expect(r.stderr).toContain('- index.html: pide una imagen de afuera del sitio (otro.test) → https://otro.test/foto.jpg');
    expect(r.stderr).not.toContain('localhost:4321/og.png');
  });

  // Revisión de C1: una foto del servidor del sistema que está solo en el JSON-LD no es un atributo, así que el
  // chequeo de referencias al servidor no la ve. El de imágenes de afuera la descartaba por host («ya se dijo») y no
  // la decía nadie: ahora descarta por valor solo lo que ya se dijo.
  it('en modo API, la foto del JSON-LD que apunta al servidor del sistema no pasa', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    const articulo = { '@context': 'https://schema.org', '@type': 'Article', image: 'http://localhost:8000/media/b.jpg' };
    writeFileSync(
      join(dist, 'index.html'),
      '<!doctype html><html lang="es-AR"><head><title>x</title><link rel="canonical" href="http://localhost:4321/">' +
        `<script type="application/ld+json">${JSON.stringify(articulo)}</script></head><body><h1>x</h1>` +
        '<img src="http://localhost:8000/media/a.jpg" alt="A"></body></html>',
    );
    const r = verificar(dist, { FUENTE_DATOS: 'api', API_URL: 'http://localhost:8000', PUBLIC_SITE_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('- index.html: pide una imagen de afuera del sitio (localhost:8000) → http://localhost:8000/media/b.jpg');
    // La del <img> ya se dijo como del servidor del sistema: no se repite.
    expect(r.stderr.match(/apunta al servidor del sistema/g)).toHaveLength(1);
    expect(r.stderr.match(/pide una imagen de afuera del sitio/g)).toHaveLength(1);
  });

  // Revisión de W4, vuelta 1: html-validate busca su configuración desde la carpeta de cada página hacia arriba. Con el
  // armado fuera del repo no la encontraba: validaba sin reglas y se caía con las directivas que el sitio usa
  // (`html-validate-disable-block`). Con la configuración del repo pasada a mano, valida igual en cualquier carpeta.
  it('html-validate usa la configuración del repo aunque el armado esté en otra carpeta', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    writeFileSync(
      join(dist, 'index.html'),
      '<!doctype html><html lang="es-AR"><head><title>x</title></head><body><h1>x</h1>' +
        '<!-- [html-validate-disable-block no-redundant-role: prueba] --><table role="table"><tbody><tr><td>a</td></tr></tbody></table>' +
        '<a href="tel:08004447777">0800 444 7777</a></body></html>',
    );
    const r = verificar(dist, { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.stderr).not.toContain('TypeError');
    expect(r.status).toBe(1);
    // Una regla que sale de la configuración del repo (recommended) y no de un validador sin reglas.
    expect(r.stderr).toMatch(/- index\.html: HTML tel-non-breaking/);
  });

  // Chequeo 19 (pedido del controlador, 27/11/2026): en modo API, el cuerpo de cada novedad solo trae etiquetas del
  // repertorio del editor. La web es la última barrera si el validador del sistema deja pasar algo.
  it('en modo API, el cuerpo de una novedad con etiquetas fuera del repertorio no pasa', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    mkdirSync(join(dist, 'novedades', 'con-tabla'), { recursive: true });
    mkdirSync(join(dist, 'novedades', 'sin-cuerpo'), { recursive: true });
    const nota = (cuerpo: string) =>
      `<!doctype html><html lang="es-AR"><head><title>x</title></head><body><article><header><h1>x</h1></header>${cuerpo}</article></body></html>`;
    writeFileSync(join(dist, 'index.html'), nota('<div class="prose-covicen"><table><tr><td>la home no es una novedad</td></tr></table></div>'));
    writeFileSync(join(dist, 'novedades', 'index.html'), nota('<ul><li>listado</li></ul>'));
    writeFileSync(join(dist, 'novedades', 'con-tabla', 'index.html'), nota('<div class="prose-covicen"><p>a</p><table><tbody><tr><td>b</td></tr></tbody></table><p><img src="/x.jpg" alt=""></p></div>'));
    writeFileSync(join(dist, 'novedades', 'sin-cuerpo', 'index.html'), nota('<p>sin el contenedor del cuerpo</p>'));
    const conApi = verificar(dist, { FUENTE_DATOS: 'api', API_URL: 'http://127.0.0.1:4329', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(conApi.status).toBe(1);
    const repertorio = 'p, h2, h3, ul, ol, li, strong, em, a, br';
    expect(conApi.stderr).toContain(`- novedades/con-tabla/index.html: el cuerpo de la novedad trae <table>, que no está en el repertorio del editor (${repertorio})`);
    expect(conApi.stderr).toContain(`- novedades/con-tabla/index.html: el cuerpo de la novedad trae <img>, que no está en el repertorio del editor (${repertorio})`);
    expect(conApi.stderr).toContain('- novedades/sin-cuerpo/index.html: no se encuentra el cuerpo de la novedad (.prose-covicen) para revisar sus etiquetas');
    // Solo las páginas de novedad (ni la home ni el listado), y una vez por etiqueta: table, tbody, tr, td, img.
    expect(conApi.stderr.match(/no está en el repertorio del editor/g)).toHaveLength(5);
    expect(conApi.stderr).not.toMatch(/- (index\.html|novedades\/index\.html): (el cuerpo|no se encuentra el cuerpo)/);
    // En modo local los cuerpos son los .md del repo: este chequeo no corre.
    const local = verificar(dist, { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(local.stderr).not.toContain('repertorio del editor');
    expect(local.stderr).not.toContain('no se encuentra el cuerpo');
  });
});

// Bug #1 (spec §5.3 y §8): los controles del armado tenían escritos el 679 y las seis estaciones. Si el panel cambiaba
// el largo del tramo o sumaba una estación, el armado se frenaba con un dato válido (o dejaba pasar una estación sin
// página). Ahora leen el tramo del mismo lugar que el armado: el archivo del repo en modo local, la API en modo API.
describe('scripts/verificar.ts lee el tramo del armado', { timeout: 30_000 }, () => {
  it('con un tramo de 700,5 km, una portada que dice 679 no pasa; El tramo con 701 sí', async () => {
    const api = await apiConTramo({ ...tramoDelFixture(), km: 700.5 });
    // «17012» no cuenta: el número va como palabra entera.
    const dist = armado({ 'index.html': 'Covicen cuida 679 km, y 17012 no es el largo.', 'el-tramo/index.html': '701 km entre Santa Fe y Córdoba.' });
    const r = await verificarSinBloquear(dist, { FUENTE_DATOS: 'api', API_URL: api.url, PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('- index.html: falta la longitud del tramo (701 km)');
    expect(r.stderr).not.toContain('el-tramo/index.html: falta la longitud');
    expect(r.stderr).not.toContain('679 km)');
  });

  it('una estación del tramo sin su página /peajes/<slug>/ no pasa, aunque no sea una de las seis de hoy', async () => {
    const fixture = tramoDelFixture();
    const nueva = { ...fixture.cabinas[0]!, slug: 'villa-maria', nombre: 'Villa María' };
    const api = await apiConTramo({ ...fixture, cabinas: [...fixture.cabinas, nueva] });
    const dist = armado({ 'index.html': '679 km', ...conEstaciones(SEIS) });
    const r = await verificarSinBloquear(dist, { FUENTE_DATOS: 'api', API_URL: api.url, PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('- falta la página /peajes/villa-maria/');
    expect(r.stderr.match(/falta la página \/peajes\//g)).toHaveLength(1);
  });

  it('una estación que el tramo ya no tiene no se exige', async () => {
    const fixture = tramoDelFixture();
    const api = await apiConTramo({ ...fixture, cabinas: fixture.cabinas.filter((c) => c.slug !== 'totoras') });
    const dist = armado({ 'index.html': '679 km', ...conEstaciones(SEIS.filter((s) => s !== 'totoras')) });
    const r = await verificarSinBloquear(dist, { FUENTE_DATOS: 'api', API_URL: api.url, PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.stderr).not.toContain('falta la página /peajes/');
  });

  it('el armado de hoy (modo local, src/content/tramo.json) pasa los dos controles', () => {
    const dist = armado({ 'index.html': 'Covicen opera y conserva los 679 km', 'el-tramo/index.html': '679 km entre Santa Fe y Córdoba', ...conEstaciones(SEIS) });
    const r = verificar(dist, { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.stderr).not.toContain('falta la longitud');
    expect(r.stderr).not.toContain('falta la página /peajes/');
    expect(r.stderr).not.toContain('no se pudo leer el tramo');
  });

  it('sin el tramo, lo dice y no inventa: no controla el largo ni las estaciones con números viejos', async () => {
    const api = await apiConTramo(tramoDelFixture());
    await api.cerrar();
    const dist = armado({ 'index.html': 'sin número' });
    const r = await verificarSinBloquear(dist, { FUENTE_DATOS: 'api', API_URL: api.url, PUBLIC_SITIO_COMPLETO: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('- no se pudo leer el tramo del armado');
    expect(r.stderr).not.toContain('falta la longitud');
    expect(r.stderr).not.toContain('falta la página /peajes/');
  });
});

// S5 (30/11/2026): el 681 (y el resto de las reglas de textos) se buscan en el HTML crudo, y el mapa escribe ahí sus
// coordenadas y números que salen de cuentas sobre ellas. Una ciudad o una estación que el panel ubique en 681, o que dé
// 681 después de la cuenta de un rótulo, frenaba el armado sin que el panel pudiera verlo. Ahora esas reglas no miran
// la geometría ni los datos del dibujo, y siguen mirando todo lo que se lee.
describe('scripts/verificar.ts: el 681 no mira el dibujo del mapa', { timeout: 30_000 }, () => {
  const EL_681 = `contiene ${NUMERO_681}`;
  const LOCAL = { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' };
  /** Verifica y se asegura de que llegó a la lista de fallos: un verificar que se cae antes no prueba nada. */
  const verificarHastaElFinal = (dist: string) => {
    const r = verificar(dist, LOCAL);
    expect(r.stderr).toMatch(/\d+ fallo\(s\):/);
    return r;
  };
  /** El tramo de hoy con estas ciudades (y sus estaciones, si lo son) movidas en el mapa. */
  const movido = async (lugares: Record<string, { x: number; y: number }>): Promise<Tramo> => {
    const t = await fuenteLocalJson.tramo();
    const mover = <T extends { slug: string; mapa: { x: number; y: number } }>(c: T): T => (lugares[c.slug] ? { ...c, mapa: lugares[c.slug]! } : c);
    return { ...t, ciudades: t.ciudades.map(mover), cabinas: t.cabinas.map(mover) };
  };
  const mapa = async (tramo: Tramo) => (await AstroContainer.create()).renderToString(MapaTramo, { props: { tramo, conEstado: true } });

  it('una ciudad y una estación en x = 681, y un rótulo que da 681 después de la cuenta, no frenan', async () => {
    // Carcarañá (ciudad y estación) en x = 681; el empalme con la RN 19, en 683,5 (su cuadrado se dibuja en x − 2,5); y
    // Totoras en y = 699, con el rótulo de la estación 18 más arriba.
    const html = await mapa(await movido({ carcarana: { x: 681, y: 445 }, 'empalme-rn-19': { x: 683.5, y: 136 }, totoras: { x: 673, y: 699 } }));
    for (const dibujo of ['cx="681"', 'x="681"', 'y="681"']) expect(html, `el mapa no dibujó ${dibujo}`).toContain(dibujo);
    expect(html).toMatch(/data-red="[^"]*\b681\b/);
    const r = verificarHastaElFinal(armado({ 'index.html': 'Portada.', 'el-tramo/index.html': html }));
    expect(r.stderr).not.toContain(EL_681);
  });

  it('un 681 que se lee sigue frenando: rótulo y título del mapa, aria-label, texto visible y el contador', () => {
    const r = verificarHastaElFinal(
      armado({
        'index.html': 'Portada.',
        'rotulo/index.html': '<svg viewBox="0 0 10 10"><text x="1" y="2">Peaje del km 681</text></svg>',
        'titulo/index.html': '<svg viewBox="0 0 10 10"><title>Aviso en el km 681</title></svg>',
        'aria/index.html': '<a href="/" aria-label="Estación Carcarañá, RN 9 km 681, operativa"></a>',
        'visible/index.html': 'Son 681 km.',
        // scripts/contador.ts escribe el número del contador como texto: se sigue mirando.
        'contador/index.html': '<span data-contador="681">0</span>',
      }),
    );
    for (const pagina of ['rotulo', 'titulo', 'aria', 'visible', 'contador']) expect(r.stderr).toContain(`- ${pagina}/index.html: ${EL_681}`);
  });

  // W6 (30/11/2026): `\b681\b` frenaba el 681 adentro de un precio («$ 1.681,50»). Ahora frena el 681 solo.
  it('un 681 adentro de un número más grande no frena; el 681 solo, sí', () => {
    const pasan = { precio: '$ 1.681,50', miles: '16.681', centavos: '2.681,00', despues: '6810', antes: '1681' };
    const frenan = { pesos: '$681', decimales: '681,92 km', punto: 'Son 681.', palabra: 'los 681 kilómetros' };
    const r = verificarHastaElFinal(
      armado({ 'index.html': 'Portada.', ...Object.fromEntries(Object.entries({ ...pasan, ...frenan }).map(([p, t]) => [`${p}/index.html`, t])) }),
    );
    for (const p of Object.keys(pasan)) expect(r.stderr, p).not.toContain(`- ${p}/index.html: ${EL_681}`);
    for (const p of Object.keys(frenan)) expect(r.stderr, p).toContain(`- ${p}/index.html: ${EL_681}`);
  });

  // El sistema frena con lo que dice /reglas-de-publicacion.json: verificar tiene que fallar con ese mismo patrón.
  it('verificar falla con el patrón que se publica en las reglas', () => {
    const { frases } = reglasDePublicacion({ publicado, rutas: ['/'], apiHost: null, armadoEn: new Date(), avisosDeMuestra: [] });
    const publicada = frases.find((f) => f.patron.includes('681'))!;
    const r = verificarHastaElFinal(armado({ 'index.html': 'Portada.', 'visible/index.html': 'Son 681 km.' }));
    expect(r.stderr).toContain(`- visible/index.html: contiene /${publicada.patron}/${publicada.banderas}`);
  });
});
