// Estado de la traza en vivo (spec del sistema 3, §8.6). El build emite el armazón (EstadoTraza.astro) y, si en la
// página hay mapa, la capa vacía y la geometría de los km (MapaTramo.astro). Esto consulta la API al entrar, cada
// 2 minutos con la pestaña a la vista y al volver a ella (vigilarEstado, en lib/estado-en-vivo.ts: la cinta de avisos
// pregunta con el mismo reloj y, en esta página, comparte el pedido), y pinta lo que llega (lib/estado-dom.ts). Se
// engancha como scripts/pestanas-tarifas.ts: lo que queda colgado se suelta en la carga siguiente (navegación del
// ClientRouter).
import { aplicarSiCambio } from '@/lib/estado-dom';
import { vigilarEstado } from '@/lib/estado-en-vivo';
import type { GeometriaKm } from '@/lib/geometria-km';

let soltar: (() => void) | null = null;

const geometriaDe = (svg: Element | null): GeometriaKm => {
  try {
    return svg ? (JSON.parse(svg.getAttribute('data-geometria-km') ?? '{}') as GeometriaKm) : {};
  } catch {
    return {};
  }
};

const iniciar = () => {
  soltar?.();
  soltar = null;
  const seccion = document.querySelector<HTMLElement>('[data-estado-en-vivo]');
  const url = seccion?.dataset.url;
  if (!seccion || !url) return;
  const capa = document.querySelector<SVGGElement>('[data-marcadores-estado]');
  const geo = geometriaDe(document.querySelector('[data-geometria-km]'));
  let anterior: string | undefined;
  soltar = vigilarEstado(url, (estado) => {
    anterior = aplicarSiCambio(seccion, capa, estado, geo, anterior);
  });
};
document.addEventListener('astro:page-load', iniciar);

export {};
