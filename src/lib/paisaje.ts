// El paisaje del mapa («La traza viva», 22/12/2026): la llanura vista desde arriba, como una maqueta. Solo corre en el
// armado y devuelve trazos listos para el SVG, muchos por <path>, para que el dibujo pese poco. Con semilla fija: sale
// siempre igual, así dos armados del mismo código son idénticos.
//
// Los ríos, las sierras y la laguna están donde están: las ciudades de tramo.json siguen, a grandes rasgos, la latitud y
// la longitud (unas 190 unidades por grado hacia el este y 229 hacia el sur). Es decorado: no lleva nombres ni informa.
import type { Tramo } from '@/lib/datos/esquemas';
import type { Punto } from '@/lib/red';

/** Lo que cubre el dibujo. Bastante más que el encuadre: en el celular la cámara se mueve y el marco es más alto. */
export const REGION = { x: -240, y: -340, ancho: 1340, alto: 1240 } as const;

const generador = (semilla: number) => () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const n = Math.round;
const aSegmento = (p: Punto, a: Punto, b: Punto) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u);
};
const aLinea = (p: Punto, pts: Punto[]) => pts.slice(1).reduce((d, b, i) => Math.min(d, aSegmento(p, pts[i]!, b)), Infinity);
const P = (...xy: Array<[number, number]>): Punto[] => xy.map(([x, y]) => ({ x, y }));

/** Una curva suave que pasa por todos los puntos (Catmull-Rom llevada a cúbicas). */
export const curva = (pts: Punto[]): string =>
  pts.slice(1).reduce((d, b, i) => {
    const a = pts[i]!, antes = pts[i - 1] ?? a, sigue = pts[i + 2] ?? b;
    return `${d}C${n(a.x + (b.x - antes.x) / 6)} ${n(a.y + (b.y - antes.y) / 6)} ${n(b.x - (sigue.x - a.x) / 6)} ${n(b.y - (sigue.y - a.y) / 6)} ${n(b.x)} ${n(b.y)}`;
  }, `M${n(pts[0]!.x)} ${n(pts[0]!.y)}`);

/** El Paraná, de norte a sur. Lo usan el dibujo y las barcazas (scripts/mapa.ts). */
export const PARANA = P([820, -340], [808, -190], [814, -60], [800, 50], [798, 150], [812, 250], [806, 350], [799, 450], [812, 560], [850, 680], [902, 900]);
const RIOS = [
  P([700, -340], [716, -160], [738, -20], [742, 80], [754, 170], [776, 204], [806, 214]), // Salado
  P([-40, 318], [70, 344], [180, 338], [284, 356], [380, 410], [500, 440], [620, 462], [696, 448], [742, 420], [804, 408]), // Ctalamochita y Carcarañá
  P([20, 40], [120, 92], [210, 70], [300, 20], [370, -20]), // Suquía, que muere en la laguna
];
const CIRCULOS = [{ x: 318, y: 214, r: 25 }, { x: 384, y: 236, r: 19 }, { x: 560, y: 262, r: 27 }, { x: 214, y: 440, r: 24 }, { x: 372, y: 478, r: 21 }];
const SILOS = P([436, 372], [262, 306], [590, 170], [700, 336], [190, 236]);

export type Paisaje = {
  parcelas: string[]; surcos: string; circulos: typeof CIRCULOS; silos: Punto[]; arboles: string; montes: string;
  manzanas: [string, string]; luces: string; rios: string[]; parana: string; islas: string; lagunas: string; laguna: string;
  sierras: string[]; filos: string; accesos: string[];
};

