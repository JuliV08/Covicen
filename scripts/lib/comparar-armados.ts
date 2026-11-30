// Las partes de scripts/comparar-armados.ts que no arman nada (bug #1, cierre; spec §10): qué se saca de cada página
// antes de comparar, qué se compara, cómo se muestran las diferencias y de dónde leyó cada armado. Las de arriba son
// puras; `compararArmados` y `fuenteEquivocada` leen dos carpetas ya armadas. Los tests las prueban sin armar.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { esquemaSello } from '../../src/lib/datos/esquemas.ts';

/** Lo que cambia en cada armado y no es un dato. Se vio armando dos veces en local el mismo código (30/11/2026, a las
 *  15:36 y a las 17:04) y comparando renglón por renglón: solo cambian la hora del pie («Última actualización:» con su
 *  `<time datetime>`) y la fecha de la hoja de impresión (`data-fecha` del `<body>`, que cambia de un día a otro). Se
 *  reemplazan esas dos, y solo ahí: cualquier otra fecha (la de una novedad, la vigencia del cuadro) es un dato y se
 *  compara. */
export const sinElSelloDelArmado = (html: string): string =>
  html
    .replace(/(Última actualización:<\/span>\s*<time datetime=")[^"]*("[^>]*>)[^<]*(<\/time>)/g, '$1(armado)$2(armado)$3')
    .replace(/(<body\b[^>]*\bdata-fecha=")[^"]*(")/g, '$1(armado)$2');

const FIJAS_ANTES = ['index.html', 'tarifas/index.html', 'el-tramo/index.html'];
// Medios de pago y Preguntas frecuentes, de la spec §10; Quiénes somos (el largo del tramo), Emergencias y Seguridad
// vial (las rutas) y Contacto (las estaciones operativas), de la revisión final (W7, M1).
const FIJAS_DESPUES = [
  'medios-de-pago/index.html',
  'preguntas-frecuentes/index.html',
  'quienes-somos/index.html',
  'emergencias/index.html',
  'seguridad-vial/index.html',
  'contacto/index.html',
];
const FIJAS = new Set([...FIJAS_ANTES, ...FIJAS_DESPUES]);
const ESTACION = /^peajes\/[^/]+\/index\.html$/;
// Las novedades quedan afuera: la web y el sistema tienen notas distintas hasta que el sistema las importe, y no son del
// tramo ni del tarifario. La portada sí se compara, aunque lleva las tres últimas notas.
const DE_NOVEDADES = /^novedades\//;

/** Todas las páginas de los dos armados menos las de novedades, en este orden: las de la spec §10 (la portada, Tarifas,
 *  El tramo, cada estación, Medios de pago y Preguntas frecuentes), las que sumó la revisión final (Quiénes somos,
 *  Emergencias, Seguridad vial y Contacto) y después las demás, por orden alfabético. Desde W7 el pie de todas las
 *  páginas dice las rutas y las provincias del tramo, así que todas dependen del tramo. Una página que está de un solo
 *  lado se compara igual, y la comparación dice de qué lado falta. Las fijas van siempre, aunque falten. */
export const paginasAComparar = (local: string[], api: string[]): string[] => {
  const todas = [...new Set([...local, ...api].map((p) => p.replace(/\\/g, '/')))].filter((p) => !DE_NOVEDADES.test(p)).sort();
  const estaciones = todas.filter((p) => ESTACION.test(p));
  const resto = todas.filter((p) => !ESTACION.test(p) && !FIJAS.has(p));
  return [...FIJAS_ANTES, ...estaciones, ...FIJAS_DESPUES, ...resto];
};

/** Los archivos que no son páginas y dependen del tramo: la imagen para redes lleva las rutas y el largo, y se rehace
 *  en cada armado (scripts/generar-og.ts). Se comparan byte a byte. */
export const ARCHIVOS_A_COMPARAR = ['og.png'];

export type Diferencia = { renglon: number; local: string[]; api: string[] };

/** La primera parte distinta de dos páginas, partidas en renglones después de cada `>`. Se saca lo que tienen igual al
 *  principio y al final; queda el tramo distinto, del que se muestran los primeros renglones de cada lado, cortados si
 *  son largos. `renglon` es el número (desde 1) del primer renglón distinto. Iguales: null. */
export const primerasDiferencias = (local: string, api: string, { maximo = 3, ancho = 200 } = {}): Diferencia | null => {
  if (local === api) return null;
  const a = local.split(/(?<=>)/);
  const b = api.split(/(?<=>)/);
  let inicio = 0;
  while (inicio < a.length && inicio < b.length && a[inicio] === b[inicio]) inicio++;
  let fin = 0;
  while (fin < a.length - inicio && fin < b.length - inicio && a[a.length - 1 - fin] === b[b.length - 1 - fin]) fin++;
  const mostrar = (xs: string[]) => xs.slice(inicio, xs.length - fin).slice(0, maximo).map((x) => (x.length > ancho ? `${x.slice(0, ancho)}…` : x));
  return { renglon: inicio + 1, local: mostrar(a), api: mostrar(b) };
};

const USO = 'Uso: pnpm comparar-armados -- --api <url> (por ejemplo, http://127.0.0.1:8000)';

/** `--api <url>` o `--api=<url>`, con o sin el `--` que pasa pnpm. La dirección va sin la barra final. */
export const argumentos = (argv: string[]): { api: string } => {
  const args = argv.filter((a) => a !== '--');
  const igual = args.find((a) => a.startsWith('--api='));
  const i = args.indexOf('--api');
  const api = igual ? igual.slice('--api='.length) : i >= 0 ? args[i + 1] : undefined;
  if (!api || !/^https?:\/\/\S+$/.test(api)) throw new Error(`comparar-armados: falta la dirección de la API. ${USO}`);
  return { api: api.replace(/\/+$/, '') };
};

const htmlsDe = (dist: string): string[] =>
  readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((a) => a.endsWith('.html'))
    .map((a) => relative(dist, join(dist, a)).replace(/\\/g, '/'));

/** De qué lado falta un archivo, o null si está en los dos. */
const faltaEn = (a: string, b: string): string | null =>
  existsSync(a) && existsSync(b) ? null : !existsSync(a) && !existsSync(b) ? 'los dos armados' : !existsSync(a) ? 'el armado local' : 'el armado con la API';

/** Compara dos armados ya hechos: las páginas de `paginasAComparar`, sin el sello del armado, y los archivos de
 *  `ARCHIVOS_A_COMPARAR`, byte a byte. Devuelve los renglones para mostrar (uno por archivo, más las primeras
 *  diferencias de cada página distinta), cuántos difieren y cuántos se compararon. */
export const compararArmados = (local: string, api: string): { renglones: string[]; distintas: number; total: number } => {
  const renglones: string[] = [];
  let distintas = 0;
  const paginas = paginasAComparar(htmlsDe(local), htmlsDe(api));
  for (const pagina of paginas) {
    const [a, b] = [join(local, pagina), join(api, pagina)];
    const falta = faltaEn(a, b);
    if (falta) {
      distintas++;
      renglones.push(`${pagina}: DIFIERE, falta en ${falta}`);
      continue;
    }
    const d = primerasDiferencias(sinElSelloDelArmado(readFileSync(a, 'utf8')), sinElSelloDelArmado(readFileSync(b, 'utf8')));
    if (!d) {
      renglones.push(`${pagina}: idénticas`);
      continue;
    }
    distintas++;
    renglones.push(`${pagina}: DIFIERE desde el renglón ${d.renglon} (renglones partidos en cada «>»)`);
    renglones.push(...(d.local.length ? d.local.map((r) => `  local: ${r}`) : ['  local: (nada)']));
    renglones.push(...(d.api.length ? d.api.map((r) => `  api:   ${r}`) : ['  api:   (nada)']));
  }
  for (const archivo of ARCHIVOS_A_COMPARAR) {
    const [a, b] = [join(local, archivo), join(api, archivo)];
    const falta = faltaEn(a, b);
    const iguales = !falta && readFileSync(a).equals(readFileSync(b));
    if (!iguales) distintas++;
    renglones.push(`${archivo}: ${falta ? `DIFIERE, falta en ${falta}` : iguales ? 'idénticas' : 'DIFIERE (los bytes no son los mismos)'}`);
  }
  return { renglones, distintas, total: paginas.length + ARCHIVOS_A_COMPARAR.length };
};

/** El sello del armado (publicado.json) dice de dónde leyó los datos (W7, M2 de la revisión final). Si FUENTE_DATOS=api
 *  no llegara al armado, los dos saldrían de los archivos del repo y darían «idénticas» sin haber probado nada. Devuelve
 *  qué está mal, o null si el armado leyó de donde tenía que leer. */
export const fuenteEquivocada = (carpeta: string, esperada: 'local' | 'api'): string | null => {
  const ruta = join(carpeta, 'publicado.json');
  if (!existsSync(ruta)) return `falta ${ruta}: no se sabe de dónde leyó los datos el armado`;
  let fuente: string;
  try {
    ({ fuente } = esquemaSello.parse(JSON.parse(readFileSync(ruta, 'utf8'))));
  } catch {
    return `${ruta} no se entiende: no se sabe de dónde leyó los datos el armado`;
  }
  if (fuente === esperada) return null;
  const consecuencia = esperada === 'api' ? ': el armado con la API no leyó de la API, y la comparación no probaría nada' : '';
  return `${ruta} dice fuente «${fuente}» y tendría que decir «${esperada}»${consecuencia}`;
};
