// pnpm verificar:api — arma la web en modo API contra la API de prueba (scripts/api-de-prueba.ts, con los fixtures de
// tests/fixtures/api) y la verifica: la misma compuerta que `pnpm verificar` (scripts/verificar.ts), más lo propio del
// modo API (las novedades salen de la API y no de los .md, y el sello trae sus versiones).
//
// Arma en dist-api/, NO en dist/: el workflow de Pages publica dist/, y si esto lo pisara, Pages publicaría el armado
// de prueba. dist-api/ está en .gitignore (`dist-*/`).
//
// La API de prueba vive en este mismo proceso y se baja siempre al terminar: cuando los pasos salen bien, cuando uno
// falla y ante Ctrl+C (o SIGTERM), que además corta el paso que esté corriendo. Si el proceso muere de golpe, el puerto
// se libera con él.
//
// El sitio se arma entero (PUBLIC_SITIO_COMPLETO=true): con la portada sola no habría novedades que verificar.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseHTML } from 'linkedom';
import sharp from 'sharp';
import { loadEnv } from 'vite';
import { esquemaPaginaNovedades, esquemaReglas, esquemaSello, type NovedadApi } from '../src/lib/datos/esquemas.ts';
import { baseDe, sitioDe } from '../src/lib/direcciones.ts';
import { levantarApiDePrueba, PUERTO_DE_PRUEBA } from './api-de-prueba.ts';
import { escapar } from './lib/reglas.ts';

/** La carpeta del armado en modo API (la usan también las tareas que siguen: W4 y C1). */
export const DIST_API = 'dist-api';

const enWindows = process.platform === 'win32';

/** Corta un paso y todo lo que haya lanzado. `kill` al paso mataría solo la shell y dejaría el armado corriendo
 *  huérfano: en Windows se baja el árbol con `taskkill /T`; en Linux y macOS, el grupo de procesos entero (el paso
 *  arranca como cabeza de su propio grupo: `detached` en `correr`), con el PID en negativo. */
