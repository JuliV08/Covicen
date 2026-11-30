// Las partes puras de scripts/comparar-armados.ts (bug #1, cierre; spec §10): qué se saca de cada página antes de
// comparar, qué páginas se comparan y cómo se muestran las diferencias. Sin efectos: los tests las prueban solas.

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
const FIJAS_DESPUES = ['medios-de-pago/index.html', 'preguntas-frecuentes/index.html'];
const ESTACION = /^peajes\/[^/]+\/index\.html$/;

/** Las páginas de la spec §10, en este orden: la portada, Tarifas, El tramo, cada estación, Medios de pago y Preguntas
 *  frecuentes. Las estaciones son las de los dos armados juntos: una que está de un solo lado se compara igual, y la
 *  comparación dice de qué lado falta. Las fijas van siempre, aunque falten. */
export const paginasAComparar = (local: string[], api: string[]): string[] => {
  const estaciones = [...new Set([...local, ...api].map((p) => p.replace(/\\/g, '/')).filter((p) => ESTACION.test(p)))].sort();
  return [...FIJAS_ANTES, ...estaciones, ...FIJAS_DESPUES];
};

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
