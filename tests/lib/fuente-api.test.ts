import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esquemaTarifario, esquemaTramo } from '../../src/lib/datos/esquemas';
import { fuenteApi, leerApi } from '../../src/lib/datos/fuentes/api';

// Fixtures capturados de la API real del sistema (demo local) el 2026-11-30, cuando la demo pasó a ser la importación
// de los archivos de la web (bug #1, F1): dicen lo mismo que src/content.
const fixture = (nombre: string) => JSON.parse(readFileSync(`tests/fixtures/api/${nombre}.json`, 'utf8'));

const responder = (cuerpo: unknown, status = 200) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } }),
  );

afterEach(() => vi.restoreAllMocks());

describe('fuenteApi', () => {
  it('los fixtures capturados de la API cumplen el contrato', () => {
    esquemaTramo.parse(fixture('tramo'));
    esquemaTarifario.parse(fixture('tarifario'));
  });

  it('tarifario() devuelve datos validados, con el monto con IVA que manda el sistema', async () => {
    responder(fixture('tarifario'));
    const t = await fuenteApi.tarifario();
    // 1529,01 × 1,21 da 1850,00: el 1850,10 es el que publica el sistema, y la web no lo recalcula.
    const auto = t.tarifas.find((x) => x.categoria === 'cat-1');
    expect(auto?.montoSinIva).toBe(1529.01);
    expect(auto?.montoConIva).toBe(1850.1);
    expect(t.moneda).toBe('ARS');
  });

  it('tramo() devuelve cabinas con freeFlow y el mapa', async () => {
    responder(fixture('tramo'));
    const tramo = await fuenteApi.tramo();
    expect(tramo.cabinas.length).toBeGreaterThan(0);
    expect(typeof tramo.cabinas[0].freeFlow).toBe('boolean');
    expect(tramo.cabinas[0].mapa).toHaveProperty('x');
  });

  it('pide la URL de la API configurada', async () => {
    const espia = responder(fixture('tarifario'));
    await fuenteApi.tarifario();
    expect(String(espia.mock.calls[0][0])).toMatch(/\/api\/v1\/tarifario\/$/);
  });

  it('rompe con mensaje claro si el servidor devuelve otra forma', async () => {
    responder({ tarifas: 'no' });
    await expect(fuenteApi.tarifario()).rejects.toThrow(
      /FuenteApi: la respuesta de \/api\/v1\/tarifario\/ no cumple el contrato/,
    );
  });

  it('rompe ante 404 (sin cuadro vigente): no se publica basura', async () => {
    responder({ detail: 'No hay un cuadro tarifario vigente para esa fecha.' }, 404);
    await expect(fuenteApi.tarifario()).rejects.toThrow(/respondió 404/);
  });

  it('rompe con mensaje claro si no hay conexión', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    await expect(fuenteApi.tramo()).rejects.toThrow(/no se pudo conectar/);
  });

  // Un proxy o una página de mantenimiento contestan 200 con HTML: el armado tiene que decir qué pasó, no tirar el
  // «SyntaxError: Unexpected token '<'» de JSON.parse, que no dice ni qué pedido falló.
  it('una respuesta que no es JSON lo dice claro, con la ruta, y no como SyntaxError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>mantenimiento</html>', { status: 200 }));
    const error = await fuenteApi.tarifario().then(() => null, (e: unknown) => e as Error);
    expect(error).not.toBeInstanceOf(SyntaxError);
    expect(error?.message).toMatch(/FuenteApi: la respuesta de \/api\/v1\/tarifario\/ no cumple el contrato: no es JSON/);
    expect(error?.message).toContain('<html>mantenimiento');
  });

  // El mismo lector para el tramo, el tarifario y las novedades (lib/datos/fuentes/novedades-api.ts): la API entra por
  // parámetro, así cada uno dice a cuál le pide.
  it('leerApi pide a la API que le pasan y valida con el esquema', async () => {
    const espia = responder(fixture('tramo'));
    const tramo = await leerApi('https://otra.api.test', '/api/v1/tramo/', esquemaTramo);
    expect(String(espia.mock.calls[0]![0])).toBe('https://otra.api.test/api/v1/tramo/');
    expect(tramo.cabinas.length).toBeGreaterThan(0);
  });

  it('los textos del sistema llegan como texto (el contrato no los filtra; el componente los escapa)', async () => {
    responder({ ...fixture('tarifario'), avisos: ['<img src=x onerror=alert(1)>'] });
    const t = await fuenteApi.tarifario();
    expect(t.avisos[0]).toContain('<img');
  });
});
