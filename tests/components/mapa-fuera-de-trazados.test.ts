import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Home from '@/components/home/Home.astro';
import MapaInteractivo from '@/components/MapaInteractivo.astro';
import ElTramo from '@/pages/el-tramo.astro';
import type { Cabina, Tramo } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';

// W8: una estación que todavía no está en el recorrido de ninguna ruta (Covicen la da de alta en el panel y la suma al
// trazado después) no puede tirar abajo el armado. Hasta W8 el auto del mapa arrancaba en la primera operativa y
// buscaba su trazado con `!`: si esa estación no estaba en ninguno, ninguna página con el mapa se armaba.
//
// Las páginas leen los datos adentro, así que se reemplazan con un mock, como en textos-del-dato.test.ts.
const ajuste = vi.hoisted(() => ({ tramo: (t: Tramo): Tramo => t }));
vi.mock('@/lib/datos', async (original) => {
  const real = await original<typeof import('@/lib/datos')>();
  return { ...real, datos: { ...real.datos, tramo: async () => ajuste.tramo(await real.datos.tramo()) } };
});

afterEach(() => {
  ajuste.tramo = (t) => t;
  vi.unstubAllGlobals();
});

const render = async (Pagina: unknown, url: string, extra: Record<string, unknown> = {}) =>
  (await AstroContainer.create()).renderToString(Pagina as never, { request: new Request(`https://covicen.test${url}`), ...extra });
/** El `<g class="auto" …>` de apertura, o null si el mapa salió sin el auto. */
const autoDe = (html: string) => /<g class="auto"[^>]*>/.exec(html)?.[0] ?? null;

/** Una estación nueva, operativa, en un lugar del lienzo por donde no pasa ninguna ruta, y primera por orden. */
const nueva = (t: Tramo): Cabina => ({ ...t.cabinas[0]!, slug: 'estacion-nueva', nombre: 'Estación Nueva', mapa: { x: 430, y: 150 } });
const conLaNuevaPrimero = (t: Tramo): Tramo => ({ ...t, cabinas: [nueva(t), ...t.cabinas] });
/** Saca de los trazados las estaciones que cumplen `sacar`, como si todavía no estuvieran en el recorrido. Con los
 *  datos de hoy cada trazado conserva al menos dos nodos (el esquema pide dos). */
const sinEnLosTrazados = (sacar: (c: Cabina) => boolean) => (t: Tramo): Tramo => {
  const fuera = new Set(t.cabinas.filter(sacar).map((c) => c.slug));
  return { ...t, trazados: t.trazados.map((z) => ({ ...z, ciudades: z.ciudades.filter((s) => !fuera.has(s)) })) };
};

describe('el mapa con estaciones fuera de los trazados (W8)', () => {
  it('la primera operativa no está en ningún trazado: las páginas se arman y el auto arranca en la siguiente', async () => {
    const hoy = { home: autoDe(await render(Home, '/')), tramo: autoDe(await render(ElTramo, '/el-tramo/')) };
    expect(hoy.home).toContain('data-estacion-auto="carcarana"');

    ajuste.tramo = conLaNuevaPrimero;
    const home = await render(Home, '/');
    const tramo = await render(ElTramo, '/el-tramo/');
    for (const [nombre, html] of [['portada', home], ['el tramo', tramo]] as const) {
      expect(html, `${nombre}: la estación nueva se dibuja`).toContain('data-estacion="estacion-nueva"');
      expect(html, `${nombre}: y tiene su ficha`).toContain('data-tarjeta-estacion="estacion-nueva"');
    }
    // El mismo auto que hoy, en el mismo lugar: la estación nueva no lo mueve.
    expect(autoDe(home)).toBe(hoy.home);
    expect(autoDe(tramo)).toBe(hoy.tramo);
  });

  it('ninguna operativa está en un trazado: el auto arranca en la primera estación que sí está', async () => {
    ajuste.tramo = sinEnLosTrazados((c) => c.operativa ?? c.situacion === 'existente');
    const tramo = ajuste.tramo(await fuenteLocalJson.tramo());
    const primeraEnUnTrazado = tramo.cabinas.find((c) => tramo.trazados.some((z) => z.ciudades.includes(c.slug)))!;
    expect(primeraEnUnTrazado.slug).toBe('leones');
    const html = await render(ElTramo, '/el-tramo/');
    expect(autoDe(html)).toContain('data-estacion-auto="leones"');
  });

  it('ninguna estación está en un trazado: las páginas se arman con el mapa entero y sin el auto', async () => {
    ajuste.tramo = sinEnLosTrazados(() => true);
    for (const [Pagina, url] of [[Home, '/'], [ElTramo, '/el-tramo/']] as const) {
      const html = await render(Pagina, url);
      expect(autoDe(html), url).toBeNull();
      expect(html, url).not.toContain('data-estacion-auto');
      expect(html.match(/data-estacion="/g)?.length, url).toBe(6);
      expect(html.match(/class="ruta-filo/g)?.length, url).toBe(3);
      expect(html, url).toMatch(/data-red="\{/);
    }
  });
});

// scripts/mapa.ts en el navegador, sobre el HTML que arma el componente. Con «reducir movimiento» el auto aparece en la
// estación sin viajar: el viaje se resuelve en el acto y no hace falta simular cuadros de animación.
describe('scripts/mapa.ts con estaciones fuera de los trazados (W8)', () => {
  const montar = async (tramo: Tramo) => {
    const html = await (await AstroContainer.create()).renderToString(MapaInteractivo, { props: { tramo } });
    const { window, document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
    vi.stubGlobal('document', document);
    vi.stubGlobal('window', window);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const observador = class { observe() {} disconnect() {} };
    vi.stubGlobal('IntersectionObserver', observador);
    vi.stubGlobal('ResizeObserver', observador);
    vi.resetModules();
    await import('@/scripts/mapa');
    document.dispatchEvent(new window.Event('astro:page-load'));
    const visible = () => [...document.querySelectorAll<HTMLElement>('[data-tarjeta-estacion]')].filter((t) => !t.hidden).map((t) => t.dataset.tarjetaEstacion);
    const tocar = (slug: string) => document.querySelector(`[data-estacion="${slug}"]`)!.dispatchEvent(new window.Event('click', { cancelable: true }));
    const auto = () => document.querySelector('[data-auto]')?.getAttribute('transform') ?? null;
    return { visible, tocar, auto };
  };

  it('sin el auto: arranca con la ficha de la primera operativa y cada toque cambia la ficha', async () => {
    const mapa = await montar(sinEnLosTrazados(() => true)(await fuenteLocalJson.tramo()));
    expect(mapa.auto()).toBeNull();
    expect(mapa.visible()).toEqual(['carcarana']);
    mapa.tocar('leones');
    expect(mapa.visible()).toEqual(['leones']);
  });

  it('con el auto: tocar la estación sin ruta muestra su ficha y el auto se queda; tocar otra lo lleva', async () => {
    const mapa = await montar(conLaNuevaPrimero(await fuenteLocalJson.tramo()));
    const estacionado = mapa.auto();
    expect(estacionado).not.toBeNull();
    expect(mapa.visible()).toEqual(['carcarana']);
    mapa.tocar('estacion-nueva');
    expect(mapa.visible()).toEqual(['estacion-nueva']);
    expect(mapa.auto()).toBe(estacionado);
    mapa.tocar('james-craik');
    expect(mapa.visible()).toEqual(['james-craik']);
    expect(mapa.auto()).not.toBe(estacionado);
  });
});
