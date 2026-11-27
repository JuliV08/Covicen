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
import { esquemaPaginaNovedades, esquemaReglas, esquemaSello } from '../src/lib/datos/esquemas.ts';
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

/** Lo propio del modo API sobre un armado ya verificado. Devuelve los fallos (vacío si está todo bien):
 *  - cada novedad de la API tiene su página, y ninguna de los .md del repo que la API no trae (el loader reemplazó al
 *    `glob`, no se sumó);
 *  - el sello dice `fuente: api` y trae, para cada novedad, la versión que mandó la API, ni una más;
 *  - las reglas traen el dominio de la API (lo que ninguna página puede nombrar). */
export const chequeosDelModoApi = (
  dist: string,
  { apiHost, fixture = 'tests/fixtures/api/novedades.json', mdLocales = 'src/content/novedades' }: { apiHost: string; fixture?: string; mdLocales?: string },
): string[] => {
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
  return fallos;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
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
  const fallos = chequeosDelModoApi(DIST_API, { apiHost });
  if (fallos.length) {
    console.error(`\nverificar:api: ${fallos.length} fallo(s) del modo API:\n- ${fallos.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`\nverificar:api OK: ${DIST_API}/ armado con la API de prueba y verificado.`);
}
