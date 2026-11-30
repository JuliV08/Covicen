import { describe, expect, it } from 'vitest';
import { datos } from '@/lib/datos';
import type { Pregunta, Tarifario, Tramo } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { conDatos, datosDeLasPreguntas } from '@/lib/faq-datos';

// Bug #1 (spec §8): las preguntas frecuentes repetían a mano los km, las rutas, el precio, la fecha del cuadro y las
// estaciones. Ahora el texto lleva marcas entre llaves que se completan con el tramo y el tarifario al leerlas.
const [tramo, tarifario] = await Promise.all([fuenteLocalJson.tramo(), fuenteLocalJson.tarifario()]);

// Lo que decían los archivos el 30/11/2026, antes de pasar a marcas: con los datos de hoy, el texto armado da esto letra
// por letra.
const HOY: Record<string, string> = {
  'que-es-covicen':
    'Covicen es la concesionaria del Tramo Centro de la Red Federal de Concesiones: 679 km de rutas nacionales (RN 9, RN 19 y RN 34) en Córdoba y Santa Fe. La concesión fue adjudicada el 24 de agosto de 2026 por la Resolución 1379/2026 al consorcio integrado por AFEMA S.A., Pablo Federico e Hijos S.A. y Guido Mogetta S.A.',
  'cuanto-cuesta-el-peaje':
    'Desde el domingo 11 de octubre de 2026, $1.850,10 por auto (categoría 1) con IVA incluido, igual con TelePASE que pagando en la vía, en Carcarañá, James Craik y Franck. Las cinco categorías están en Tarifas.',
  'desde-cuando-se-cobra':
    'Desde las 00:00 del domingo 11 de octubre de 2026, en las estaciones Carcarañá, James Craik y Franck. Los valores por categoría están en Tarifas.',
  'donde-estan-los-peajes':
    'Hoy cobran tres: Carcarañá (RN 9, km 340), James Craik (RN 9, km 588) y Franck (RN 19, km 19,95). Las tres nuevas —Leones (RN 9, km 454), San Francisco (RN 19, km 120) y Totoras (RN 34, km 60)— cobran cuando Vialidad Nacional las habilite. El mapa de El tramo tiene la ficha de cada una.',
  'peajes-existentes':
    'Carcarañá, James Craik y Franck siguen operando, con el cuadro tarifario que está en Tarifas. La estación San Vicente, en la RN 34, deja de operar con el inicio de la concesión.',
};

const pregunta = (respuesta: string, p: Partial<Pregunta> = {}): Pregunta =>
  ({ slug: 'de-prueba', pregunta: '¿Qué?', respuesta, tema: 'general', orden: 1, enHome: false, ...p });
const conCabinas = (t: Tramo, cambio: (c: Tramo['cabinas'][number]) => Tramo['cabinas'][number]): Tramo => ({ ...t, cabinas: t.cabinas.map(cambio) });
const conDestacada = (t: Tarifario, cambio: Partial<Tarifario['tarifas'][number]>): Tarifario =>
  ({ ...t, tarifas: t.tarifas.map((f) => (f.categoria === (t.categoriaDestacada ?? t.tarifas[0]!.categoria) ? { ...f, ...cambio } : f)) });

