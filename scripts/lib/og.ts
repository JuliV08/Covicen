// El pie de la imagen para redes (public/og.png, la que se ve al compartir un link). Hasta el 30/11/2026 decía «RN 9 ·
// RN 19 · RN 34 · 679 km» escrito en src/assets/marca/og.svg: si el panel cambiaba el largo o las rutas del tramo, la web
// se ponía al día y la imagen no (bug #1). Ahora el dibujo trae los lugares {rutas} y {km}, y scripts/generar-og.ts los
// llena con el tramo del armado (scripts/lib/datos-del-armado.ts).
import type { Tramo } from '../../src/lib/datos/esquemas.ts';
import { numero } from '../../src/lib/formato.ts';

const LUGARES = ['{rutas}', '{km}'] as const;

/** El dibujo con el pie lleno: las rutas separadas por « · » y el largo como lo escribe la web («679»). Un dibujo sin
 *  alguno de los lugares frena: la imagen saldría con un dato escrito a mano, o sin él. */
export const pieDeLaImagen = (svg: string, tramo: Tramo): string => {
  for (const lugar of LUGARES) {
    if (!svg.includes(lugar)) throw new Error(`src/assets/marca/og.svg no tiene el lugar ${lugar} para el dato del tramo (scripts/lib/og.ts)`);
  }
  return svg.replaceAll('{rutas}', tramo.rutas.map((r) => r.nombre).join(' · ')).replaceAll('{km}', numero(tramo.km));
};
