// pnpm comparar-armados -- --api <url>: la prueba de punta a punta del bug #1 (spec §10). Con el sistema cargado por
// `importar_catalogo`, la web armada desde el sistema (FUENTE_DATOS=api) tiene que dar el mismo HTML que armada desde
// sus archivos (modo local). Se corre a mano, al cerrar el trabajo y otra vez el día del pase, contra la API de
// producción antes de que la web lea del sistema (docs/runbooks del sistema). No va en la CI: ver la spec §10.
//
// 1. arma en modo local, en .comparacion/local;
// 2. arma con FUENTE_DATOS=api y API_URL=<url>, en .comparacion/api;
// 3. compara las páginas de la spec §10 sin el sello del armado (scripts/lib/comparar-armados.ts) y dice «idénticas» o
//    las primeras diferencias de cada una. Termina con 1 si alguna difiere.
//
// Un armado por vez. Las dos carpetas quedan (.comparacion/ está en .gitignore) para mirar las diferencias con calma;
// cada corrida las vacía antes de armar, para que una página que ya no sale no quede de una corrida vieja.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argumentos, paginasAComparar, primerasDiferencias, sinElSelloDelArmado } from './lib/comparar-armados.ts';

const CARPETA = '.comparacion';

/** Corre un comando con la salida a la vista y devuelve su código de salida. */
const correr = (comando: string, env: NodeJS.ProcessEnv) =>
  new Promise<number>((listo, fallo) => {
    const hijo = spawn(comando, { shell: true, stdio: 'inherit', env });
    hijo.once('error', fallo);
    hijo.once('exit', (codigo) => listo(codigo ?? 1));
  });

const htmlsDe = (dist: string): string[] =>
  readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((a) => a.endsWith('.html'))
    .map((a) => relative(dist, join(dist, a)).replace(/\\/g, '/'));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let api: string;
  try {
    ({ api } = argumentos(process.argv.slice(2)));
  } catch (e) {
    console.error((e as Error).message);
    process.exit(2);
  }
  const local = join(CARPETA, 'local');
  const conApi = join(CARPETA, 'api');
  // El sitio entero en los dos: lo único que cambia entre los armados es de dónde salen los datos.
  const armados = [
    { nombre: 'local', carpeta: local, env: { FUENTE_DATOS: 'local', API_URL: '' } },
    { nombre: `con la API (${api})`, carpeta: conApi, env: { FUENTE_DATOS: 'api', API_URL: api } },
  ];
  for (const armado of armados) {
    console.log(`\ncomparar-armados: armo ${armado.nombre} en ${armado.carpeta}/`);
    rmSync(armado.carpeta, { recursive: true, force: true });
    const codigo = await correr(`pnpm build --outDir ${armado.carpeta}`, { ...process.env, ...armado.env, PUBLIC_SITIO_COMPLETO: 'true' });
    if (codigo !== 0) {
      console.error(`\ncomparar-armados: el armado ${armado.nombre} salió con el código ${codigo}. No se compara nada.`);
      process.exit(codigo);
    }
  }

  const paginas = paginasAComparar(htmlsDe(local), htmlsDe(conApi));
  let distintas = 0;
  console.log(`\ncomparar-armados: ${paginas.length} páginas (spec §10), sin la hora del armado\n`);
  for (const pagina of paginas) {
    const [a, b] = [join(local, pagina), join(conApi, pagina)];
    if (!existsSync(a) || !existsSync(b)) {
      distintas++;
      console.log(`${pagina}: DIFIERE, falta en ${!existsSync(a) && !existsSync(b) ? 'los dos armados' : !existsSync(a) ? 'el armado local' : 'el armado con la API'}`);
      continue;
    }
    const d = primerasDiferencias(sinElSelloDelArmado(readFileSync(a, 'utf8')), sinElSelloDelArmado(readFileSync(b, 'utf8')));
    if (!d) {
      console.log(`${pagina}: idénticas`);
      continue;
    }
    distintas++;
    console.log(`${pagina}: DIFIERE desde el renglón ${d.renglon} (renglones partidos en cada «>»)`);
    for (const r of d.local) console.log(`  local: ${r}`);
    if (d.local.length === 0) console.log('  local: (nada)');
    for (const r of d.api) console.log(`  api:   ${r}`);
    if (d.api.length === 0) console.log('  api:   (nada)');
  }
  console.log(distintas === 0 ? `\ncomparar-armados: las ${paginas.length} páginas, idénticas.` : `\ncomparar-armados: ${distintas} de ${paginas.length} páginas difieren.`);
  process.exit(distintas === 0 ? 0 : 1);
}
