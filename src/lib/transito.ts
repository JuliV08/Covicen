// El tránsito del mapa: autos y camiones chicos que van y vienen por las rutas. Decorado, sin dependencias y sin DOM:
// scripts/mapa.ts lo dibuja. Cada mano es un carril; en cada uno todos van a la misma velocidad y bajan igual cerca de
// un peaje, así que nunca se alcanzan ni se pisan.
import { posicionEn, puntosDe, recorrido, type Muestra, type Punto, type Red } from '@/lib/red';

export type Carril = { muestras: Muestra[]; largo: number; lado: number; /** Los peajes que cobran, a qué distancia del arranque y qué barrera (0 o 1) les toca. */ peajes: Array<{ slug: string; d: number }>; mano: 0 | 1 };
export type Vehiculo = { carril: Carril; d: number; clase: number };

const SEPARACION = 92;
const VELOCIDAD = 24;
/** Cuánto antes del peaje se abre la barrera, y cuánto después se cierra. */
const ABRE = 36, CIERRA = 16;

export const carrilesDe = (red: Red, peajes: Array<{ slug: string } & Punto>): Carril[] =>
  red.trazados.flatMap((t) => ([0, 1] as const).map((mano) => {
    const muestras = recorrido(puntosDe(red, mano ? [...t.ciudades].reverse() : t.ciudades));
    const enCarril = peajes.filter((p) => t.ciudades.includes(p.slug)).map((p) => ({
      slug: p.slug,
      d: muestras.reduce((m, x) => (Math.hypot(x.x - p.x, x.y - p.y) < Math.hypot(m.x - p.x, m.y - p.y) ? x : m)).d,
    }));
    return { muestras, largo: muestras[muestras.length - 1]!.d, lado: t.lado ?? 3, peajes: enCarril, mano };
  }));

/** Los vehículos, repartidos a lo largo de cada carril (nunca justo en el mismo lugar que los de enfrente). */
export const flotaDe = (carriles: Carril[]): Vehiculo[] =>
  carriles.flatMap((carril, c) => {
    const cuantos = Math.max(1, Math.round(carril.largo / SEPARACION));
    return Array.from({ length: cuantos }, (_, i) => ({ carril, d: ((i + 0.3 + (c % 3) * 0.22) / cuantos) * carril.largo, clase: (i * 2 + c) % 5 }));
  });

export const avanzar = (v: Vehiculo, segundos: number): void => {
  const cerca = Math.min(1, ...v.carril.peajes.map((p) => Math.abs(p.d - v.d) / 46));
  v.d = (v.d + VELOCIDAD * (0.4 + 0.6 * cerca) * segundos) % v.carril.largo;
};

/** Dónde se dibuja, con su lado del camino. En las puntas de la ruta aparece y se va de a poco. */
export const lugarDe = (v: Vehiculo): { x: number; y: number; angulo: number; opacidad: number } => {
  const m = posicionEn(v.carril.muestras, v.d);
  const a = (m.angulo * Math.PI) / 180;
  return {
    x: m.x - Math.sin(a) * v.carril.lado, y: m.y + Math.cos(a) * v.carril.lado, angulo: m.angulo,
    opacidad: Math.max(0, Math.min(1, v.d / 16, (v.carril.largo - v.d) / 16)),
  };
};

/** Las barreras que tienen que estar arriba: «slug:mano». */
export const barrerasAbiertas = (flota: Vehiculo[]): Set<string> =>
  new Set(flota.flatMap((v) => v.carril.peajes.filter((p) => p.d - v.d < ABRE && v.d - p.d < CIERRA).map((p) => `${p.slug}:${v.carril.mano}`)));