export const paisaje = (t: Tramo): Paisaje => {
  const azar = generador(1909);
  const entre = (a: number, b: number) => a + (b - a) * azar();
  const punto = new Map(t.ciudades.map((c) => [c.slug, c.mapa]));
  const rutas = t.trazados.map((z) => z.ciudades.map((s) => punto.get(s)!));
  const enRuta = new Set(t.trazados.flatMap((z) => z.ciudades));
  // Una ciudad que la concesión no toca (Córdoba, Rafaela, Santa Fe) se une al nodo más cercano con un camino fino: se
  // entiende hacia dónde sigue la ruta, sin que parezca de Covicen.
  const accesos = t.ciudades.filter((c) => c.principal && !enRuta.has(c.slug)).map((c) => {
    const [cerca] = rutas.flat().sort((a, b) => Math.hypot(a.x - c.mapa.x, a.y - c.mapa.y) - Math.hypot(b.x - c.mapa.x, b.y - c.mapa.y));
    return [cerca!, c.mapa];
  });
  const alAsfalto = (p: Punto) => Math.min(...[...rutas, ...accesos].map((r) => aLinea(p, r)));
  const alAgua = (p: Punto) => Math.min(aLinea(p, PARANA) - 14, ...RIOS.map((r) => aLinea(p, r)));

  // Las parcelas: la llanura partida al azar en rectángulos, como se ve desde un avión.
  const parcelas = ['', '', '', '', ''];
  let surcos = '', arboles = '', montes = '';
  const partir = (x: number, y: number, w: number, h: number): void => {
    if (w > 92 || h > 74 || (w * h > 3400 && azar() < 0.78)) {
      const u = entre(0.36, 0.64);
      if (w > h * 1.15) { partir(x, y, n(w * u), h); partir(x + n(w * u), y, w - n(w * u), h); }
      else { partir(x, y, w, n(h * u)); partir(x, y + n(h * u), w, h - n(h * u)); }
      return;
    }
    const d = `M${x} ${y}h${w - 1}v${h - 1}h${1 - w}z`;
    parcelas[Math.floor(azar() * 5)] += d;
    if (azar() < 0.3) surcos += d;
    if (azar() < 0.3) {
      const paso = entre(5, 7), largo = Math.floor(w / paso);
      for (let i = Math.floor(azar() * 3); i < largo; i++) {
        const p = { x: x + i * paso, y: y + entre(-0.8, 0.8) };
        if (azar() < 0.86 && p.x > 66 && p.x < 780 && alAsfalto(p) > 13 && alAgua(p) > 8) arboles += `M${n(p.x)} ${n(p.y)}h0`;
      }
    }
  };
  partir(REGION.x, REGION.y, REGION.ancho, REGION.alto);
  for (const c of P([410, 160], [152, 296], [508, 330], [610, 330], [448, 268], [330, 92], [700, 250], [560, 480], [300, 420])) {
    for (let i = 0; i < 15; i++) {
      const a = azar() * Math.PI * 2, r = Math.sqrt(azar()) * 15, p = { x: c.x + Math.cos(a) * r * 1.4, y: c.y + Math.sin(a) * r };
      if (alAsfalto(p) > 14) montes += `M${n(p.x)} ${n(p.y)}h0`;
    }
  }

  // Las ciudades: manzanas alrededor de la plaza, más ralas hacia el borde. La ruta les pasa por el medio.
  const manzanas: [string, string] = ['', ''];
  let luces = '';
  for (const c of t.ciudades.filter((x) => x.tipo !== 'empalme')) {
    const radio = c.principal ? 34 : 15;
    for (let i = -radio; i <= radio; i += 6) for (let j = -radio; j <= radio; j += 6) {
      const lejos = Math.hypot(i, j) / radio, p = { x: c.mapa.x + i, y: c.mapa.y + j };
      if (lejos + azar() * 0.34 > 1.04 || alAsfalto(p) < 11) continue;
      manzanas[azar() < 0.5 ? 0 : 1] += `M${n(p.x) - 2} ${n(p.y) - 2}h4.4v4.4h-4.4z`;
      if (azar() < 0.55) luces += `M${n(p.x) + (azar() < 0.5 ? -1 : 1)} ${n(p.y)}h0`;
    }
  }

  // Al otro lado del Paraná, las islas del delta, con sus lagunas.
  let lagunas = '';
  for (let i = 0; i < 46; i++) {
    const p = { x: entre(850, 1080), y: entre(-320, 880) };
    if (aLinea(p, PARANA) > 26) lagunas += `M${n(p.x)} ${n(p.y)}q${n(entre(4, 9))} ${n(entre(-7, 7))} ${n(entre(10, 24))} ${n(entre(-5, 5))}`;
  }
  // Las sierras, al oeste de Córdoba: faldeos escalonados y los filos.
  const sierras = [58, 34, 8, -26].map((x, i) => {
    const borde = Array.from({ length: 15 }, (_, k) => ({ x: x + Math.sin(k * 1.7 + i * 2.1) * (9 + i * 2) - Math.abs(k - 5) * 3, y: REGION.y + k * 88 }));
    return `${curva(borde)}L${REGION.x} ${n(borde[14]!.y)}V${REGION.y}z`;
  });
  let filos = '';
  for (let k = 0; k < 30; k++) {
    const y = REGION.y + 30 + k * 40, x = entre(-120, 22);
    filos += curva([{ x, y }, { x: x + entre(-9, 9), y: y + 20 }, { x: x + entre(-6, 12), y: y + 44 }]);
  }
  return {
    parcelas, surcos, circulos: CIRCULOS, silos: SILOS, arboles, montes, manzanas, luces, rios: RIOS.map(curva), parana: curva(PARANA),
    islas: `${curva(PARANA)}L${REGION.x + REGION.ancho} 900V${REGION.y}z`, lagunas,
    laguna: 'M330 -62C340 -104 410 -122 452 -98C492 -76 486 -22 446 0C410 16 352 8 334 -22C326 -36 326 -48 330 -62z',
    sierras, filos, accesos: accesos.map(([a, b]) => `M${a!.x} ${a!.y}L${b!.x} ${b!.y}`),
  };
};
