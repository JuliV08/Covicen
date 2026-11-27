import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { esquemaNovedadColeccion, esquemaPaginaNovedades, esquemaPortada, esquemaSello } from '@/lib/datos/esquemas';
import { exportarContrato } from '../../scripts/exportar-contrato';

// Forma mínima del JSON Schema que miran los tests de abajo (sin `any`: se tipa solo lo que se lee).
type EsquemaObjeto = { type?: string; required: string[]; properties: Record<string, unknown> };

describe('contrato de las novedades, del sello y de las reglas', () => {
  it('novedades: la portada es nullable y exige alt, ancho y alto', () => {
    const pagina = exportarContrato().novedades as {
      properties: { results: { items: EsquemaObjeto & { properties: { portada: { anyOf: EsquemaObjeto[] } } } } };
    };
    const item = pagina.properties.results.items;
    expect(item.required).toEqual(expect.arrayContaining(['slug', 'titulo', 'fecha', 'resumen', 'cuerpo', 'portada', 'version']));
    const portada = item.properties.portada.anyOf.find((s) => s.type === 'object');
    expect(portada?.required).toEqual(expect.arrayContaining(['url', 'alt', 'ancho', 'alto']));
  });

  it('el fixture de la API de novedades cumple el contrato', () => {
    esquemaPaginaNovedades.parse(JSON.parse(readFileSync('tests/fixtures/api/novedades.json', 'utf8')));
  });

  it('una portada con url javascript: no pasa', () => {
    expect(esquemaPortada.safeParse({ url: 'javascript:alert(1)', alt: 'x', ancho: 1, alto: 1 }).success).toBe(false);
  });

  it('la colección acepta una novedad local sin portada ni versión', () => {
    expect(esquemaNovedadColeccion.parse({ titulo: 't', fecha: '2026-08-24', resumen: 'r' }).portada).toBeNull();
  });

  it('el sello no admite una versión vacía', () => {
    expect(esquemaSello.safeParse({ armadoEn: '2026-11-24T06:00:00.000Z', fuente: 'api', colecciones: { novedades: { a: '' } } }).success).toBe(false);
  });
});

describe('contrato exportado (docs/contrato)', () => {
  it('los JSON Schema commiteados coinciden con los esquemas Zod (si falla: pnpm contrato)', () => {
    for (const [nombre, schema] of Object.entries(exportarContrato())) {
      const enDisco = JSON.parse(readFileSync(`docs/contrato/${nombre}.schema.json`, 'utf8'));
      expect(enDisco).toEqual(schema);
    }
  });

  it('el tarifario exige lo que la landing necesita y deja opcional lo nuevo', () => {
    const tarifario = exportarContrato().tarifario as {
      required: string[];
      properties: { tarifas: { items: { required: string[]; properties: Record<string, unknown> } } };
    };
    expect(tarifario.required).toEqual(
      expect.arrayContaining(['publicadoEl', 'vigencia', 'moneda', 'alicuotaIva', 'origen', 'tarifas', 'fuente', 'avisos']),
    );
    const tarifa = tarifario.properties.tarifas.items;
    expect(tarifa.required).toEqual(expect.arrayContaining(['categoria', 'nombre', 'descripcion', 'montoSinIva']));
    expect(tarifa.required).not.toContain('montoConIva');
    expect(tarifa.properties).toHaveProperty('montoConIva');
  });

  it('la cabina admite freeFlow opcional', () => {
    const tramo = exportarContrato().tramo as {
      properties: { cabinas: { items: { required: string[]; properties: Record<string, unknown> } } };
    };
    const cabina = tramo.properties.cabinas.items;
    expect(cabina.properties).toHaveProperty('freeFlow');
    expect(cabina.required).not.toContain('freeFlow');
  });

  it('los campos nuevos del tramo y del tarifario son opcionales (el backend no está obligado a mandarlos)', () => {
    const { tramo, tarifario } = exportarContrato() as {
      tramo: { properties: { cabinas: { items: { required: string[]; properties: Record<string, unknown> } }; rutas: { items: { required: string[]; properties: Record<string, unknown> } } } };
      tarifario: { required: string[]; properties: Record<string, unknown> & { tarifas: { items: { required: string[]; properties: Record<string, unknown> } }; origen: { enum: string[] } } };
    };
    for (const campo of ['vias', 'operativa', 'sentido', 'telefono', 'horarioAtencion', 'servicios']) {
      expect(tramo.properties.cabinas.items.properties).toHaveProperty(campo);
      expect(tramo.properties.cabinas.items.required).not.toContain(campo);
    }
    for (const campo of ['pkInicial', 'pkFinal']) expect(tramo.properties.rutas.items.required).not.toContain(campo);
    for (const campo of ['resolucion', 'cabinas', 'categoriaDestacada', 'excepciones']) {
      expect(tarifario.properties).toHaveProperty(campo);
      expect(tarifario.required).not.toContain(campo);
    }
    expect(tarifario.properties.tarifas.items.required).not.toContain('montoManualSinIva');
    expect(tarifario.properties.tarifas.items.required).not.toContain('icono');
    expect(tarifario.properties.origen.enum).toEqual(['oferta', 'homologada', 'heredado']);
  });

  it('el estado de la ruta: lo nuevo es opcional y el programado exige fecha y franja', () => {
    const e = exportarContrato()['estado-ruta'] as {
      required: string[];
      properties: {
        incidentes: { items: { required: string[]; properties: Record<string, { enum?: string[] }> } };
        programados: { items: { required: string[] } };
      };
    };
    expect(e.required).toEqual(['disponible']);
    const inc = e.properties.incidentes.items;
    expect(inc.required).toEqual(expect.arrayContaining(['ruta', 'km', 'descripcion', 'severidad']));
    for (const c of ['kmHasta', 'titulo', 'desvio', 'tipo']) {
      expect(inc.properties).toHaveProperty(c);
      expect(inc.required).not.toContain(c);
    }
    expect(inc.properties.tipo!.enum).toContain('mantenimiento');
    expect(e.properties.programados.items.required).toEqual(expect.arrayContaining(['fecha', 'desde', 'hasta']));
  });
});
