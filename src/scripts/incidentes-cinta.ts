// Los incidentes de la traza en la cinta de avisos (spec 2026-12-03-incidentes-en-la-cinta). Solo baja con el estado
// de la traza prendido (IncidentesCinta.astro): pregunta a la misma API que «El tramo», con el mismo reloj (al entrar,
// cada 2 minutos con la pestaña a la vista y al volver a ella), y en /el-tramo/ comparte el pedido con ese bloque
// (lib/estado-en-vivo.ts). Lo que llega lo pone en la cinta lib/incidentes-cinta.ts. Lo que queda colgado se suelta en
// la carga siguiente (navegación del ClientRouter), como scripts/estado-traza.ts.
import { vigilarEstado } from '@/lib/estado-en-vivo';
import { actualizarCinta, SIN_INCIDENTES } from '@/lib/incidentes-cinta';

let soltar: (() => void) | null = null;

const iniciar = () => {
  soltar?.();
  soltar = null;
  const raiz = document.querySelector<HTMLElement>('[data-marquesina][data-estado-url]');
  const url = raiz?.dataset.estadoUrl;
  if (!raiz || !url) return;
  // El build arma la cinta sin incidentes: si la primera respuesta tampoco trae, no hay nada que tocar.
  let anterior = SIN_INCIDENTES;
  soltar = vigilarEstado(url, (estado) => {
    anterior = actualizarCinta(raiz, estado, anterior);
  });
};
document.addEventListener('astro:page-load', iniciar);

export {};
