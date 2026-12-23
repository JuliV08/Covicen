// Los íconos de incidentes sobre el mapa, y su ficha (spec 2026-12-22-incidentes-en-el-mapa). Corre en el navegador.
//
// El texto lo escribe Obras y la web no tiene CSP: todo dato entra como texto (textContent o setAttribute), nunca como
// HTML. Lo prueba tests/lib/incidentes-dom.test.ts.
import { itemAviso, type Iconos } from '@/lib/estado-dom';
import { FORMA, SEVERIDAD } from '@/lib/estado';
import { kmTexto } from '@/lib/formato';
import type { GrupoIncidentes } from '@/lib/incidentes-mapa';

const SVG = 'http://www.w3.org/2000/svg';
const nodo = (doc: Document, tag: string, atributos: Record<string, string>, ...hijos: Node[]): SVGElement => {
  const el = doc.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  el.append(...hijos);
  return el;
};

/** «RN 9, km 410 a 413»; con más de una ruta (dos que se cruzan), solo los nombres. */
export const lugarDeGrupo = (g: GrupoIncidentes): string => {
  const rutas = [...new Set(g.incidentes.map((i) => i.ruta))];
  if (rutas.length > 1) return rutas.join(' y ');
  const kms = g.incidentes.flatMap((i) => [i.km!, i.kmHasta ?? i.km!]);
  const [a, b] = [Math.min(...kms), Math.max(...kms)];
  return `${rutas[0]}, km ${kmTexto(a)}${b > a ? ` a ${kmTexto(b)}` : ''}`;
};
const cuantos = (n: number) => `${n} ${n === 1 ? 'aviso' : 'avisos'}`;

/** Vacía la capa y pone un ícono por grupo. El orden del documento es de menor a mayor gravedad: lo grave, arriba. */
export function pintarIncidentes(capa: SVGGElement, grupos: GrupoIncidentes[], iconos: Iconos, alElegir: (g: GrupoIncidentes, pin: SVGElement) => void): void {
  const doc = capa.ownerDocument;
  capa.textContent = '';
  for (const g of [...grupos].reverse()) {
    const n = g.incidentes.length;
    const cuerpo = nodo(doc, 'g', { class: 'pin-cuerpo' },
      nodo(doc, 'path', { d: 'M0 0V-20', class: 'pin-palo' }),
      nodo(doc, 'path', { d: FORMA[g.severidad], class: 'pin-forma', transform: `translate(0 -37) scale(${g.severidad === 'corte' ? 2.3 : g.severidad === 'precaucion' ? 2.35 : 2.2})`, 'vector-effect': 'non-scaling-stroke' }));
    const icono = iconos(g.tipo);
    if (icono) {
      icono.setAttribute('x', '-10');
      icono.setAttribute('y', '-47');
      icono.setAttribute('width', '20');
      icono.setAttribute('height', '20');
      cuerpo.append(icono);
    }
    if (n > 1) {
      const texto = nodo(doc, 'text', { x: '18', y: '-49', 'text-anchor': 'middle' });
      texto.textContent = String(n);
      cuerpo.append(nodo(doc, 'g', { class: 'pin-cuenta' }, nodo(doc, 'circle', { cx: '18', cy: '-54', r: '11' }), texto));
    }
    const pin = nodo(doc, 'g', {
      class: 'pin', role: 'button', tabindex: '0', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-severidad': g.severidad,
      transform: `translate(${g.punto.x} ${g.punto.y})`, 'aria-label': `${SEVERIDAD[g.severidad]}: ${cuantos(n)} en ${lugarDeGrupo(g)}. Ver el detalle`,
    },
      nodo(doc, 'path', { d: 'M-13 11h0M-5 12h0M3 12h0M11 11h0', class: 'pin-conos' }),
      nodo(doc, 'g', { class: 'fijo' }, nodo(doc, 'circle', { r: '16', class: 'pin-onda' }), nodo(doc, 'rect', { x: '-26', y: '-66', width: '52', height: '74', class: 'pin-toque' }), cuerpo));
    pin.addEventListener('click', () => alElegir(g, pin));
    pin.addEventListener('keydown', (e) => {
      const tecla = (e as KeyboardEvent).key;
      if (tecla !== 'Enter' && tecla !== ' ') return;
      e.preventDefault();
      alElegir(g, pin);
    });
    capa.append(pin);
  }
}

/** Llena la ficha con los avisos del grupo. */
export function pintarFicha(ficha: HTMLElement, g: GrupoIncidentes, iconos: Iconos): void {
  const doc = ficha.ownerDocument;
  ficha.dataset.severidad = g.severidad;
  ficha.setAttribute('aria-label', `${SEVERIDAD[g.severidad]} en ${lugarDeGrupo(g)}`);
  ficha.querySelector('[data-ficha-severidad]')!.textContent = `${SEVERIDAD[g.severidad]} · ${cuantos(g.incidentes.length)}`;
  ficha.querySelector('[data-ficha-lugar]')!.textContent = lugarDeGrupo(g);
  const lista = ficha.querySelector('[data-ficha-avisos]')!;
  lista.textContent = '';
  const variasRutas = new Set(g.incidentes.map((i) => i.ruta)).size > 1;
  for (const i of g.incidentes) lista.append(itemAviso(doc, i, iconos, variasRutas ? i.ruta : undefined));
}

/** Lo que dice el mapa de un vistazo. Sin respuesta, nunca que la ruta está libre: no lo sabemos. */
export const resumen = (cantidad: number | null): string =>
  cantidad === null ? 'No pudimos consultar los incidentes. Emergencias: 140' : cantidad === 0 ? 'Sin avisos informados' : `${cuantos(cantidad)} en la traza`;