describe('datosDeLasPreguntas, con los datos de hoy', () => {
  it('cada marca da lo de hoy', () => {
    expect(datosDeLasPreguntas(tramo, tarifario)).toEqual({
      'tramo.km': '679',
      'tramo.rutas': 'RN 9, RN 19 y RN 34',
      'cuadro.desde': 'domingo 11 de octubre de 2026',
      'cuadro.cabinas': 'Carcarañá, James Craik y Franck',
      'cuadro.categorias': 'cinco',
      'destacada.conIva': '$1.850,10',
      'destacada.nombre': 'categoría 1',
      'destacada.vehiculo': 'auto',
      'destacada.pagoEnVia': 'igual con TelePASE que pagando en la vía',
      'cabinas.existentes': 'Carcarañá, James Craik y Franck',
      'cabinas.operativas.cuantas': 'tres',
      'cabinas.operativas.conKm': 'Carcarañá (RN 9, km 340), James Craik (RN 9, km 588) y Franck (RN 19, km 19,95)',
      'cabinas.sinCobrar.cuantas': 'tres',
      'cabinas.sinCobrar.conKm': 'Leones (RN 9, km 454), San Francisco (RN 19, km 120) y Totoras (RN 34, km 60)',
    });
  });

  it('las cinco preguntas armadas dicen el texto de hoy, letra por letra', async () => {
    const armadas = conDatos(await fuenteLocalJson.faq(), datosDeLasPreguntas(tramo, tarifario));
    for (const [slug, texto] of Object.entries(HOY)) expect(armadas.find((p) => p.slug === slug)?.respuesta, slug).toBe(texto);
  });

  it('las cinco preguntas llevan marcas en el archivo: el dato ya no está escrito a mano', async () => {
    const crudas = await fuenteLocalJson.faq();
    for (const slug of Object.keys(HOY)) expect(crudas.find((p) => p.slug === slug)?.respuesta, slug).toMatch(/\{[\w.]+\}/);
  });

  it('`datos.faq()` devuelve las preguntas completas, sin ninguna marca', async () => {
    const preguntas = await datos.faq();
    expect(preguntas.find((p) => p.slug === 'cuanto-cuesta-el-peaje')?.respuesta).toBe(HOY['cuanto-cuesta-el-peaje']);
    for (const p of preguntas) expect(`${p.pregunta} ${p.respuesta}`, p.slug).not.toMatch(/\{[\w.áéíóúñ]+\}/);
  });
});

describe('datosDeLasPreguntas, con datos cambiados', () => {
  it('un cuadro desde el 3 de enero de 2027 dice el día de la semana', () => {
    const d = datosDeLasPreguntas(tramo, { ...tarifario, vigencia: { ...tarifario.vigencia, desde: '2027-01-03' } });
    expect(d['cuadro.desde']).toBe('domingo 3 de enero de 2027');
  });

  it('la destacada `cat-2`, con ícono de camioneta: precio, nombre y vehículo salen de ella', () => {
    const d = datosDeLasPreguntas(tramo, { ...tarifario, categoriaDestacada: 'cat-2' });
    expect(d['destacada.conIva']).toBe('$3.700,20');
    expect(d['destacada.nombre']).toBe('categoría 2');
    expect(d['destacada.vehiculo']).toBe('camioneta');
  });

  it('cada ícono se nombra como vehículo', () => {
    const vehiculos = {
      moto: 'moto',
      auto: 'auto',
      camioneta: 'camioneta',
      'camion-2': 'camión de dos ejes',
      'camion-3-4': 'camión de tres o cuatro ejes',
      'camion-5-6': 'camión de cinco o seis ejes',
      'camion-7': 'camión de siete ejes o más',
    } as const;
    for (const [icono, vehiculo] of Object.entries(vehiculos)) {
      expect(datosDeLasPreguntas(tramo, conDestacada(tarifario, { icono: icono as keyof typeof vehiculos }))['destacada.vehiculo'], icono).toBe(vehiculo);
    }
  });

  it('un precio redondo va sin centavos', () => {
    expect(datosDeLasPreguntas(tramo, conDestacada(tarifario, { montoConIva: 1900 }))['destacada.conIva']).toBe('$1.900');
  });

  it('el pago en la vía sigue a la fila resuelta: monto propio con su precio con IVA, o sin valor', () => {
    // Con el precio con IVA que manda el sistema (W1), no el calculado: 1600,01 × 1,21 da 1936,01, que no es redondo.
    const propio = conDestacada(tarifario, { montoManualSinIva: 1600.01, montoManualConIva: 1936.01 });
    expect(datosDeLasPreguntas(tramo, propio)['destacada.pagoEnVia']).toBe('con TelePASE y $1.936,01 pagando en la vía');
    expect(datosDeLasPreguntas(tramo, conDestacada(tarifario, { montoManualSinIva: null }))['destacada.pagoEnVia']).toBe('solo con TelePASE');
  });

  it('una estación sin cobrar que pasa a cobrar cambia de lista y las cantidades acompañan', () => {
    const d = datosDeLasPreguntas(conCabinas(tramo, (c) => (c.slug === 'leones' ? { ...c, operativa: true } : c)), tarifario);
    expect(d['cabinas.operativas.cuantas']).toBe('cuatro');
    expect(d['cabinas.operativas.conKm']).toBe('Carcarañá (RN 9, km 340), James Craik (RN 9, km 588), Franck (RN 19, km 19,95) y Leones (RN 9, km 454)');
    expect(d['cabinas.sinCobrar.cuantas']).toBe('dos');
    expect(d['cabinas.sinCobrar.conKm']).toBe('San Francisco (RN 19, km 120) y Totoras (RN 34, km 60)');
    // Las existentes son las de antes de la concesión: no cambian porque una nueva empiece a cobrar.
    expect(d['cabinas.existentes']).toBe('Carcarañá, James Craik y Franck');
  });

  it('una estación sin km se nombra con su ruta', () => {
    const d = datosDeLasPreguntas(conCabinas(tramo, (c) => (c.slug === 'totoras' ? { ...c, km: null } : c)), tarifario);
    expect(d['cabinas.sinCobrar.conKm']).toBe('Leones (RN 9, km 454), San Francisco (RN 19, km 120) y Totoras (RN 34)');
  });

  it('las cantidades van en letras hasta doce y en número desde trece', () => {
    const conCategorias = (n: number): Tarifario =>
      ({ ...tarifario, tarifas: Array.from({ length: n }, (_, i) => ({ ...tarifario.tarifas[0]!, categoria: `cat-${i + 1}` })) });
    expect(datosDeLasPreguntas(tramo, conCategorias(1))['cuadro.categorias']).toBe('una');
    expect(datosDeLasPreguntas(tramo, conCategorias(12))['cuadro.categorias']).toBe('doce');
    expect(datosDeLasPreguntas(tramo, conCategorias(13))['cuadro.categorias']).toBe('13');
  });

  it('el cuadro sin estaciones listadas rige en todas las que cobran', () => {
    const sinLista: Tarifario = { ...tarifario };
    delete sinLista.cabinas;
    const t =conCabinas(tramo, (c) => (c.slug === 'leones' ? { ...c, operativa: true } : c));
    expect(datosDeLasPreguntas(t, sinLista)['cuadro.cabinas']).toBe('Carcarañá, James Craik, Franck y Leones');
  });
});

