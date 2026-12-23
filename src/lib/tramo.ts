// Lo que el mapa y las tarjetas derivan del contrato: estado operativo, servicios y la posición de un km sobre el trazo.
import type { Cabina, NombreRuta, Tramo } from '@/lib/datos/esquemas';
import { cabinaOperativa } from '@/lib/datos/esquemas';
import { geometriaKm, puntoEnGeometria } from '@/lib/geometria-km';
import { conMinuscula, enumerar } from '@/lib/texto';

export type EstadoOperativo = { clave: 'operativa' | 'proxima'; etiqueta: string };

/** Verde (cobra hoy) o amarillo (cobra cuando Vialidad la habilite).
 *  La modalidad de cobro de las nuevas NO se anuncia: al 20/09/2026 no está definida («no está asegurado que sea de
 *  esa manera y no se sabe cómo va a ser»), y la web no publica lo que no está confirmado. El campo `freeFlow` sigue
 *  en el contrato porque el backend lo va a mandar igual: se apaga la UI, no se rompe el contrato. */
export const estadoCabina = (c: Cabina): EstadoOperativo =>
  cabinaOperativa(c) ? { clave: 'operativa', etiqueta: 'Operativa' } : { clave: 'proxima', etiqueta: 'Próxima' };

export const SERVICIOS = [
  ['areaDescanso', 'Área de descanso'],
  ['detencionSegura', 'Sector de detención segura'],
  ['gruaGratuita', 'Grúa y remolque gratuitos'],
  ['sanitarios', 'Sanitarios'],
  ['colocacionTelepase', 'Colocación de TelePASE'],
] as const;
export type ClaveServicio = (typeof SERVICIOS)[number][0];
type ItemServicio = { clave: ClaveServicio; etiqueta: string };

export const serviciosDeCabina = (c: Cabina): ItemServicio[] =>
  SERVICIOS.filter(([k]) => c.servicios?.[k] === true).map(([clave, etiqueta]) => ({ clave, etiqueta }));

/** Ítems de la leyenda: solo los servicios que alguna estación tiene (detención segura hoy no aparece: nadie sabe dónde están). */
export const leyendaServicios = (t: Tramo): ItemServicio[] =>
  SERVICIOS.filter(([k]) => t.cabinas.some((c) => c.servicios?.[k] === true)).map(([clave, etiqueta]) => ({ clave, etiqueta }));

/** Punto del SVG para un km de una ruta (ver lib/geometria-km.ts, que es lo mismo que usa el navegador). */
export const puntoEnRuta = (t: Tramo, nombre: NombreRuta, km: number): { x: number; y: number } | null =>
  puntoEnGeometria(geometriaKm(t), nombre, km);

// Las rutas en las frases de /el-tramo/ (bug #1): salen del dato, así una ruta que se suma o se va cambia el texto.
// La primera se nombra por su descripción, porque es la que la gente conoce por nombre (la autopista Rosario–Córdoba);
// las demás, por número. Con los datos de hoy dan, letra por letra, el texto que eligió Juli el 24/09/2026.

/** Lo que está entre paréntesis al final de un extremo: «Empalme con la RN 11 (Santo Tomé)» → «Santo Tomé». */
const lugarDe = (extremo: string): string | undefined => /\(([^()]+)\)\s*$/.exec(extremo)?.[1];

/** Para la descripción: «RN 9 (autopista Rosario–Córdoba), RN 19 y RN 34». */
export const rutasConNombre = (t: Tramo): string =>
  enumerar(t.rutas.map((r, i) => (i === 0 ? `${r.nombre} (${conMinuscula(r.descripcion)})` : r.nombre)));

/** Para la bajada: «la autopista Rosario–Córdoba, la RN 19 desde Santo Tomé y la RN 34 desde Rosario». Si el extremo
 *  de salida no trae el lugar entre paréntesis, la ruta va sola. */
export const rutasDesde = (t: Tramo): string =>
  enumerar(
    t.rutas.map((r, i) => {
      if (i === 0) return `la ${conMinuscula(r.descripcion)}`;
      const lugar = lugarDe(r.desde);
      return lugar ? `la ${r.nombre} desde ${lugar}` : `la ${r.nombre}`;
    }),
  );

