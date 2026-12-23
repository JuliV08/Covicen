import { describe, expect, it } from 'vitest';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { geometriaKm, puntoEnGeometria } from '@/lib/geometria-km';
import { REGION } from '@/lib/paisaje';
import { cajaCirculo, cajaTexto, cartelDeCabina, chocan, encuadreDelMapa, estadoCabina, leyendaServicios, puntoEnRuta, rotulosDelMapa, rutasConNombre, rutasDesde, serviciosDeCabina, TAM_ROTULO } from '@/lib/tramo';

// Las rutas en las dos frases de /el-tramo/ (bug #1): salen del dato y, con el de hoy, dan el texto de hoy letra por letra.
describe('rutas en texto', async () => {
  const t = await fuenteLocalJson.tramo();
  const [rn9, rn19, rn34] = t.rutas;
  it('con los datos de hoy, el texto de hoy', () => {
    expect(rutasConNombre(t)).toBe('RN 9 (autopista Rosario–Córdoba), RN 19 y RN 34');
    expect(rutasDesde(t)).toBe('la autopista Rosario–Córdoba, la RN 19 desde Santo Tomé y la RN 34 desde Rosario');
  });
  it('el lugar sale de lo que está entre paréntesis en «desde»; sin paréntesis, solo la ruta', () => {
    const otro = { ...t, rutas: [rn9!, { ...rn19!, desde: 'Empalme con la RN 11 (Sauce Viejo)' }, { ...rn34!, desde: 'Empalme con la RN A-008' }] };
    expect(rutasDesde(otro)).toBe('la autopista Rosario–Córdoba, la RN 19 desde Sauce Viejo y la RN 34');
  });
  it('con menos rutas, la lista se acorta', () => {
    const dos = { ...t, rutas: [rn9!, rn19!] };
    expect(rutasConNombre(dos)).toBe('RN 9 (autopista Rosario–Córdoba) y RN 19');
    expect(rutasDesde(dos)).toBe('la autopista Rosario–Córdoba y la RN 19 desde Santo Tomé');
    expect(rutasDesde({ ...t, rutas: [rn9!] })).toBe('la autopista Rosario–Córdoba');
  });
});

describe('estadoCabina', async () => {
  const t = await fuenteLocalJson.tramo();
  const por = (slug: string) => t.cabinas.find((c) => c.slug === slug)!;
  // Call del 20/09/2026: la etiqueta deja de anunciar la modalidad de cobro de las nuevas, que no está definida.
  it('operativa para las existentes, próxima a secas para las nuevas', () => {
    expect(estadoCabina(por('carcarana'))).toEqual({ clave: 'operativa', etiqueta: 'Operativa' });
    expect(estadoCabina(por('leones'))).toEqual({ clave: 'proxima', etiqueta: 'Próxima' });
  });
  // El dato no se borró: se apagó la UI. Si alguien "limpia" el contrato, el backend empieza a mandar un campo que
  // el schema rechaza y el build se cae con un error que no habla de esto.
  it('el campo freeFlow del contrato sigue llegando aunque no se muestre', () => {
    expect(por('leones').freeFlow).toBe(true);
    expect(estadoCabina(por('leones')).etiqueta).not.toContain('Flow');
  });
  it('servicios: solo los que la estación tiene; la leyenda, solo los que alguna tiene', () => {
    expect(serviciosDeCabina(por('franck')).map((s) => s.clave)).toEqual(['areaDescanso', 'gruaGratuita']);
    expect(serviciosDeCabina(por('totoras'))).toEqual([]);
    expect(leyendaServicios(t).map((s) => s.clave)).toEqual(['areaDescanso', 'gruaGratuita']);
  });
});

describe('puntoEnRuta', async () => {
  const t = await fuenteLocalJson.tramo();
  const ciudad = (slug: string) => t.ciudades.find((c) => c.slug === slug)!.mapa;
  it('en la progresiva inicial devuelve el primer nodo del trazado y en la final el último', () => {
    expect(puntoEnRuta(t, 'RN 9', 297)).toEqual(ciudad('rosario'));
    // El PK final de la RN 9 es el inicio de la Red de Accesos a Córdoba, en Pilar: la concesión NO llega a la capital.
    // Córdoba sigue dibujada como ciudad de referencia (principal), fuera del trazado, igual que Rafaela y Santa Fe.
    expect(puntoEnRuta(t, 'RN 9', 660.16)).toEqual(ciudad('pilar'));
    expect(puntoEnRuta(t, 'RN 34', 188.68)).toEqual(ciudad('empalme-rn-19'));
  });
  it('recorta los km fuera del tramo y cae en el medio del trazo para un km intermedio', () => {
    expect(puntoEnRuta(t, 'RN 34', 999)).toEqual(ciudad('empalme-rn-19'));
    const p = puntoEnRuta(t, 'RN 34', 94)!;
    expect(p.y).toBeLessThan(ciudad('rosario').y);
    expect(p.y).toBeGreaterThan(ciudad('empalme-rn-19').y);
  });
  it('devuelve null si la ruta no tiene progresivas', () => {
    const sinPk = { ...t, rutas: t.rutas.map((r) => ({ ...r, pkInicial: undefined, pkFinal: undefined })) };
    expect(puntoEnRuta(sinPk, 'RN 9', 340)).toBeNull();
  });
});

