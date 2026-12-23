import { readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';
import MapaInteractivo from '@/components/MapaInteractivo.astro';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';

describe('MapaInteractivo', () => {
  it('mapa + una tarjeta por estación (todas visibles sin JS) en una región viva', async () => {
    const html = await (await AstroContainer.create()).renderToString(MapaInteractivo, { props: { tramo: await fuenteLocalJson.tramo() } });
    expect(html).toContain('data-mapa-interactivo');
    expect(html.match(/data-tarjeta-estacion="/g)?.length).toBe(6);
    expect(html).not.toMatch(/data-tarjeta-estacion="[^"]+" hidden/);
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toContain('data-marcadores-estado');
  });
  it('con el estado de la traza, el mapa trae la capa donde el navegador pone los avisos', async () => {
    const html = await (await AstroContainer.create()).renderToString(MapaInteractivo, { props: { tramo: await fuenteLocalJson.tramo(), urlEstado: 'https://api.test/estado/' } });
    expect(html).toContain('data-marcadores-estado');
    expect(html).toContain('data-geometria-km');
  });
  // Todo lo que se toca es un botón de verdad y con nombre, y sin JS no aparece (no haría nada).
  it('controles: recorrer cada ruta, ir a cada estación y pausar; escondidos hasta que corre el script', async () => {
    const { document } = parseHTML(await (await AstroContainer.create()).renderToString(MapaInteractivo, { props: { tramo: await fuenteLocalJson.tramo() } }));
    expect(document.querySelector('[data-controles]')!.hasAttribute('hidden')).toBe(true);
    const nombres = [...document.querySelectorAll('[data-controles] button')].map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
    for (const n of ['Recorrer RN 9', 'Recorrer RN 19', 'Recorrer RN 34', 'Pausar animación', 'Carcarañá', 'San Francisco']) expect(nombres).toContain(n);
  });
  // Fase C (05/10/2026), segunda vuelta: «para ver el título tengo que subir, para ver los detalles tengo que bajar».
  // Desde 1280 px, columna y mapa: a la izquierda lo que se lee (título, números, ficha compacta, botón) y a la derecha
  // el mapa, con el alto limitado al de la pantalla. La ficha ya no flota encima del dibujo.
  it('desde 1280 px: columna a la izquierda con la ficha compacta y el mapa a la derecha', async () => {
    const html = await (await AstroContainer.create()).renderToString(MapaInteractivo, { props: { tramo: await fuenteLocalJson.tramo() } });
    expect(html).toMatch(/class="mapa-interactivo[^"]*\bxl:grid-cols-\[20rem_minmax\(0,1fr\)\]/);
    expect(html).toMatch(/<section class="[^"]*\bxl:col-start-1\b[^"]*"[^>]*aria-label="Estación seleccionada"/);
    expect(html).not.toMatch(/xl:absolute|--ficha-x/);
    expect(html).toMatch(/class="[^"]*\bficha-detalle\b[^"]*\bxl:hidden\b/);
    expect(readFileSync('src/components/ilustraciones/MapaTramo.astro', 'utf8')).toMatch(/\.maqueta \{ max-height: calc\(100svh - 14rem\)/);
  });
});
