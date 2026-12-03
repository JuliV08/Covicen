import { parseHTML } from 'linkedom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REFRESCO_MS } from '@/lib/estado-en-vivo';

// scripts/incidentes-cinta.ts es un script de navegador (se engancha a document al importarse), así que se prueba con
// un DOM de linkedom y la red simulada. La forma de la cinta es la que emite Marquesina.astro con el estado prendido
// (tests/components/marquesina-incidentes.test.ts la arma de verdad); acá importa el enganche: cuándo pregunta, qué
// suelta al navegar y que en «El tramo» la cinta y el estado de la traza hagan un solo pedido.
const URL_API = 'https://api.test/api/v1/estado-ruta/';
const CINTA = `<section class="marquesina" data-marquesina data-estado-url="${URL_API}" style="--avisos: 1">
  <div class="marquesina-pista"><div class="marquesina-cinta">
    <ul class="marquesina-grupo"><li class="marquesina-item"><a href="/tarifas/">Fijo</a></li></ul>
    <ul class="marquesina-grupo" aria-hidden="true"><li class="marquesina-item"><a href="/tarifas/" tabindex="-1">Fijo</a></li></ul>
  </div></div>
  <template data-plantilla-incidente><li class="marquesina-item" data-incidente><span class="marquesina-punto bg-vial" aria-hidden="true"></span><a href="/el-tramo/#estado-de-la-traza"></a></li></template>
</section>`;
const TRAZA = `<section data-estado-en-vivo data-url="${URL_API}" data-rutas='["RN 9"]'>
  <ul data-estado-lista aria-live="polite"></ul><p data-estado-error hidden></p>
</section>`;
const CORTE = { ruta: 'RN 9', km: 340, descripcion: 'Camión volcado.', severidad: 'corte', titulo: 'Corte total' };

let cuerpo: unknown = { disponible: true, incidentes: [CORTE] };
const respuesta = () => ({ status: 200, json: async () => cuerpo }) as unknown as Response;

const cinta = () => import('@/scripts/incidentes-cinta');
const traza = () => import('@/scripts/estado-traza');

const montar = async (html = CINTA, scripts: Array<() => Promise<unknown>> = [cinta]) => {
  const { document, window } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  const espia = vi.fn<typeof fetch>(async () => respuesta());
  vi.stubGlobal('fetch', espia);
  vi.resetModules();
  for (const cargarScript of scripts) await cargarScript();
  const cargar = async () => {
    document.dispatchEvent(new window.Event('astro:page-load'));
    await vi.advanceTimersByTimeAsync(0);
  };
  const textos = () => [...document.querySelectorAll('.marquesina-grupo')[0]!.querySelectorAll('li')].map((li) => li.textContent);
  return { document, espia, cargar, textos };
};

describe('incidentes-cinta (el enganche de la cinta con la API)', () => {
  afterEach(() => {
    cuerpo = { disponible: true, incidentes: [CORTE] };
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('al entrar pregunta a la dirección de la cinta y pone los incidentes antes de los fijos', async () => {
    vi.useFakeTimers();
    const { espia, cargar, textos } = await montar();
    await cargar();
    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia.mock.calls[0]![0]).toBe(URL_API);
    expect(textos()).toEqual(['Corte total: RN 9, km 340 · Camión volcado.', 'Fijo']);
  });

  it('cada 2 minutos vuelve a preguntar; si la API falla, quedan los avisos fijos', async () => {
    vi.useFakeTimers();
    const { espia, cargar, textos } = await montar();
    await cargar();
    cuerpo = { disponible: 'roto' };
    await vi.advanceTimersByTimeAsync(REFRESCO_MS);
    expect(espia).toHaveBeenCalledTimes(2);
    expect(textos()).toEqual(['Fijo']);
  });

  it('al navegar suelta lo de la página anterior: un solo reloj por página', async () => {
    vi.useFakeTimers();
    const { espia, cargar } = await montar();
    await cargar();
    await cargar();
    await cargar();
    expect(espia).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(REFRESCO_MS);
    expect(espia).toHaveBeenCalledTimes(4);
  });

  it('una página sin la cinta en vivo (los interruptores apagados) no pregunta nada', async () => {
    vi.useFakeTimers();
    const { espia, cargar } = await montar(CINTA.replace(/ data-estado-url="[^"]*"/, ''));
    await cargar();
    await vi.advanceTimersByTimeAsync(REFRESCO_MS * 2);
    expect(espia).not.toHaveBeenCalled();
  });

  it('en «El tramo» la cinta y el estado de la traza se reparten un solo pedido', async () => {
    vi.useFakeTimers();
    const { document, espia, cargar, textos } = await montar(`${CINTA}${TRAZA}`, [cinta, traza]);
    await cargar();
    expect(espia).toHaveBeenCalledTimes(1);
    expect(textos()[0]).toBe('Corte total: RN 9, km 340 · Camión volcado.');
    expect(document.querySelector('li[data-ruta="RN 9"]')!.getAttribute('data-nivel')).toBe('corte');
  });
});