// 05/10/2026: «en RN19 se tapa por Franck y parecido abajo con el punto, que dice Santa Fe». Las coordenadas de ciudades
// y estaciones no se tocan (contrato con el backend): se mueven solo los rótulos.
describe('rotulosDelMapa', async () => {
  const t = await fuenteLocalJson.tramo();
  const { rutas, ciudades, cabinas } = rotulosDelMapa(t);
  const cajasRutas = rutas.map((r) => cajaTexto({ x: r.x + r.dx, y: r.y + r.dy + 5.5, ancla: 'middle' }, r.ruta, TAM_ROTULO.ruta.tam, TAM_ROTULO.ruta.factor));
  const cajasCiudades = ciudades.map((c) => cajaTexto(c, c.nombre, TAM_ROTULO.ciudad.tam, TAM_ROTULO.ciudad.factor));
  const halos = t.cabinas.map((c) => cajaCirculo(c.mapa.x, c.mapa.y, 19));
  const rotulosCabina = cabinas.map((c) => {
    const { ancho, alto } = cartelDeCabina(c.nombre);
    return { x0: c.x - ancho / 2, x1: c.x + ancho / 2, y0: c.arriba ? c.y - alto : c.y, y1: c.arriba ? c.y : c.y + alto };
  });

  it('hay un rótulo por ruta y uno por ciudad principal', () => {
    expect(rutas.map((r) => r.ruta).sort()).toEqual(t.trazados.map((x) => x.ruta).sort());
    expect(ciudades.map((c) => c.slug).sort()).toEqual(t.ciudades.filter((c) => c.principal).map((c) => c.slug).sort());
  });
  it('ningún rótulo de ruta o de ciudad pisa una estación, el rótulo de una estación u otro rótulo', () => {
    const propios = [...cajasRutas, ...cajasCiudades];
    for (const [i, a] of propios.entries()) {
      for (const b of [...halos, ...rotulosCabina]) expect(chocan(a, b), `rótulo ${i}`).toBe(false);
      for (const [j, b] of propios.entries()) if (i !== j) expect(chocan(a, b), `rótulos ${i} y ${j}`).toBe(false);
    }
  });
  it('el cartel de una estación no pisa otra estación ni otro cartel', () => {
    for (const [i, a] of rotulosCabina.entries()) for (const [j, b] of rotulosCabina.entries()) if (i !== j) {
      expect(chocan(a, b), `carteles ${i} y ${j}`).toBe(false);
      expect(chocan(a, halos[j]!), `cartel ${i} y estación ${j}`).toBe(false);
    }
  });
  it('todos quedan adentro del dibujo (820 × 520)', () => {
    for (const c of [...cajasRutas, ...cajasCiudades]) {
      expect(c.x0).toBeGreaterThanOrEqual(0); expect(c.y0).toBeGreaterThanOrEqual(0);
      expect(c.x1).toBeLessThanOrEqual(820); expect(c.y1).toBeLessThanOrEqual(520);
    }
  });
  it('los dos casos que marcó Juli', () => {
    const franck = t.cabinas.find((c) => c.slug === 'franck')!.mapa;
    const rn19 = rutas.find((r) => r.ruta === 'RN 19')!;
    expect(Math.hypot(rn19.x + rn19.dx - franck.x, rn19.y + rn19.dy - franck.y)).toBeGreaterThan(80);
    const santaFe = ciudades.find((c) => c.slug === 'santa-fe')!;
    expect(santaFe.ancla).not.toBe('end');
  });
});

// Fase C (05/10/2026): el mapa se encuadra sobre lo dibujado.
describe('encuadre del mapa', async () => {
  const t = await fuenteLocalJson.tramo();
  it('el encuadre contiene todos los puntos con margen, y el paisaje lo cubre entero', () => {
    const c = encuadreDelMapa(t);
    for (const p of [...t.ciudades.map((x) => x.mapa), ...t.cabinas.map((x) => x.mapa)]) {
      expect(p.x).toBeGreaterThan(c.x + 20);
      expect(p.x).toBeLessThan(c.x + c.ancho - 20);
      expect(p.y).toBeGreaterThan(c.y + 20);
      expect(p.y).toBeLessThan(c.y + c.alto - 20);
    }
    expect(c.x).toBeGreaterThan(REGION.x);
    expect(c.y).toBeGreaterThan(REGION.y);
    expect(c.x + c.ancho).toBeLessThan(REGION.x + REGION.ancho);
    expect(c.y + c.alto).toBeLessThan(REGION.y + REGION.alto);
  });
});

// El navegador ubica los avisos en vivo con puntoEnGeometria (sin traer el esquema ni tramo.json entero): tiene que dar
// exactamente lo mismo que puntoEnRuta, que es lo que usa el build.
describe('puntoEnGeometria', async () => {
  const t = await fuenteLocalJson.tramo();
  const geo = geometriaKm(t);
  it('da lo mismo que puntoEnRuta en todo el tramo, de 10 en 10 km', () => {
    for (const r of t.rutas) {
      for (let km = (r.pkInicial ?? 0) - 10; km <= (r.pkFinal ?? 0) + 10; km += 10) {
        expect(puntoEnGeometria(geo, r.nombre, km)).toEqual(puntoEnRuta(t, r.nombre, km));
      }
    }
  });
  it('una ruta sin km de inicio y de fin no tiene geometría', () => {
    const sinKm = { ...t, rutas: t.rutas.map((r) => (r.nombre === 'RN 19' ? { ...r, pkInicial: undefined, pkFinal: undefined } : r)) };
    const g = geometriaKm(sinKm);
    expect(g['RN 19']).toBeUndefined();
    expect(puntoEnGeometria(g, 'RN 19', 50)).toBeNull();
    expect(puntoEnGeometria(g, 'RN 9', 400)).not.toBeNull();
  });
});

