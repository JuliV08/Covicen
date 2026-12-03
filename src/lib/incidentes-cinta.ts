// Los incidentes de la traza en la cinta de avisos (spec 2026-12-03-incidentes-en-la-cinta). Corre en el navegador:
// scripts/incidentes-cinta.ts le pasa cada respuesta de la API del estado de la traza (la misma que pinta «El tramo») y
// esto pone los incidentes en curso antes de los avisos fijos, en las dos copias de la pista. El build no decide
// ninguno: emite la cinta con los fijos y la plantilla de un incidente (Marquesina.astro).
//
// La cinta está en TODAS las páginas: de esquemas.ts, solo tipos (un valor arrastraría Zod a cada una; la validación
// es la de lib/estado-en-vivo.ts, escrita a mano). Y los textos los escribe una persona en el sistema: entran con
// textContent, nunca como HTML.
import type { Aviso, EstadoRuta, Incidente } from '@/lib/datos/esquemas';
import { kmDeAviso } from '@/lib/estado';

/** Lo que la cinta muestra de un incidente: el texto y si lleva el punto amarillo. */
export type AvisoCinta = Pick<Aviso, 'texto' | 'tono'>;

/** El mismo tope que un aviso fijo (esquemaAviso.texto): la cinta los muestra iguales. */
const TOPE = 160;
const ORDEN: Record<Incidente['severidad'], number> = { corte: 0, precaucion: 1, info: 2 };
/** La firma de una cinta sin incidentes, que es como la arma el build. */
export const SIN_INCIDENTES = '[]';

const aplanar = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Corta en una palabra para que, con «…», no pase de `tope`. Una palabra sola más larga que el tope se corta en seco. */
export function recortar(texto: string, tope = TOPE): string {
  if (texto.length <= tope) return texto;
  // Desde tope - 1 para atrás: si justo ahí hay un espacio, entra entera la palabra de antes.
  const espacio = texto.lastIndexOf(' ', tope - 1);
  const enPalabra = espacio > 0 ? texto.slice(0, espacio).replace(/[\s·,;:.]+$/u, '') : '';
  // Sin un corte en palabra, en seco; sin partir un carácter de dos mitades (un emoji, por ejemplo).
  const corte = enPalabra || texto.slice(0, tope - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${corte}…`;
}

/** «Corte total: RN 9, km 340 · Camión volcado.», sin las partes que falten. Un tramo va de punta a punta
 *  («km 340 a 352»), como en «El tramo». */
export function textoDeIncidente(i: Incidente): string {
  const lugar = [i.ruta, kmDeAviso(i)].filter(Boolean).join(', ');
  const cuerpo = [lugar, aplanar(i.descripcion)].filter(Boolean).join(' · ');
  const titulo = i.titulo ? aplanar(i.titulo).replace(/:$/, '') : '';
  return recortar(titulo ? `${titulo}: ${cuerpo}` : cuerpo);
}

/** Los incidentes en curso como avisos de la cinta: primero los cortes, después precaución, después información (entre
 *  iguales, el orden de la API). Corte y precaución llevan el punto amarillo. Sin datos, o con datos de muestra
 *  (`ejemplo`), ninguno: la cinta queda con
 *  los fijos, como «El tramo», que ante una falla tampoco deja a la vista lo último que mostró. */
export function avisosDelEstado(estado: EstadoRuta | null): AvisoCinta[] {
  if (!estado?.disponible || estado.ejemplo) return [];
  return [...(estado.incidentes ?? [])]
    .sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad])
    .map((i) => ({ texto: textoDeIncidente(i), tono: i.severidad === 'info' ? 'info' : 'vial' }));
}

/** Un incidente, a partir de la plantilla del build: así lleva las clases y la marca de estilos de la cinta. Se crea
 *  en el documento de la página (el contenido de un <template> vive en otro, inerte). */
const itemDe = (doc: Document, modelo: Element, aviso: AvisoCinta, enCopia: boolean): Element => {
  const li = doc.importNode(modelo, true);
  if (aviso.tono !== 'vial') li.querySelector('.marquesina-punto')?.remove();
  const enlace = li.querySelector('a');
  if (enlace) {
    enlace.textContent = aviso.texto;
    // La segunda copia de la pista es relleno visual: fuera del tabulador, como la de los fijos.
    if (enCopia) enlace.setAttribute('tabindex', '-1');
  }
  return li;
};

/** Reemplaza los incidentes de la cinta por `avisos`, antes de los fijos y en las dos copias. La velocidad sigue a la
 *  cantidad de avisos (`--avisos`) y, si no queda ninguno, la cinta se esconde. */
export function pintarIncidentes(raiz: HTMLElement, avisos: AvisoCinta[]): void {
  const plantilla = raiz.querySelector<HTMLTemplateElement>('template[data-plantilla-incidente]');
  const modelo = plantilla?.content.firstElementChild;
  if (!modelo) return;
  const grupos = [...raiz.querySelectorAll<HTMLElement>('.marquesina-grupo')];
  for (const grupo of grupos) {
    for (const viejo of grupo.querySelectorAll('[data-incidente]')) viejo.remove();
    const enCopia = grupo.hasAttribute('aria-hidden');
    grupo.prepend(...avisos.map((a) => itemDe(raiz.ownerDocument, modelo, a, enCopia)));
  }
  const total = grupos[0]?.children.length ?? 0;
  if (total > 0) {
    raiz.style.setProperty('--avisos', String(total));
    raiz.removeAttribute('hidden');
  } else {
    raiz.setAttribute('hidden', '');
  }
}

/** Lo que hace el script con cada respuesta. Si lo que la cinta muestra no cambió, no la toca: rehacer los avisos
 *  movería el desfile en cada consulta. Devuelve la firma, que el script guarda para la próxima. */
export function actualizarCinta(raiz: HTMLElement, estado: EstadoRuta | null, anterior: string): string {
  const avisos = avisosDelEstado(estado);
  const firma = JSON.stringify(avisos);
  if (firma !== anterior) pintarIncidentes(raiz, avisos);
  return firma;
}
