import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

// Los comentarios no se descargan: el bundler los tira y al usuario no le cuestan un byte. Medirlos acá era premiar
// borrarlos, en un repo donde explicar el porqué es regla de la casa (llegaron a ser el 25 % del "presupuesto" y el
// techo se subió dos veces por eso). Se mide el código, y así el número vuelve a decir lo que dice que dice.
const sinComentarios = (fuente: string) =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^\s*[\r\n]/gm, '');
const gz = (p: string) => (existsSync(p) ? gzipSync(sinComentarios(readFileSync(p, 'utf8'))).length : 0);
const animacion = ['src/scripts/revelar.ts', 'src/scripts/spotlight.ts', 'src/scripts/contador.ts', 'src/scripts/parallax-2d.ts', 'src/scripts/flip.ts'];
const todos = [...animacion, 'src/scripts/menu.ts', 'src/scripts/formulario.ts', 'src/scripts/tema.ts', 'src/scripts/marquesina.ts', 'src/scripts/imprimir.ts', 'src/scripts/asistencia.ts', 'src/lib/asistencia.ts', 'src/lib/formulario.ts', 'src/lib/disolvencia.ts', 'src/lib/puntero.ts', 'src/scripts/recarga.ts', 'src/lib/recarga.ts'];
// El estado de la traza en vivo (19/11/2026), con lo que importa de lib/. Va con techo propio, decidido por Juli: solo
// baja en /el-tramo/ y /obras/ y solo con el módulo prendido, así que sumarlo al de arriba lo dejaba sin sentido para
// el resto de la web. Medido con esbuild, al navegador le llegan 3,5 KB gz.
const estadoEnVivo = ['src/scripts/estado-traza.ts', 'src/lib/estado-dom.ts', 'src/lib/estado-en-vivo.ts', 'src/lib/geometria-km.ts', 'src/lib/estado.ts', 'src/lib/formato.ts'];
// Los incidentes en la cinta de avisos (03/12/2026, spec 2026-12-03-incidentes-en-la-cinta). Van aparte porque bajan
// en TODAS las páginas, no solo en /el-tramo/: con el módulo prendido es lo que el estado en vivo le suma a cada una.
// Es la cinta, la consulta y la validación escrita a mano, sin Zod y sin lo que pinta «El tramo» y el mapa (eso sigue
// en el script de esa página). Medido al crearlo: 4,9 KB con esta cuenta; el techo deja un kilo de aire.
const cintaEnVivo = ['src/scripts/incidentes-cinta.ts', 'src/lib/incidentes-cinta.ts', 'src/lib/estado-en-vivo.ts', 'src/lib/estado.ts', 'src/lib/formato.ts'];

// El mapa («La traza viva», 22/12/2026): el auto, el tránsito, la cámara y los incidentes. Tiene techo propio porque baja
// solo en la portada y en /el-tramo/. Hasta ese día contaba con los demás; al sacarlo, el techo de los demás bajó. Medido al crearlo: 12,4 KB.
const mapa = ['src/scripts/mapa.ts', 'src/lib/red.ts', 'src/lib/transito.ts', 'src/lib/incidentes-dom.ts', 'src/lib/incidentes-mapa.ts', 'src/lib/geometria-km.ts'];

describe('presupuesto', () => {
  // 6 → 9 KB al sumar la grilla cinética y el flip (pedidos de Juli, 2026-08-27). Sigue muy por debajo de los 30 KB del spec. La grilla se fue el 05/10/2026.
  it('los scripts de animación pesan menos de 9 KB gz en total', () => {
    expect(animacion.reduce((s, p) => s + gz(p), 0)).toBeLessThan(9216);
  });
  // La spec §10.5 fijó 12 KB gz de fuente. La actualización de septiembre sumó tema, anuncios, mapa interactivo,
  // carrusel, asistencia, imprimir y la disolvencia del hero, y el techo se subió dos veces (a 16 y a 17 KB) porque la
  // medición contaba los comentarios. Midiendo solo código son 13 KB, así que el límite vuelve cerca de lo prometido.
  // El gate que le importa al usuario es el otro: el JS emitido, 30 KB en verificar.ts, hoy en 6,3.
  it('todos los scripts de cliente (código, sin comentarios) pesan menos de 11 KB gz en total', () => {
    expect(todos.reduce((s, p) => s + gz(p), 0)).toBeLessThan(11264);
  });
  it('el mapa (código, sin comentarios) pesa menos de 13 KB gz', () => {
    expect(mapa.reduce((s, p) => s + gz(p), 0)).toBeLessThan(13312);
  });
  it('el estado de la traza en vivo (código, sin comentarios) pesa menos de 7 KB gz', () => {
    expect(estadoEnVivo.reduce((s, p) => s + gz(p), 0)).toBeLessThan(7168);
  });
  it('los incidentes en la cinta de avisos (código, sin comentarios) pesan menos de 6 KB gz', () => {
    expect(cintaEnVivo.reduce((s, p) => s + gz(p), 0)).toBeLessThan(6144);
  });
  it('el isotipo SVG pesa menos de 12 KB', () => {
    expect(statSync('src/assets/marca/isotipo.svg').size).toBeLessThan(12 * 1024);
  });
  it('el mapa de profundidad del hero pesa menos de 20 KB', () => {
    expect(statSync('src/assets/atmosfera/hero-ruta-nocturna.profundidad.png').size).toBeLessThan(20 * 1024);
  });
});
