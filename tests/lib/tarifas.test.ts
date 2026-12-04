import { describe, expect, it } from 'vitest';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { cabinasDelCuadro, iconoDeTarifa, publico, rigeYPagoEnVia, tarifaDestacada, tarifasParaCabina } from '@/lib/tarifas';

describe('tarifas', async () => {
  const t = await fuenteLocalJson.tarifario();
  const tramo = await fuenteLocalJson.tramo();
  it('sin excepciones, TelePASE y manual salen del cuadro general', () => {
    const filas = tarifasParaCabina(t, 'franck');
    expect(filas[0]).toMatchObject({ categoria: 'cat-1', telepaseSinIva: 1529.01, manualSinIva: 1529.01, telepaseConIva: 1850.1, manualConIva: 1850.1 });
  });
  it('una excepción por cabina reemplaza solo esa categoría; manual sin dato hereda el de TelePASE', () => {
    const conEx = { ...t, excepciones: [{ cabina: 'franck', categoria: 'cat-1', montoSinIva: 2000 }] };
    expect(tarifasParaCabina(conEx, 'franck')[0]).toMatchObject({ telepaseSinIva: 2000, manualSinIva: 2000 });
    expect(tarifasParaCabina(conEx, 'carcarana')[0]).toMatchObject({ telepaseSinIva: 1529.01 });
    const manualNulo = { ...t, tarifas: [{ ...t.tarifas[0]!, montoManualSinIva: null }] };
    expect(tarifasParaCabina(manualNulo, 'franck')[0]!.manualSinIva).toBeNull();
  });
  // Con excepción, el `montoConIva` que publicó el sistema es el del cuadro general: si se arrastrara, la tabla
  // mostraría el precio al público de la general y justo debajo el sin IVA de la excepción.
  it('una excepción también manda sobre el con-IVA: no se arrastra el del cuadro general', () => {
    const conEx = {
      ...t,
      tarifas: [{ ...t.tarifas[0]!, montoConIva: 1500.5 }, ...t.tarifas.slice(1)],
      excepciones: [{ cabina: 'franck', categoria: 'cat-1', montoSinIva: 2000 }],
    };
    expect(tarifasParaCabina(conEx, 'franck')[0]).toMatchObject({ telepaseSinIva: 2000, telepaseConIva: 2420, manualConIva: 2420 });
    expect(tarifasParaCabina(conEx, 'carcarana')[0]).toMatchObject({ telepaseSinIva: 1529.01, telepaseConIva: 1500.5, manualConIva: 1500.5 });
  });
  it('mismo sin IVA en las dos columnas = mismo precio al público, aunque el con-IVA del sistema no siga el redondeo', () => {
    const desparejo = { ...t, tarifas: [{ ...t.tarifas[0]!, montoSinIva: 1399, montoManualSinIva: 1399, montoConIva: 1692.79 }] };
    expect(tarifasParaCabina(desparejo)[0]).toMatchObject({ telepaseConIva: 1692.79, manualConIva: 1692.79 });
  });
  it('sin IVA distinto en cada columna: cada una con su propio precio al público', () => {
    const distinto = { ...t, tarifas: [{ ...t.tarifas[0]!, montoSinIva: 1000, montoManualSinIva: 2000, montoConIva: undefined }] };
    expect(tarifasParaCabina(distinto)[0]).toMatchObject({ telepaseConIva: 1210, manualConIva: 2420 });
    const manualNulo = { ...t, tarifas: [{ ...t.tarifas[0]!, montoManualSinIva: null }] };
    expect(tarifasParaCabina(manualNulo)[0]!.manualConIva).toBeNull();
  });
  // Bug #1 (spec §4.4): el sistema calcula todos los precios con IVA con el redondeo del cuadro (hoy, al centavo) y la
  // web los usa cuando vienen. Su propia cuenta (al peso) queda solo para los archivos locales, que no los traen.
  it('una excepción usa el precio con IVA del sistema: 1850,10 al centavo, no 1850', () => {
    const conEx = { ...t, excepciones: [{ cabina: 'franck', categoria: 'cat-1', montoSinIva: 1529.01, montoConIva: 1850.1 }] };
    const filas = tarifasParaCabina(conEx, 'franck');
    expect(filas[0]).toMatchObject({ telepaseSinIva: 1529.01, telepaseConIva: 1850.1, manualConIva: 1850.1 });
  });
  it('sin el precio del sistema, la cuenta de siempre (al peso)', () => {
    const conEx = { ...t, excepciones: [{ cabina: 'franck', categoria: 'cat-1', montoSinIva: 1529.01 }] };
    expect(tarifasParaCabina(conEx, 'franck')[0]).toMatchObject({ telepaseConIva: 1850, manualConIva: 1850 });
  });
  // 1600,01 × 1,21 = 1936,0121: al centavo 1936,01 y al peso 1936. Con 1600 justos las dos cuentas dan 1936 y la
  // prueba no distinguiría si se usó el precio del sistema.
  it('el pago en la vía propio usa montoManualConIva cuando viene', () => {
    const propio = { ...t, tarifas: [{ ...t.tarifas[0]!, montoManualSinIva: 1600.01, montoManualConIva: 1936.01 }] };
    const fila = tarifasParaCabina(propio, 'franck')[0]!;
    expect(fila).toMatchObject({ telepaseConIva: 1850.1, manualSinIva: 1600.01, manualConIva: 1936.01 });
    // Como `montoConIva`, el del contrato no llega a la fila: la UI lee siempre los campos resueltos.
    expect(fila).not.toHaveProperty('montoManualConIva');
    const sinSistema = { ...t, tarifas: [{ ...t.tarifas[0]!, montoManualSinIva: 1600.01 }] };
    expect(tarifasParaCabina(sinSistema, 'franck')[0]!.manualConIva).toBe(1936);
  });
  it('una excepción con pago en la vía propio usa su montoManualConIva, y no arrastra el del cuadro general', () => {
    const excepcion = { cabina: 'franck', categoria: 'cat-1', montoSinIva: 1529.01, montoConIva: 1850.1, montoManualSinIva: 1600.01, montoManualConIva: 1936.01 };
    expect(tarifasParaCabina({ ...t, excepciones: [excepcion] }, 'franck')[0]).toMatchObject({ telepaseConIva: 1850.1, manualConIva: 1936.01 });
    // El general trae su propio precio en la vía con IVA; la excepción de franck no trae el suyo: se calcula, no se hereda.
    const general = { ...t.tarifas[0]!, montoManualSinIva: 1600.01, montoManualConIva: 1936.01 };
    const conEx = { ...t, tarifas: [general], excepciones: [{ cabina: 'franck', categoria: 'cat-1', montoSinIva: 2000, montoManualSinIva: 3000 }] };
    expect(tarifasParaCabina(conEx, 'franck')[0]).toMatchObject({ telepaseConIva: 2420, manualConIva: 3630 });
    expect(tarifasParaCabina(conEx, 'carcarana')[0]).toMatchObject({ telepaseConIva: 1850.1, manualConIva: 1936.01 });
  });
  it('publico: el del sistema si viene; si no, redondeo al peso', () => {
    expect(publico(1239.67, undefined, 0.21)).toBe(1500);
    expect(publico(1239.67, 1500.5, 0.21)).toBe(1500.5);
    expect(publico(null, undefined, 0.21)).toBeNull();
  });
  it('destacada: la categoría marcada, o la primera', () => {
    expect(tarifaDestacada(t).categoria).toBe('cat-1');
    expect(tarifaDestacada({ ...t, categoriaDestacada: undefined }).categoria).toBe('cat-1');
  });
  it('cabinasDelCuadro: las listadas; sin lista, todas las operativas', () => {
    expect(cabinasDelCuadro(t, tramo.cabinas).map((c) => c.slug)).toEqual(['carcarana', 'james-craik', 'franck']);
    expect(cabinasDelCuadro({ ...t, cabinas: undefined }, tramo.cabinas).map((c) => c.slug).sort()).toEqual(['carcarana', 'franck', 'james-craik']);
  });
  // W7 (M8 de la revisión final): sin monto en la destacada no hay qué comparar. La frase decía «igual con TelePASE que
  // con pago en la vía» porque los dos vacíos daban iguales. Hoy no se ve (la tarjeta no se dibuja sin monto), pero la
  // frase no puede afirmar una igualdad de precios que no existen.
  it('rigeYPagoEnVia: con la destacada sin monto, solo dónde rige', () => {
    const sinMonto = { ...t, tarifas: t.tarifas.map((f) => (f.categoria === tarifaDestacada(t).categoria ? { ...f, montoSinIva: null, montoConIva: null, montoManualSinIva: null, montoManualConIva: null } : f)) };
    expect(rigeYPagoEnVia(sinMonto, tramo.cabinas)).toBe('Rige en Carcarañá, James Craik y Franck.');
    expect(rigeYPagoEnVia({ ...sinMonto, cabinas: [] }, tramo.cabinas)).toBe('');
    expect(rigeYPagoEnVia(t, tramo.cabinas)).toBe('Rige en Carcarañá, James Craik y Franck; igual con TelePASE que con pago en la vía.');
  });
  it('iconoDeTarifa: el explícito, o el legado por categoría, o auto', () => {
    expect(iconoDeTarifa({ categoria: 'cat-1', nombre: 'x', descripcion: 'x', montoSinIva: 1, icono: 'camion-7' })).toBe('camion-7');
    expect(iconoDeTarifa({ categoria: 'cat-1', nombre: 'x', descripcion: 'x', montoSinIva: 1 })).toBe('moto');
    expect(iconoDeTarifa({ categoria: 'otra', nombre: 'x', descripcion: 'x', montoSinIva: 1 })).toBe('auto');
  });
});