// Rótulos del mapa sin pisarse (05/10/2026: «en RN19 se tapa por Franck y parecido abajo con el punto, que dice Santa
// Fe»). Las coordenadas de ciudades y estaciones son contrato con el backend y no se tocan: se elige solo dónde va cada
// rótulo. Los anchos son estimados por arriba (caracteres × tamaño × factor de Archivo, con el espaciado de cada
// rótulo); las unidades son las del dibujo, 820 × 520.
export type Rotulo = { x: number; y: number; ancla: 'start' | 'middle' | 'end' };
export type Caja = { x0: number; y0: number; x1: number; y1: number };
const ANCHO_MAPA = 820;
const ALTO_MAPA = 520;
export const TAM_ROTULO = { ruta: { tam: 16, factor: 0.73 }, ciudad: { tam: 17, factor: 0.6 }, cabina: { tam: 15, factor: 0.56 } } as const;
/** El nombre de una estación va en un cartel, fuera del techo del peaje: a esta distancia del centro. */
export const LEJOS_DEL_PEAJE = 27;
/** El cartel de una estación, en unidades del dibujo: el punto de estado, el nombre y el aire. */
export const cartelDeCabina = (nombre: string) => ({ ancho: Math.round(nombre.length * TAM_ROTULO.cabina.tam * TAM_ROTULO.cabina.factor + 38), alto: 28 });
const cajaCartel = (r: { x: number; y: number; arriba: boolean }, nombre: string): Caja => {
  const { ancho, alto } = cartelDeCabina(nombre);
  return { x0: r.x - ancho / 2, x1: r.x + ancho / 2, y0: r.arriba ? r.y - alto : r.y, y1: r.arriba ? r.y : r.y + alto };
};
export const cajaTexto = (r: Rotulo, texto: string, tam: number, factor: number): Caja => {
  const ancho = texto.length * tam * factor;
  const x0 = r.ancla === 'start' ? r.x : r.ancla === 'end' ? r.x - ancho : r.x - ancho / 2;
  return { x0, y0: r.y - tam * 0.8, x1: x0 + ancho, y1: r.y + tam * 0.25 };
};
export const cajaCirculo = (x: number, y: number, radio: number): Caja => ({ x0: x - radio, y0: y - radio, x1: x + radio, y1: y + radio });
export const chocan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const adentro = (c: Caja) => c.x0 >= 0 && c.y0 >= 0 && c.x1 <= ANCHO_MAPA && c.y1 <= ALTO_MAPA;

