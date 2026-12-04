import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unaSolaLectura } from '@/lib/datos/una-lectura';

// W7 (M5 de la revisión final): con la API, cada página pedía el tramo y el tarifario de nuevo (un armado hacía 17 pedidos
// del tramo y 8 del tarifario). Si Covicen guardaba un cambio en el medio, unas páginas salían con el dato viejo y otras
// con el nuevo. Ahora se lee una sola vez por armado y todas las páginas usan esa lectura.
describe('unaSolaLectura', () => {
  it('lee una sola vez, aunque la pidan muchas veces y al mismo tiempo', async () => {
    const leer = vi.fn(async () => ({ km: 679.03, rutas: ['RN 9'] }));
    const tramo = unaSolaLectura(leer);
    await Promise.all([tramo(), tramo(), tramo()]);
    await tramo();
    expect(leer).toHaveBeenCalledTimes(1);
  });

  // Antes cada pedido traía un objeto nuevo, así que una página podía ordenar o cambiar lo suyo sin tocar el de otra. Con
  // una sola lectura eso se mantiene: cada una recibe su copia.
  it('cada pedido recibe su copia: lo que uno cambia no le llega al siguiente', async () => {
    const tramo = unaSolaLectura(async () => ({ km: 679.03, rutas: ['RN 9'] }));
    const primera = await tramo();
    primera.km = 1;
    primera.rutas.push('RN 34');
    expect(await tramo()).toEqual({ km: 679.03, rutas: ['RN 9'] });
  });

  // La política no cambia (spec: «No se publica la web sin datos»): una lectura que falla frena el armado con su mensaje.
  // No se reintenta, así el armado no sale con unas páginas leídas y otras no.
  it('si la lectura falla, falla igual para todos y no se reintenta', async () => {
    const leer = vi.fn(async () => {
      throw new Error('FuenteApi: no se pudo conectar a https://api.covicen.test/api/v1/tramo/');
    });
    const tramo = unaSolaLectura(leer);
    await expect(tramo()).rejects.toThrow('FuenteApi: no se pudo conectar');
    await expect(tramo()).rejects.toThrow('FuenteApi: no se pudo conectar');
    expect(leer).toHaveBeenCalledTimes(1);
  });
});

describe('datos con FUENTE_DATOS=api: un pedido por armado', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('el tramo y el tarifario se piden una vez cada uno, aunque los lean las páginas y las preguntas frecuentes', async () => {
    vi.stubEnv('FUENTE_DATOS', 'api');
    vi.stubEnv('API_URL', 'https://api.covicen.test');
    vi.resetModules();
    const respuesta = (nombre: string) => new Response(readFileSync(`tests/fixtures/api/${nombre}.json`, 'utf8'), { status: 200 });
    const espia = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => respuesta(String(url).includes('/tramo/') ? 'tramo' : 'tarifario'));
    const { datos } = await import('@/lib/datos');
    await Promise.all([datos.tramo(), datos.tarifario(), datos.faq(), datos.tramo()]);
    await datos.faq();
    await datos.tarifario();
    expect(espia.mock.calls.map(([url]) => String(url)).sort()).toEqual([
      'https://api.covicen.test/api/v1/tarifario/',
      'https://api.covicen.test/api/v1/tramo/',
    ]);
  });
});
