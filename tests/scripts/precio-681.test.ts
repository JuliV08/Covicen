import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterAll, describe, expect, it, vi } from 'vitest';
import PreguntasFrecuentes from '@/pages/preguntas-frecuentes.astro';
import Tarifas from '@/pages/tarifas.astro';
import { NUMERO_681 } from '../../scripts/lib/reglas.ts';

// W6 (30/11/2026), de punta a punta: un cuadro homologado con la categoría destacada en $1.681,90 con IVA (1390 sin
// IVA × 1,21) se arma y pasa verificar. Con `\b681\b` no pasaba: el 681 de «1.681,90» frenaba el armado, y el sistema
// (que revisa cada precio del cuadro tal como lo escribe la web) no lo dejaba publicar.
// Las páginas son las de verdad, con el tarifario de los archivos cambiado solo en ese monto (vi.mock se eleva por
// encima de los imports: las páginas ya se cargan así). Tarifas trae la tabla y Preguntas frecuentes, la 03 con el
// precio de la destacada.
vi.mock('@/lib/datos/fuentes/local-json', async (original) => {
  const real = await original<typeof import('@/lib/datos/fuentes/local-json')>();
  return {
    ...real,
    fuenteLocalJson: {
      ...real.fuenteLocalJson,
      tarifario: async () => {
        const t = await real.fuenteLocalJson.tarifario();
        return { ...t, tarifas: t.tarifas.map((f) => (f.categoria === t.categoriaDestacada ? { ...f, montoSinIva: 1390, montoConIva: 1681.9, montoManualSinIva: 1390 } : f)) };
      },
    },
  };
});

const carpetas: string[] = [];
afterAll(() => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
});

const render = async (Pagina: unknown, url: string) =>
  (await AstroContainer.create()).renderToString(Pagina as never, { request: new Request(`https://covicen.test${url}`) });

describe('un precio de $1.681,90 con IVA arma y pasa verificar', { timeout: 60_000 }, () => {
  it('Tarifas y Preguntas frecuentes lo publican y verificar no frena por el 681', async () => {
    const paginas = {
      'tarifas/index.html': await render(Tarifas, '/tarifas/'),
      'preguntas-frecuentes/index.html': await render(PreguntasFrecuentes, '/preguntas-frecuentes/'),
    };
    for (const [pagina, html] of Object.entries(paginas)) expect(html, pagina).toMatch(/\$\s?1\.681,90/);
    expect(paginas['preguntas-frecuentes/index.html']).toMatch(/\$\s?1\.681,90 por auto \(categoría 1\) con IVA incluido/);

    const dist = mkdtempSync(join(tmpdir(), 'covicen-precio-681-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    for (const [ruta, html] of Object.entries({ 'index.html': '<!doctype html><html lang="es-AR"><head><title>x</title></head><body><h1>x</h1></body></html>', ...paginas })) {
      mkdirSync(dirname(join(dist, ruta)), { recursive: true });
      writeFileSync(join(dist, ruta), html);
    }
    const r = spawnSync(process.execPath, ['scripts/verificar.ts', dist], {
      encoding: 'utf8',
      env: { ...process.env, FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' },
    });
    // Un armado de tres páginas falla por otras cosas (faltan páginas, el sitemap): lo que importa es que verificar
    // llegó a la lista de fallos y que el 681 no está.
    expect(r.stderr).toMatch(/\d+ fallo\(s\):/);
    expect(r.stderr).not.toContain(`contiene ${NUMERO_681}`);
    expect(r.stderr).not.toMatch(/contiene \/[^\n]*681/);
  });
});
