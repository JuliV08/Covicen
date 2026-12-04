import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { esquemaTramo, type Tramo } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { levantarApiDePrueba, type ApiDePrueba } from '../../scripts/api-de-prueba.ts';
import { tramoDelArmado } from '../../scripts/lib/datos-del-armado.ts';
import { pieDeLaImagen } from '../../scripts/lib/og.ts';

// Bug #1 (spec §5.3 y §8): los scripts que corren fuera de Astro (los controles de verificar.ts y la imagen para redes)
// leen el tramo del mismo lugar que el armado. Si lo leyeran de otro lado, controlarían o dibujarían otro tramo.
const carpetas: string[] = [];
const apis: ApiDePrueba[] = [];
afterEach(async () => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
  for (const a of apis.splice(0)) await a.cerrar();
});
const apiConTramo = async (tramo: unknown) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'covicen-tramo-'));
  carpetas.push(carpeta);
  writeFileSync(join(carpeta, 'tramo.json'), JSON.stringify(tramo));
  const api = await levantarApiDePrueba({ puerto: 0, carpeta });
  apis.push(api);
  return api;
};
const fixture = (): Tramo => JSON.parse(readFileSync('tests/fixtures/api/tramo.json', 'utf8')) as Tramo;

describe('tramoDelArmado', () => {
  it('en modo local lee src/content/tramo.json, el mismo que usa el armado', async () => {
    expect(await tramoDelArmado({ FUENTE_DATOS: '' })).toEqual(await fuenteLocalJson.tramo());
    expect(await tramoDelArmado({ FUENTE_DATOS: 'local' })).toEqual(await fuenteLocalJson.tramo());
  });

  it('en modo API lo pide a la API y lo valida con el contrato', async () => {
    const api = await apiConTramo({ ...fixture(), km: 700.5 });
    const tramo = await tramoDelArmado({ FUENTE_DATOS: 'api', API_URL: `${api.url}/` });
    expect(tramo.km).toBe(700.5);
    expect(tramo).toEqual(esquemaTramo.parse({ ...fixture(), km: 700.5 }));
  });

  it('un tramo que no cumple el contrato no pasa, y dice qué campo', async () => {
    const api = await apiConTramo({ ...fixture(), km: -1 });
    await expect(tramoDelArmado({ FUENTE_DATOS: 'api', API_URL: api.url })).rejects.toThrow(/no cumple el contrato:\n\s+km:/);
  });

  it('en modo API sin API_URL, lo dice igual que el armado', async () => {
    await expect(tramoDelArmado({ FUENTE_DATOS: 'api', API_URL: '' })).rejects.toThrow('FUENTE_DATOS=api exige API_URL');
  });
});

describe('la imagen para redes', () => {
  const svg = readFileSync('src/assets/marca/og.svg', 'utf8');

  it('el dibujo ya no trae el largo ni las rutas escritos', () => {
    expect(svg).not.toMatch(/679|RN \d/);
  });

  it('con el tramo de hoy, el pie dice lo mismo que decía', async () => {
    const tramo = await fuenteLocalJson.tramo();
    expect(pieDeLaImagen(svg, tramo)).toContain('>Tramo Centro de la Red Federal de Concesiones · RN 9 · RN 19 · RN 34 · 679 km</text>');
  });

  it('con otro largo y otras rutas, el pie las sigue', async () => {
    const tramo = await fuenteLocalJson.tramo();
    const otro = { ...tramo, km: 700.5, rutas: tramo.rutas.filter((r) => r.nombre !== 'RN 34') };
    expect(pieDeLaImagen(svg, otro)).toContain('>Tramo Centro de la Red Federal de Concesiones · RN 9 · RN 19 · 701 km</text>');
  });

  it('un dibujo sin los lugares del dato no se arma a ciegas', async () => {
    const tramo = await fuenteLocalJson.tramo();
    expect(() => pieDeLaImagen('<svg><text>679 km</text></svg>', tramo)).toThrow('og.svg');
  });
});
