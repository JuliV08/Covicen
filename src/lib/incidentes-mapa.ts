// Qué íconos de incidentes van en el mapa y dónde (spec 2026-12-22-incidentes-en-el-mapa). Sin DOM, y solo `import type`
// de esquemas.ts: corre en el navegador.
import type { Incidente } from '@/lib/datos/esquemas';
import { puntoEnGeometria, type GeometriaKm, type Punto } from '@/lib/geometria-km';

/** Un ícono: el punto de la ruta, los avisos que junta y lo que muestra (la gravedad más alta y el tipo de ese aviso). */
export type GrupoIncidentes = { punto: Punto; severidad: Incidente['severidad']; tipo: Incidente['tipo']; incidentes: Incidente[] };

/** Más cerca que esto, en unidades del dibujo, dos íconos se enciman. */
export const RADIO_GRUPO = 34;
const PESO: Record<Incidente['severidad'], number> = { info: 0, precaucion: 1, corte: 2 };

const medio = (puntos: Punto[]): Punto => ({
  x: Math.round(puntos.reduce((s, p) => s + p.x, 0) / puntos.length),
  y: Math.round(puntos.reduce((s, p) => s + p.y, 0) / puntos.length),
});

/** Junta los avisos que quedarían encimados, también si son de rutas distintas que se cruzan. No descarta ninguno por
 *  parecido: eso lo decide Operaciones en el panel. Los que no tienen km, o son de una ruta sin geometría, no van al mapa.
 *  Primero los más graves, así se ven arriba de los demás y el lector de pantalla los lee antes. */
export const agruparIncidentes = (incidentes: Incidente[], geo: GeometriaKm, radio = RADIO_GRUPO): GrupoIncidentes[] => {
  let grupos = incidentes.flatMap((i) => {
    if (i.km === null) return [];
    const punto = puntoEnGeometria(geo, i.ruta, i.kmHasta != null ? (i.km + i.kmHasta) / 2 : i.km);
    return punto ? [{ punto, partes: [{ i, punto }] }] : [];
  });
  // Junta de a dos, los más cercanos primero, hasta que no quede ningún par encimado.
  for (;;) {
    let par: [number, number] | null = null;
    let menor = radio;
    grupos.forEach((a, i) => grupos.forEach((b, j) => {
      const d = Math.hypot(a.punto.x - b.punto.x, a.punto.y - b.punto.y);
      if (j > i && d < menor) { menor = d; par = [i, j]; }
    }));
    if (!par) break;
    const [i, j] = par as [number, number];
    const partes = [...grupos[i]!.partes, ...grupos[j]!.partes];
    grupos = [...grupos.filter((_, k) => k !== i && k !== j), { punto: medio(partes.map((p) => p.punto)), partes }];
  }
  return grupos
    .map(({ punto, partes }) => {
      const orden = partes.map((p) => p.i).sort((a, b) => PESO[b.severidad] - PESO[a.severidad] || a.km! - b.km!);
      return { punto, severidad: orden[0]!.severidad, tipo: orden[0]!.tipo, incidentes: orden };
    })
    .sort((a, b) => PESO[b.severidad] - PESO[a.severidad] || a.punto.x - b.punto.x);
};
