import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import MapaTramo from '@/components/ilustraciones/MapaTramo.astro';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const listar = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? listar(p) : [p]; });
const archivos = ['src/components', 'src/pages', 'src/layouts', 'src/styles'].flatMap(listar).map((p) => p.replace(/\\/g, '/')).filter((p) => /\.(astro|css)$/.test(p));
const lineasCon = (archivo: string, re: RegExp) => readFileSync(archivo, 'utf8').split('\n').map((l, i) => (re.test(l) ? `${archivo}:${i + 1}: ${l.trim()}` : null)).filter(Boolean) as string[];

// Pliego 61.7: cuerpo ≥ 14 px en contenido, 12 px solo en anotaciones (clase .anotacion) y volantas (.eyebrow: una
// volanta es una anotación por definición), sin justificado, enlaces subrayados.
// "Menor a 12 px" = hasta 0,749rem o hasta 11px; 0,75rem (= 12 px) es válido, pero solo en esas dos clases.
const menorA12px = String.raw`0\.[0-6]\d*rem|0\.7[0-4]\d*rem|0\.7rem\b|1[01]px|[0-9]px`;
describe('legibilidad (pliego 61.7)', () => {
  it('no hay tamaños menores a 12 px', () => {
    const culpables = archivos.flatMap((a) => lineasCon(a, new RegExp(String.raw`text-\[(${menorA12px})\]|font-size:\s*(${menorA12px})\b`)));
    expect(culpables, culpables.join('\n')).toEqual([]);
  });
  it('text-xs (12 px) solo en anotaciones', () => {
    const culpables = archivos.flatMap((a) => lineasCon(a, /\btext-xs\b/)).filter((l) => !/\banotacion\b/.test(l));
    expect(culpables, culpables.join('\n')).toEqual([]);
  });
  // Misma regla del lado del CSS: sin esto, `font-size: 0.75rem` a mano se cuela sin marcar el texto como anotación.
  it('los 12 px escritos en CSS (0,75rem) solo en .anotacion o .eyebrow', () => {
    const culpables = archivos
      .flatMap((a) => lineasCon(a, /font-size:\s*0\.75rem|text-\[0\.75rem\]|text-\[12px\]/))
      .filter((l) => !/\b(anotacion|eyebrow)\b/.test(l));
    expect(culpables, culpables.join('\n')).toEqual([]);
  });
  // El mapa es un SVG que se escala, pero desde el 22/12/2026 su texto va adentro de `.fijo`, con la escala inversa: los
  // font-size son píxeles de pantalla de verdad, con cualquier ancho y cualquier acercamiento. Se piden 14.
  it('el texto del mapa mide 14 px o más en pantalla, y está todo adentro de .fijo', async () => {
    const estilo = /<style>([\s\S]*)<\/style>/.exec(readFileSync('src/components/ilustraciones/MapaTramo.astro', 'utf8'))?.[1] ?? '';
    const tamanos = [...estilo.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(tamanos.length).toBeGreaterThan(3);
    expect(Math.min(...tamanos)).toBeGreaterThanOrEqual(14);
    // En la vista de todo el mapa, los escudos se achican un poco.
    const escudo = Number(/\.ruta-etiqueta \{ font-size: (\d+)px/.exec(estilo)?.[1]);
    expect(escudo * Number(/\.escudo \.fijo \{ transform: scale\(calc\(var\(--u\) \* ([\d.]+)\)\)/.exec(estilo)?.[1])).toBeGreaterThanOrEqual(14);
    const html = await (await AstroContainer.create()).renderToString(MapaTramo, { props: { tramo: await fuenteLocalJson.tramo() } });
    const textos = [...parseHTML(html).document.querySelectorAll('svg text')];
    expect(textos.length).toBeGreaterThan(10);
    expect(textos.filter((t) => !t.closest('.fijo')).map((t) => t.textContent)).toEqual([]);
  });
  it('sin texto justificado', () => {
    const culpables = archivos.flatMap((a) => lineasCon(a, /text-justify|text-align:\s*justify/));
    expect(culpables).toEqual([]);
  });
  it('los enlaces de texto van subrayados por regla global y ya no existe link-crece', () => {
    const css = readFileSync('src/styles/global.css', 'utf8');
    expect(css).toMatch(/a:not\([^)]*\)[^{]*\{[^}]*text-decoration:\s*underline/);
    expect(archivos.flatMap((a) => lineasCon(a, /link-crece/))).toEqual([]);
  });
  it('los párrafos largos se separan 1,5 veces el interlineado', () => {
    expect(readFileSync('src/styles/global.css', 'utf8')).toContain('margin-block-start: 1.5lh');
  });
});
