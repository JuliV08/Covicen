// Estado de la traza en vivo (spec del sistema 3, §8.6). El build emite el armazón (EstadoTraza.astro). Esto consulta la API al entrar, cada
// 2 minutos con la pestaña a la vista y al volver a ella (vigilarEstado, en lib/estado-en-vivo.ts: la cinta de avisos
// pregunta con el mismo reloj y, en esta página, comparte el pedido), y pinta lo que llega (lib/estado-dom.ts). Se
// engancha como scripts/pestanas-tarifas.ts: lo que queda colgado se suelta en la carga siguiente (navegación del
// ClientRouter).
import { aplicarSiCambio } from '@/lib/estado-dom';
import { vigilarEstado } from '@/lib/estado-en-vivo';

let soltar: (() => void) | null = null;

const iniciar = () => {
  soltar?.();
  soltar = null;
  const seccion = document.querySelector<HTMLElement>('[data-estado-en-vivo]');
  const url = seccion?.dataset.url;
  if (!seccion || !url) return;
  let anterior: string | undefined;
  soltar = vigilarEstado(url, (estado) => {
    anterior = aplicarSiCambio(seccion, estado, anterior);
  });
};
document.addEventListener('astro:page-load', iniciar);

export {};