describe('conDatos', () => {
  const d = datosDeLasPreguntas(tramo, tarifario);

  it('reemplaza en la pregunta y en la respuesta, todas las veces que aparezca', () => {
    const [p] = conDatos([pregunta('{tramo.km} km; otra vez {tramo.km} km.', { pregunta: '¿Por qué {tramo.rutas}?' })], d);
    expect(p!.pregunta).toBe('¿Por qué RN 9, RN 19 y RN 34?');
    expect(p!.respuesta).toBe('679 km; otra vez 679 km.');
  });

  it('una pregunta sin marcas queda igual', () => {
    const p = pregunta('Sin datos.');
    expect(conDatos([p], d)).toEqual([p]);
  });

  it('una marca desconocida frena el armado y dice cuál y dónde', () => {
    expect(() => conDatos([pregunta('Vale {tarifa.inventada}.', { slug: 'una-pregunta' })], d)).toThrow(
      'Pregunta una-pregunta: {tarifa.inventada} no es un dato conocido',
    );
    expect(() => conDatos([pregunta('Bien.', { slug: 'otra', pregunta: '¿{tarifa.inventada}?' })], d)).toThrow('Pregunta otra: {tarifa.inventada}');
  });

  it('una marca que da vacío también frena el armado', () => {
    const sinFecha = datosDeLasPreguntas(tramo, { ...tarifario, vigencia: { ...tarifario.vigencia, desde: null } });
    expect(sinFecha['cuadro.desde']).toBe('');
    expect(() => conDatos([pregunta('Desde el {cuadro.desde}.', { slug: 'sin-fecha' })], sinFecha)).toThrow('Pregunta sin-fecha: {cuadro.desde} da vacío');
  });

  it('una cantidad en cero da vacío: ninguna frase de las preguntas sabe decir «cero estaciones»', () => {
    const todas = datosDeLasPreguntas(conCabinas(tramo, (c) => ({ ...c, operativa: true })), tarifario);
    expect(todas['cabinas.sinCobrar.cuantas']).toBe('');
    expect(todas['cabinas.sinCobrar.conKm']).toBe('');
  });
});
