// /telepase-box/, la landing de TelePASE: cuenta los clics en sus botones y arranca las entradas de sección.
//
// Los clics (21/12/2026): mientras el formulario esté escondido, lo que mide la campaña es cuánta gente toca cada botón.
// Cada enlace que se cuenta lleva `data-evento` con el nombre del evento de Google Analytics: uno por botón, así se leen
// en el informe de eventos sin tener que configurar nada más. `window.gtag` existe solo donde la página cargó Analytics
// (producción); en el resto no se cuenta y el enlace funciona igual.
import './revelar';

declare global {
  interface Window { gtag?: (...args: unknown[]) => void }
}

document.addEventListener('click', (e) => {
  const enlace = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-evento]') : null;
  if (enlace?.dataset.evento) window.gtag?.('event', enlace.dataset.evento);
});

// revelar.ts espera el aviso del ClientRouter, que esta página no tiene: se lo da ella.
document.dispatchEvent(new Event('astro:page-load'));