/** La caja de un rótulo de tamaño fijo cuando el mapa se ve un 30 % más chico: crece desde su punto de apoyo. */
const agrandada = (c: Caja, p: { x: number; y: number }): Caja => ({ x0: p.x + (c.x0 - p.x) * 1.3, x1: p.x + (c.x1 - p.x) * 1.3, y0: p.y + (c.y0 - p.y) * 1.3, y1: p.y + (c.y1 - p.y) * 1.3 });
export const rotulosDelMapa = (t: Tramo) => {
  const punto = new Map(t.ciudades.map((c) => [c.slug, c.mapa]));
  // El cartel de cada estación: arriba, y si ahí hay otra estación u otro cartel, abajo (Carcarañá, con Totoras encima).
  const carteles: Array<{ slug: string; nombre: string; x: number; y: number; arriba: boolean }> = [];
  for (const c of t.cabinas) {
    const opciones = [true, false].map((arriba) => ({ slug: c.slug, nombre: c.nombre, x: c.mapa.x, y: c.mapa.y + (arriba ? -LEJOS_DEL_PEAJE : LEJOS_DEL_PEAJE), arriba }));
    const pisa = (o: (typeof opciones)[number]) => {
      const caja = cajaCartel(o, o.nombre);
      return t.cabinas.some((x) => x !== c && chocan(caja, cajaCirculo(x.mapa.x, x.mapa.y, 22))) || carteles.some((x) => chocan(caja, cajaCartel(x, x.nombre)));
    };
    carteles.push(opciones.find((o) => !pisa(o)) ?? opciones[0]!);
  }
  // Lo que un rótulo no puede tapar: el halo de cada estación (radio 19, con margen), su nombre, y los puntos de ciudades
  // y empalmes. Cada rótulo elegido se suma, para que el siguiente tampoco lo pise.
  const ocupado: Caja[] = [
    ...t.cabinas.map((c) => cajaCirculo(c.mapa.x, c.mapa.y, 22)),
    ...carteles.map((c) => cajaCartel(c, c.nombre)),
    ...t.ciudades.map((c) => cajaCirculo(c.mapa.x, c.mapa.y, 8)),
  ];
  const libre = (c: Caja) => adentro(c) && !ocupado.some((o) => chocan(c, o));

  // Ruta: el escudo, al costado del medio de su segmento más largo; si ahí choca, el otro costado o el segmento que sigue.
  // Va primero hacia abajo: los íconos de incidentes se paran sobre la ruta y crecen hacia arriba, así nunca lo tapan.
  // `dx` y `dy` van en píxeles de pantalla (el escudo mide siempre lo mismo), y con el mapa a escala 1 son unidades.
  const rutas = t.trazados.map((tr) => {
    const pts = tr.ciudades.map((s) => punto.get(s)!);
    const candidatos = pts.slice(1)
      .map((b, i) => ({ a: pts[i]!, b, largo: Math.hypot(b.x - pts[i]!.x, b.y - pts[i]!.y) || 1 }))
      .sort((p, q) => q.largo - p.largo)
      .flatMap(({ a, b, largo }) => {
        let nx = -(b.y - a.y) / largo, ny = (b.x - a.x) / largo;
        if (ny < 0) { nx = -nx; ny = -ny; }
        const lejos = Math.abs(nx) * 28 + ny * 18 + 15;
        return [1, -1].map((lado) => ({ x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), dx: Math.round(nx * lejos * lado), dy: Math.round(ny * lejos * lado) }));
      });
    const caja = (r: (typeof candidatos)[number]) => cajaTexto({ x: r.x + r.dx, y: r.y + r.dy + 5.5, ancla: 'middle' }, tr.ruta, TAM_ROTULO.ruta.tam, TAM_ROTULO.ruta.factor);
    const elegido = candidatos.find((r) => libre(caja(r))) ?? candidatos[0]!;
    ocupado.push(caja(elegido));
    return { ruta: tr.ruta, ...elegido };
  });

  // Ciudad: del lado de siempre (hacia el centro del dibujo); si choca, el otro lado, abajo, arriba, y más lejos.
  const ciudades = t.ciudades.filter((c) => c.principal).map((c) => {
    const { x, y } = c.mapa;
    const haciaElCentro: Rotulo = x > ANCHO_MAPA / 2 ? { x: x - 12, y: y + 6, ancla: 'end' } : { x: x + 12, y: y + 6, ancla: 'start' };
    const candidatos: Rotulo[] = [
      haciaElCentro,
      x > ANCHO_MAPA / 2 ? { x: x + 12, y: y + 6, ancla: 'start' } : { x: x - 12, y: y + 6, ancla: 'end' },
      { x, y: y + 26, ancla: 'middle' },
      { x, y: y - 14, ancla: 'middle' },
      { x, y: y + 40, ancla: 'middle' },
      { x, y: y - 28, ancla: 'middle' },
    ];
    const entra = candidatos.filter((r) => libre(cajaTexto(r, c.nombre, TAM_ROTULO.ciudad.tam, TAM_ROTULO.ciudad.factor)));
    // Con el mapa más chico que a escala 1 los rótulos no se achican: entre los que entran, el que tampoco choca con un
    // cartel un 30 % más grande (Rosario, con el cartel de Carcarañá al lado).
    const conAire = (r: Rotulo) => {
      const caja = agrandada(cajaTexto(r, c.nombre, TAM_ROTULO.ciudad.tam, TAM_ROTULO.ciudad.factor), r);
      return !carteles.some((k) => chocan(caja, agrandada(cajaCartel(k, k.nombre), k)));
    };
    const elegido = entra.find(conAire) ?? entra[0] ?? haciaElCentro;
    ocupado.push(cajaTexto(elegido, c.nombre, TAM_ROTULO.ciudad.tam, TAM_ROTULO.ciudad.factor));
    return { slug: c.slug, nombre: c.nombre, ...elegido };
  });
  return { rutas, ciudades, cabinas: carteles };
};

// --- Fase C (05/10/2026): encuadre del mapa y lugar de la ficha flotante ---

/** El encuadre del mapa: estaciones y ciudades, con aire para los carteles, los íconos de incidentes (que se paran sobre
 *  la ruta) y el paisaje de los bordes. Las coordenadas no cambian (son contrato con el backend). */
export const encuadreDelMapa = (t: Tramo): { x: number; y: number; ancho: number; alto: number } => {
  const puntos = [...t.cabinas, ...t.ciudades].map((c) => c.mapa);
  const x0 = Math.min(...puntos.map((p) => p.x)) - 92, x1 = Math.max(...puntos.map((p) => p.x)) + 78;
  const y0 = Math.min(...puntos.map((p) => p.y)) - 92, y1 = Math.max(...puntos.map((p) => p.y)) + 74;
  return { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 };
};

/** ¿La ruta es autopista? Sale de su descripción («Autopista Rosario–Córdoba»): el mapa la dibuja con cantero central. */
export const esAutopista = (t: Tramo, nombre: NombreRuta): boolean => /autopista|autov[ií]a/i.test(t.rutas.find((r) => r.nombre === nombre)?.descripcion ?? '');
