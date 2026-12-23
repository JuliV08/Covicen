// La posición de un km sobre el dibujo del mapa, sin el esquema de datos: lo usan el build (lib/tramo.ts, puntoEnRuta)
// y el navegador (lib/estado-dom.ts, para ubicar los avisos que llegan en vivo). El build la serializa en el SVG
// (data-geometria-km) y el cliente la lee de ahí. Solo `import type`: un valor de esquemas.ts arrastraría Zod al bundle.
//
// Desde el 22/12/2026 cada nodo lleva su km. Antes los km se repartían parejo sobre todo el dibujo, que no está a escala,
// y un aviso se corría de 3 a 7 km respecto de las estaciones: podía salir del lado equivocado de un peaje.
import type { NombreRuta, Tramo } from '@/lib/datos/esquemas';

export type Punto = { x: number; y: number };
export type NodoKm = Punto & { km: number };
/** Por ruta: los nodos del trazado en el sentido de las progresivas, cada uno con su km. Una ruta sin km de inicio y de
 *  fin, o con menos de dos nodos ubicados, no está: sus avisos se leen en la lista, pero no van al mapa. */
export type GeometriaKm = Partial<Record<NombreRuta, NodoKm[]>>;

/** El km de cada nodo. Fijos: los dos extremos de la ruta y las estaciones, que tienen km propio. Los demás (una ciudad,
 *  un empalme) se reparten según el largo del dibujo entre los dos fijos que los rodean. */
const conKm = (puntos: Punto[], fijos: Array<number | null>): NodoKm[] => {
  const d = [0];
  for (let i = 1; i < puntos.length; i++) d.push(d[i - 1]! + Math.hypot(puntos[i]!.x - puntos[i - 1]!.x, puntos[i]!.y - puntos[i - 1]!.y));
  return puntos.map(({ x, y }, i) => {
    if (fijos[i] !== null) return { x, y, km: fijos[i]! };
    let a = i, b = i;
    while (fijos[a] === null) a--;
    while (fijos[b] === null) b++;
    const u = (d[i]! - d[a]!) / (d[b]! - d[a]! || 1);
    return { x, y, km: Math.round((fijos[a]! + (fijos[b]! - fijos[a]!) * u) * 100) / 100 };
  });
};

export const geometriaKm = (t: Tramo): GeometriaKm => {
  const coords = new Map(t.ciudades.map((c) => [c.slug, c.mapa]));
  const geo: GeometriaKm = {};
  for (const nombre of new Set(t.rutas.map((r) => r.nombre))) {
    const ruta = t.rutas.find((r) => r.nombre === nombre)!;
    const trazado = t.trazados.find((z) => z.ruta === nombre);
    if (!trazado || ruta.pkInicial === undefined || ruta.pkFinal === undefined || ruta.pkFinal <= ruta.pkInicial) continue;
    const nodos = trazado.ciudades.filter((s) => coords.has(s));
    if (nodos.length < 2) continue;
    const fijos: Array<number | null> = nodos.map(() => null);
    fijos[0] = ruta.pkInicial;
    fijos[nodos.length - 1] = ruta.pkFinal;
    // Una estación cuyo km no siga el orden del trazado (un dato mal cargado) no se toma: doblaría la ruta sobre sí misma.
    let ultimo = ruta.pkInicial;
    for (let i = 1; i < nodos.length - 1; i++) {
      const km = t.cabinas.find((c) => c.slug === nodos[i] && c.ruta === nombre)?.km ?? null;
      if (km === null || km <= ultimo || km >= ruta.pkFinal) continue;
      fijos[i] = ultimo = km;
    }
    geo[nombre] = conKm(nodos.map((s) => coords.get(s)!), fijos);
  }
  return geo;
};

/** Punto del dibujo para un km de una ruta. Fuera de rango, se pega al extremo. Es esquemático: el dibujo no está a escala. */
export const puntoEnGeometria = (geo: GeometriaKm, nombre: NombreRuta, km: number): Punto | null => {
  const nodos = geo[nombre];
  if (!nodos) return null;
  const i = Math.max(1, nodos.findIndex((n, j) => j > 0 && km <= n.km));
  const b = km > nodos[nodos.length - 1]!.km ? nodos[nodos.length - 1]! : nodos[i]!;
  const a = b === nodos[i] ? nodos[i - 1]! : b;
  const u = b.km === a.km ? 1 : Math.min(1, Math.max(0, (km - a.km) / (b.km - a.km)));
  return { x: Math.round(a.x + (b.x - a.x) * u), y: Math.round(a.y + (b.y - a.y) * u) };
};