export const cortar = (hijo: ChildProcess) => {
  if (hijo.exitCode !== null || hijo.signalCode !== null || hijo.pid === undefined) return;
  if (enWindows) {
    spawnSync('taskkill', ['/pid', String(hijo.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-hijo.pid, 'SIGTERM');
  } catch {
    // El grupo ya no existe: terminó entre la pregunta de arriba y el kill.
  }
};

/** Corre un comando en una shell, con la salida a la vista, y devuelve su código de salida (1 si lo cortó una señal).
 *  Fuera de Windows arranca en su propio grupo de procesos para que `cortar` lo baje entero; como deja de estar en el
 *  grupo de la terminal, un Ctrl+C no le llega directo: lo corta el manejador de `conApiDePrueba`. */
export const correr = (comando: string, env: NodeJS.ProcessEnv, hijos: Set<ChildProcess>) =>
  new Promise<number>((listo, fallo) => {
    const hijo = spawn(comando, { shell: true, stdio: 'inherit', env, detached: !enWindows });
    hijos.add(hijo);
    hijo.once('error', fallo);
    hijo.once('exit', (codigo) => {
      hijos.delete(hijo);
      listo(codigo ?? 1);
    });
  });

/** Levanta la API de prueba, corre los pasos en orden con FUENTE_DATOS=api, API_URL apuntando a ella y el sitio entero,
 *  y la baja al terminar, salga como salga. Devuelve el código del primer paso que falla, o 0. `alLevantar` recibe la
 *  dirección de la API apenas escucha. */
export async function conApiDePrueba(pasos: string[], { puerto = PUERTO_DE_PRUEBA, alLevantar = (_: string) => {} } = {}): Promise<number> {
  const api = await levantarApiDePrueba({ puerto }).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      throw new Error(`verificar:api: el puerto ${puerto} está ocupado. ¿Quedó levantada otra API de prueba (node scripts/api-de-prueba.ts)? Bajala y volvé a correr.`);
    }
    throw e;
  });
  const hijos = new Set<ChildProcess>();
  const alCortar = (senal: NodeJS.Signals) => {
    console.error(`\nverificar:api: cortado (${senal}). Bajo la API de prueba.`);
    for (const hijo of hijos) cortar(hijo);
    void api.cerrar().finally(() => process.exit(senal === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', alCortar);
  process.once('SIGTERM', alCortar);
  try {
    alLevantar(api.url);
    const env = { ...process.env, FUENTE_DATOS: 'api', API_URL: api.url, PUBLIC_SITIO_COMPLETO: 'true' };
    for (const paso of pasos) {
      console.log(`\nverificar:api > ${paso}`);
      const codigo = await correr(paso, env, hijos);
      if (codigo !== 0) return codigo;
    }
    return 0;
  } finally {
    process.off('SIGINT', alCortar);
    process.off('SIGTERM', alCortar);
    await api.cerrar();
  }
}

const leerJson = (ruta: string): unknown => JSON.parse(readFileSync(ruta, 'utf8'));

/** El bloque JSON-LD de tipo Article de una página, o undefined. */
const articuloDe = (documento: Document): Record<string, unknown> | undefined =>
  [...documento.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => JSON.parse(s.textContent ?? 'null') as Record<string, unknown> | null)
    .find((b) => b?.['@type'] === 'Article') ?? undefined;

/** La foto de portada en el armado (W4, spec §7.4 y §8.7), para una novedad con foto y una sin foto:
 *  - en la nota, encabezado → foto → cuerpo, sin texto adentro de la foto (nunca texto sobre la foto: spec §4), servida
 *    desde /_astro/ (optimizada al armar, no desde la API) y con el alt que mandó la API;
 *  - al compartir, la foto recortada: un .jpg de 1200×630 del armado, con la dirección absoluta del sitio; el Article
 *    lleva la misma; la novedad sin foto, la imagen de siempre (og.png) y ninguna foto en la página;
 *  - la tarjeta del listado lleva la foto con al menos dos variantes, todas en el armado. */
async function chequeosDeLaFoto(dist: string, n: NovedadApi, listado: Document | null, sitio: string, base: string): Promise<string[]> {
  const fallos: string[] = [];
  const fallo = (m: string) => fallos.push(m);
  const { slug, portada } = n;
  const enElArmado = (ruta: string) => ruta.startsWith(base) && existsSync(join(dist, ruta.slice(base.length)));
  const { document } = parseHTML(readFileSync(join(dist, 'novedades', slug, 'index.html'), 'utf8'));
  const og = document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '';
  if (!portada) {
    if (document.querySelector('article figure, article img')) fallo(`la novedad ${slug} no tiene foto y su página muestra una`);
    const deSiempre = `${sitio}${base}og.png`;
    if (og !== deSiempre) fallo(`la novedad ${slug} no tiene foto y se comparte con ${og}: tiene que ser la imagen de siempre (${deSiempre})`);
    return fallos;
  }

  const header = document.querySelector('article > header');
  const figura = header?.nextElementSibling?.tagName === 'FIGURE' ? header.nextElementSibling : null;
  if (!figura || !figura.nextElementSibling?.classList.contains('prose-covicen')) {
    fallo(`la novedad ${slug} tiene foto y su página no la muestra entre el encabezado y el cuerpo`);
  } else {
    const texto = (figura.textContent ?? '').trim();
    if (texto) fallo(`la foto de la novedad ${slug} tiene texto adentro («${texto}»): nunca texto sobre la foto`);
    const img = figura.querySelector('img');
    const src = img?.getAttribute('src') ?? '';
    if (!src.startsWith(`${base}_astro/`)) fallo(`la foto de la novedad ${slug} no salió optimizada en ${base}_astro/: ${src}`);
    else if (!enElArmado(src)) fallo(`la foto de la novedad ${slug} apunta a ${src}, que no está en el armado`);
    if (img?.getAttribute('alt') !== portada.alt) fallo(`la foto de la novedad ${slug} no tiene el texto alternativo que mandó la API`);
  }

  const prefijo = `${sitio}${base}_astro/`;
  if (!og.startsWith(prefijo) || !og.endsWith('.jpg')) {
    fallo(`el og:image de ${slug} tiene que ser su foto recortada (un .jpg en ${prefijo}), y es ${og}`);
  } else if (!enElArmado(og.slice(sitio.length))) {
    fallo(`el og:image de ${slug} apunta a ${og}, que no está en el armado`);
  } else {
    const { width, height } = await sharp(join(dist, og.slice(`${sitio}${base}`.length))).metadata();
    if (width !== 1200 || height !== 630) fallo(`el og:image de ${slug} mide ${width}×${height}, y tiene que medir 1200×630`);
  }
  if (articuloDe(document)?.image !== og) fallo(`el Article de ${slug} no lleva la misma imagen que se comparte (${og})`);

  const enLaTarjeta = listado?.querySelector(`a[href$="/novedades/${slug}/"]`)?.querySelector('img');
  if (!enLaTarjeta) {
    fallo(`la tarjeta de ${slug} en /novedades/ no lleva la foto`);
  } else {
    const variantes = (enLaTarjeta.getAttribute('srcset') ?? '').split(',').map((v) => v.trim().split(/\s+/)[0]!).filter(Boolean);
    for (const v of variantes) if (!enElArmado(v)) fallo(`la tarjeta de ${slug} en /novedades/ pide ${v}, que no está en el armado`);
    if (variantes.length < 2) {
      fallo(`la tarjeta de ${slug} en /novedades/ tiene ${variantes.length} variante${variantes.length === 1 ? '' : 's'} de la foto: hacen falta al menos 2 para que el navegador elija según la pantalla`);
    }
  }
  return fallos;
}

/** Las comillas tipográficas que el procesador de Markdown pone en el texto, pasadas a las rectas que escribió el sistema. */
const comillasRectas = (texto: string) => texto.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

/** El HTML que traiga el cuerpo de una novedad, en su nota armada (spec §9: «la web no convierte en elementos un HTML
 *  inyectado»). El sistema no deja guardarlo; esto prueba la segunda defensa de la web (`neutralizarHtml`, en
 *  src/lib/datos/fuentes/novedades-api.ts) sobre la página que sale, con un parser y no buscando texto en el HTML:
 *  dentro del <article>, ningún <script> ni atributo `on…`, y cada etiqueta que trae el cuerpo se lee como texto. */
export const chequeosDelHtmlInyectado = (html: string, { slug, cuerpo }: Pick<NovedadApi, 'slug' | 'cuerpo'>): string[] => {
  const articulo = parseHTML(html).document.querySelector('article');
  if (!articulo) return [`la página de la novedad ${slug} no tiene <article>`];
  const fallos: string[] = [];
  const scripts = articulo.querySelectorAll('script').length;
  if (scripts > 0) fallos.push(`la nota ${slug} tiene ${scripts} <script> dentro del artículo`);
  for (const elemento of articulo.querySelectorAll('*')) {
    for (const atributo of elemento.getAttributeNames().filter((a) => /^on/i.test(a))) {
      fallos.push(`la nota ${slug} tiene el atributo ${atributo} en un <${elemento.tagName.toLowerCase()}> dentro del artículo`);
    }
  }
  const texto = comillasRectas(articulo.textContent ?? '');
  for (const etiqueta of new Set(cuerpo.match(/<\/?[a-z][^<>]*>/gi) ?? [])) {
    if (!texto.includes(etiqueta)) fallos.push(`el cuerpo de ${slug} trae ${etiqueta} y la nota no lo muestra como texto`);
  }
  return fallos;
};

/** Lo propio del modo API sobre un armado ya verificado. Devuelve los fallos (vacío si está todo bien):
 *  - cada novedad de la API tiene su página, y ninguna de los .md del repo que la API no trae (el loader reemplazó al
 *    `glob`, no se sumó);
 *  - el sello dice `fuente: api` y trae, para cada novedad, la versión que mandó la API, ni una más;
 *  - las reglas traen el dominio de la API (lo que ninguna página puede nombrar);
 *  - el HTML que traiga un cuerpo sale como texto, no como elementos (`chequeosDelHtmlInyectado`);
 *  - la foto de portada, en la nota, al compartir y en la tarjeta (`chequeosDeLaFoto`). `sitio` y `base` son los del
 *    armado (PUBLIC_SITE_URL y PUBLIC_BASE_PATH). */
export const chequeosDelModoApi = async (
  dist: string,
  {
    apiHost,
    sitio,
    base = '/',
    fixture = 'tests/fixtures/api/novedades.json',
    mdLocales = 'src/content/novedades',
  }: { apiHost: string; sitio: string; base?: string; fixture?: string; mdLocales?: string },
): Promise<string[]> => {
  const fallos: string[] = [];
  const fallo = (m: string) => fallos.push(m);
  const novedades = esquemaPaginaNovedades.parse(leerJson(fixture)).results;
  const slugs = new Set(novedades.map((n) => n.slug));
  for (const { slug } of novedades) {
    if (!existsSync(join(dist, 'novedades', slug, 'index.html'))) fallo(`falta la página de la novedad ${slug}, que manda la API`);
  }
  const locales = readdirSync(mdLocales).filter((a) => a.endsWith('.md')).map((a) => a.slice(0, -'.md'.length));
  for (const slug of locales.filter((s) => !slugs.has(s))) {
    if (existsSync(join(dist, 'novedades', slug, 'index.html'))) fallo(`la novedad ${slug} es de los .md del repo y la API no la trae: el armado no leyó la API`);
  }

  const rutaSello = join(dist, 'publicado.json');
  if (!existsSync(rutaSello)) {
    fallo(`falta ${rutaSello}`);
  } else {
    const sello = esquemaSello.parse(leerJson(rutaSello));
    if (sello.fuente !== 'api') fallo(`el sello dice fuente «${sello.fuente}», tiene que decir «api»`);
    const esperadas = Object.fromEntries(novedades.map((n) => [n.slug, n.version]));
    const enElSello = sello.colecciones.novedades ?? {};
    const distintas = [...new Set([...Object.keys(esperadas), ...Object.keys(enElSello)])].filter((s) => esperadas[s] !== enElSello[s]);
    for (const s of distintas) fallo(`el sello dice que ${s} está en la versión ${enElSello[s] ?? '(ninguna)'} y la API mandó ${esperadas[s] ?? '(ninguna)'}`);
  }

  const rutaReglas = join(dist, 'reglas-de-publicacion.json');
  if (!existsSync(rutaReglas)) {
    fallo(`falta ${rutaReglas}`);
  } else {
    const reglas = esquemaReglas.parse(leerJson(rutaReglas));
    if (!reglas.frases.some((f) => f.patron === escapar(apiHost))) fallo(`las reglas no traen el dominio de la API (${apiHost})`);
  }

  const rutaListado = join(dist, 'novedades', 'index.html');
  const listado = existsSync(rutaListado) ? parseHTML(readFileSync(rutaListado, 'utf8')).document : null;
  for (const n of novedades) {
    const pagina = join(dist, 'novedades', n.slug, 'index.html');
    if (!existsSync(pagina)) continue; // La que falta ya se dijo arriba.
    fallos.push(...chequeosDelHtmlInyectado(readFileSync(pagina, 'utf8'), n));
    fallos.push(...(await chequeosDeLaFoto(dist, n, listado, sitio, base)));
  }
  return fallos;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // El sitio y la base del armado, con la regla de src/lib/direcciones.ts (la misma que usa el armado).
  const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');
  const sitio = sitioDe(env.PUBLIC_SITE_URL);
  const base = baseDe(env.PUBLIC_BASE_PATH);
  let apiHost = '';
  const codigo = await conApiDePrueba([`pnpm build --outDir ${DIST_API}`, `node scripts/verificar.ts ${DIST_API}`], {
    alLevantar: (url) => {
      apiHost = new URL(url).hostname;
      console.log(`verificar:api: API de prueba en ${url}, armado en ${DIST_API}/`);
    },
  });
  if (codigo !== 0) {
    console.error(`\nverificar:api: un paso salió con el código ${codigo}. La API de prueba ya está abajo.`);
    process.exit(codigo);
  }
  const fallos = await chequeosDelModoApi(DIST_API, { apiHost, sitio, base });
  if (fallos.length) {
    console.error(`\nverificar:api: ${fallos.length} fallo(s) del modo API:\n- ${fallos.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`\nverificar:api OK: ${DIST_API}/ armado con la API de prueba y verificado.`);
}
