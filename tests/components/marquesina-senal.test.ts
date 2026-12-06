import { readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';
import Marquesina from '@/components/Marquesina.astro';

// El estado de la traza está prendido en la web desde diciembre de 2026. Acá se prueba la cinta con los avisos fijos, sin los incidentes.
// Con los interruptores prendidos lo prueba tests/components/marquesina-incidentes.test.ts.
vi.mock('@/lib/publicado', async (original) => {
  const real = await original<typeof import('@/lib/publicado')>();
  return { publicado: Object.freeze({ ...real.publicado, estadoDeLaTraza: false }) };
});
vi.mock('@/lib/datos/capacidades', async (original) => {
  const real = await original<typeof import('@/lib/datos/capacidades')>();
  return { ...real, capacidades: { ...real.capacidades, estadoRutasEnVivo: false } };
});

// La cinta rediseñada «señal de ruta» (05/10/2026, fase B): pestaña azul con chevrón, como las señales informativas de
// las rutas argentinas (Corresur usa un bloque amarillo); la pestaña es el freno, sin botón aparte a la derecha.
const avisos = [
  { id: 'a', texto: 'Consultá el cuadro tarifario vigente.', tono: 'info', url: '/tarifas' },
  { id: 'b', texto: 'Emergencias en la ruta: llamá al 140.', tono: 'vial' },
];
const render = async () => (await AstroContainer.create()).renderToString(Marquesina as never, { props: { avisos } });
const fuente = readFileSync('src/components/Marquesina.astro', 'utf8');

describe('la cinta «señal de ruta»', () => {
  it('la pestaña lleva el freno adentro y el rótulo; no hay otro botón', async () => {
    const html = await render();
    const pestana = /<div class="marquesina-etiqueta[^"]*"[^>]*>[\s\S]*?<\/div>/.exec(html)?.[0] ?? '';
    expect(pestana).toMatch(/<button[^>]*data-pausa/);
    expect(pestana).toContain('Avisos');
    expect(html.match(/<button/g)?.length).toBe(1);
  });
  it('el punto va solo en los avisos de emergencia', async () => {
    const html = await render();
    expect(html.match(/class="marquesina-punto/g)?.length).toBe(html.match(/class="marquesina-grupo"/g)?.length); // uno por copia de la pista
  });
  it('la pestaña es azul de marca con texto blanco y punta de chevrón; nada de amarillo', () => {
    const etiqueta = /\.marquesina-etiqueta \{([^}]*)\}/.exec(fuente)?.[1] ?? '';
    expect(etiqueta).toContain('background: var(--color-marca-700)');
    expect(etiqueta).toContain('color: var(--color-sobre-marca)');
    expect(etiqueta).toContain('clip-path: polygon(');
    expect(etiqueta).not.toContain('--color-vial');
  });
  // 05/10/2026, Juli: «a la hora de despausar, se despausa hasta que saco el mouse […] estoy obligado a dejar el mouse
  // puesto en el botón de AVISOS o a refrescar». El clic deja el foco en la pestaña; con `:focus-within` la cinta
  // quedaba frenada para siempre al salir con el mouse. El foco frena solo si es de teclado (`:focus-visible`).
  it('un clic con el mouse no deja la cinta frenada: el foco frena solo si es de teclado', () => {
    expect(fuente).toMatch(/\.marquesina:has\(:focus-visible\) \.marquesina-cinta/);
    expect(fuente).not.toMatch(/\.marquesina:focus-within \.marquesina-cinta/);
  });
  // Los incidentes de la traza (spec 2026-12-03) usan los mismos interruptores que el estado de la traza. Si hay que
  // apagarlos, la cinta tiene que salir como antes: sin la dirección, sin la plantilla y sin su script.
  it('con el estado de la traza apagado no trae nada de los incidentes, y sin avisos no hay cinta', async () => {
    const html = await render();
    for (const t of ['data-estado-url', 'data-plantilla-incidente', 'data-incidente', 'incidentes-cinta', 'IncidentesCinta']) expect(html, t).not.toContain(t);
    expect(/<section[^>]*\shidden[\s>=]/.test(html), 'la cinta sale escondida').toBe(false);
    const vacia = await (await AstroContainer.create()).renderToString(Marquesina as never, { props: { avisos: [] } });
    expect(vacia).not.toContain('data-marquesina');
  });
  it('el texto se desvanece en los dos bordes y los avisos se separan con marcas de carril', () => {
    expect(/\.marquesina-pista \{([^}]*)\}/.exec(fuente)?.[1]).toMatch(/mask-image: linear-gradient\(90deg, transparent/);
    expect(fuente).toMatch(/\.marquesina-item::before \{[^}]*repeating-linear-gradient/);
    expect(fuente).not.toMatch(/\.marquesina-item \+ \.marquesina-item \{[^}]*border-inline-start/);
  });
});
