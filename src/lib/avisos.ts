import type { Aviso } from '@/lib/datos/esquemas';

/** Fecha de hoy en Argentina como YYYY-MM-DD (el build corre en UTC en GitHub Actions). */
export const hoyArgentina = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** Los avisos cuya vigencia incluye `hoy` (fechas ISO se comparan como texto). */
export const avisosVigentes = (avisos: Aviso[], hoy: string): Aviso[] =>
  avisos.filter((a) => (a.desde === undefined || a.desde <= hoy) && (a.hasta === undefined || a.hasta >= hoy));

/** La pantalla más ancha que la cinta de avisos tiene que llenar: un monitor ultra ancho (21:9) a escala normal. */
const PANTALLA_MAS_ANCHA = 3440;
/** Lo que ocupa un aviso en la cinta, estimado por lo bajo: 5,5 px por letra (Archivo a 14 px da unos 6,2) más 60 px
 *  fijos de marca de carril y aire. Por lo bajo a propósito: una copia de más no se nota; una de menos deja el hueco. */
const anchoDeUnAviso = (texto: string): number => texto.length * 5.5 + 60;
/** El grupo más angosto posible: la cinta sin avisos fijos, que se llena con un incidente corto de la traza. */
const GRUPO_MAS_ANGOSTO = 200;

/** Cuántas veces lleva la pista de la cinta los avisos fijos. El desfile corre media pista por vuelta y empalma sin
 *  salto, así que al final de cada vuelta queda a la vista la mitad de las copias: tiene que llenar la pantalla más
 *  ancha, o se ve un hueco y el texto reaparece de golpe (pasó el 06/12/2026, con el aviso del 140 solo). Siempre par;
 *  con avisos largos, dos, como fue siempre. Los incidentes que suma el navegador solo agrandan cada copia. */
export function copiasDeLaCinta(textos: string[]): number {
  const grupo = Math.max(GRUPO_MAS_ANGOSTO, textos.reduce((suma, t) => suma + anchoDeUnAviso(t), 0));
  return 2 * Math.ceil(PANTALLA_MAS_ANCHA / grupo);
}
