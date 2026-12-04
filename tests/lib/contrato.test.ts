import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { esquemaNovedadApi, esquemaNovedadColeccion, esquemaPaginaNovedades, esquemaPortada, esquemaReglas, esquemaSello, esquemaTarifario } from '@/lib/datos/esquemas';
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

// Bordes del contrato (revisión de W1). Cada uno arranca de un objeto que pasa, para que el `false` se deba a lo que se
// rompe y no a otro campo.
describe('bordes del contrato', () => {
  const novedad = {
    slug: '2026-11-24-peaje-sur',
    titulo: 'Peaje sur',
    fecha: '2026-11-24',
    resumen: 'Resumen.',
    etiquetas: ['Peajes'],
    destacada: false,
    cuerpo: 'Texto.',
    portada: null,
    version: 'a1b2c3d4e5f6',
  };
  const frase = { patron: 'a confirmar', banderas: 'i', motivo: 'Dice «a confirmar».' };
  const reglas = { armadoEn: '2026-11-24T06:07:12.000Z', frases: [frase], rutas: ['/', '/tarifas/'] };
  const sello = { armadoEn: '2026-11-24T06:07:12.000Z', fuente: 'api', colecciones: { novedades: { 'peaje-sur': 'a1b2c3d4e5f6' } } };

  it('los objetos de partida pasan', () => {
    expect(esquemaNovedadApi.safeParse(novedad).success).toBe(true);
    expect(esquemaReglas.safeParse(reglas).success).toBe(true);
    expect(esquemaSello.safeParse(sello).success).toBe(true);
  });

  it('una novedad de la API sin la clave portada no pasa (sin foto es null, no ausente)', () => {
    const { portada: _portada, ...sinPortada } = novedad;
    expect(esquemaNovedadApi.safeParse(sinPortada).success).toBe(false);
  });

  it('las reglas no admiten la bandera g', () => {
    expect(esquemaReglas.safeParse({ ...reglas, frases: [{ ...frase, banderas: 'g' }] }).success).toBe(false);
  });

  it('las reglas no admiten una ruta que no empiece con barra', () => {
    expect(esquemaReglas.safeParse({ ...reglas, rutas: ['/', 'tarifas/'] }).success).toBe(false);
  });

  it('armadoEn va en UTC con Z, como lo escribe toISOString: con +00:00 no pasa', () => {
    expect(esquemaSello.safeParse({ ...sello, armadoEn: '2026-11-24T06:07:12.000+00:00' }).success).toBe(false);
    expect(esquemaReglas.safeParse({ ...reglas, armadoEn: '2026-11-24T06:07:12.000+00:00' }).success).toBe(false);
  });
});

// Los tres precios con IVA que suma el sistema (bug #1, spec §4.4). Mismo tipo que `montoConIva`: positivo, o null
// cuando el monto sin IVA es null.
describe('precios con IVA del sistema en el tarifario', () => {
  const base = JSON.parse(readFileSync('src/content/tarifario.json', 'utf8')) as Record<string, unknown> & { tarifas: Record<string, unknown>[] };
  const tarifa = { ...base.tarifas[0]!, montoManualSinIva: 1600.01, montoManualConIva: 1936.01 };
  const excepcion = { cabina: 'franck', categoria: 'cat-1', montoSinIva: 1529.01, montoConIva: 1850.1, montoManualSinIva: 1600.01, montoManualConIva: 1936.01 };
  const con = (t: Record<string, unknown>, e: Record<string, unknown>) => ({ ...base, tarifas: [t], excepciones: [e] });

  it('acepta los tres y los conserva', () => {
    const r = esquemaTarifario.parse(con(tarifa, excepcion));
    expect(r.tarifas[0]!.montoManualConIva).toBe(1936.01);
    expect(r.excepciones![0]).toMatchObject({ montoConIva: 1850.1, montoManualConIva: 1936.01 });
  });

  it('acepta null en los tres (sin valor en la vía, o excepción sin monto)', () => {
    const r = esquemaTarifario.safeParse(
      con({ ...tarifa, montoManualSinIva: null, montoManualConIva: null }, { ...excepcion, montoSinIva: null, montoConIva: null, montoManualSinIva: null, montoManualConIva: null }),
    );
    expect(r.success).toBe(true);
  });

  it('rechaza un precio con IVA negativo en cualquiera de los tres', () => {
    expect(esquemaTarifario.safeParse(con({ ...tarifa, montoManualConIva: -1936.01 }, excepcion)).success).toBe(false);
    expect(esquemaTarifario.safeParse(con(tarifa, { ...excepcion, montoConIva: -1850.1 })).success).toBe(false);
    expect(esquemaTarifario.safeParse(con(tarifa, { ...excepcion, montoManualConIva: -1936.01 })).success).toBe(false);
  });

  it('el archivo local, que no los trae, sigue pasando', () => {
    expect(esquemaTarifario.safeParse(base).success).toBe(true);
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

  // Bug #1 (spec §4.4): los tres precios con IVA que suma el sistema son opcionales, porque los archivos del modo local
  // no los traen.
  it('los precios con IVA nuevos de la tarifa y de las excepciones son opcionales', () => {
    const tarifario = exportarContrato().tarifario as {
      properties: {
        tarifas: { items: { required: string[]; properties: Record<string, unknown> } };
        excepciones: { items: { required: string[]; properties: Record<string, unknown> } };
      };
    };
    const tarifa = tarifario.properties.tarifas.items;
    expect(tarifa.properties).toHaveProperty('montoManualConIva');
    expect(tarifa.required).not.toContain('montoManualConIva');
    const excepcion = tarifario.properties.excepciones.items;
    for (const campo of ['montoConIva', 'montoManualConIva']) {
      expect(excepcion.properties).toHaveProperty(campo);
      expect(excepcion.required).not.toContain(campo);
    }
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
