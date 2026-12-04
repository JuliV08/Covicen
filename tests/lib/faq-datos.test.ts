import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { datos } from '@/lib/datos';
import { esquemaTarifario, esquemaTramo, type Pregunta, type Tarifario, type Tramo } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { conDatos, datosDeLasPreguntas } from '@/lib/faq-datos';

// Bug #1 (spec §8): las preguntas frecuentes repetían a mano los km, las rutas, el precio, la fecha del cuadro y las
// estaciones. Ahora el texto lleva marcas entre llaves que se completan con el tramo y el tarifario al leerlas.
//
// La regla (coordinación, 30/11/2026): con datos que el panel deja cargar y publicar, ninguna pregunta sale mal escrita
// ni frena el armado. El sistema no sabe qué dicen las preguntas, así que no puede frenar en el panel un cambio que
// después rompa la web: si la web se frenara con un dato válido, quedaría vieja sin que nadie se entere. Por eso las
// cantidades arman la frase entera (en singular o en plural) y las oraciones que pueden no corresponder se van solas.
const [tramo, tarifario, crudas] = await Promise.all([fuenteLocalJson.tramo(), fuenteLocalJson.tarifario(), fuenteLocalJson.faq()]);

// Lo que decían los archivos el 30/11/2026, antes de pasar a marcas: con los datos de hoy, el texto armado da esto letra
// por letra.
const ADJUDICACION =
  'La concesión fue adjudicada el 24 de agosto de 2026 por la Resolución 1379/2026 al consorcio integrado por AFEMA S.A., Pablo Federico e Hijos S.A. y Guido Mogetta S.A.';
const SAN_VICENTE = 'La estación San Vicente, en la RN 34, deja de operar con el inicio de la concesión.';
const MAPA = 'El mapa de El tramo tiene la ficha de cada una.';
const HOY: Record<string, string> = {
  'que-es-covicen': `Covicen es la concesionaria del Tramo Centro de la Red Federal de Concesiones: 679 km de rutas nacionales (RN 9, RN 19 y RN 34) en Córdoba y Santa Fe. ${ADJUDICACION}`,
  'cuanto-cuesta-el-peaje':
    'Desde el domingo 11 de octubre de 2026, $1.850,10 por auto (categoría 1) con IVA incluido, igual con TelePASE que pagando en la vía, en Carcarañá, James Craik y Franck. Las cinco categorías están en Tarifas.',
  'desde-cuando-se-cobra':
    'Desde las 00:00 del domingo 11 de octubre de 2026, en las estaciones Carcarañá, James Craik y Franck. Los valores por categoría están en Tarifas.',
  'donde-estan-los-peajes': `Hoy cobran tres: Carcarañá (RN 9, km 340), James Craik (RN 9, km 588) y Franck (RN 19, km 19,95). Las tres nuevas —Leones (RN 9, km 454), San Francisco (RN 19, km 120) y Totoras (RN 34, km 60)— cobran cuando Vialidad Nacional las habilite. ${MAPA}`,
  'peajes-existentes': `Carcarañá, James Craik y Franck siguen operando, con el cuadro tarifario que está en Tarifas. ${SAN_VICENTE}`,
};
const CON_KM: Record<string, string> = {
  carcarana: 'Carcarañá (RN 9, km 340)',
  'james-craik': 'James Craik (RN 9, km 588)',
  franck: 'Franck (RN 19, km 19,95)',
  leones: 'Leones (RN 9, km 454)',
  'san-francisco': 'San Francisco (RN 19, km 120)',
  totoras: 'Totoras (RN 34, km 60)',
};

const pregunta = (respuesta: string, p: Partial<Pregunta> = {}): Pregunta =>
  ({ slug: 'de-prueba', pregunta: '¿Qué?', respuesta, tema: 'general', orden: 1, enHome: false, ...p });
const conCabinas = (t: Tramo, cambio: (c: Tramo['cabinas'][number]) => Tramo['cabinas'][number]): Tramo => ({ ...t, cabinas: t.cabinas.map(cambio) });
/** Un tramo con solo estas estaciones; las del primer grupo cobran y las del segundo no. */
const estaciones = (cobran: string[], noCobran: string[] = []): Tramo => ({
  ...tramo,
  cabinas: tramo.cabinas
    .filter((c) => cobran.includes(c.slug) || noCobran.includes(c.slug))
    .map((c) => ({ ...c, operativa: cobran.includes(c.slug) })),
});
const conDestacada = (t: Tarifario, cambio: Partial<Tarifario['tarifas'][number]>): Tarifario =>
  ({ ...t, tarifas: t.tarifas.map((f) => (f.categoria === (t.categoriaDestacada ?? t.tarifas[0]!.categoria) ? { ...f, ...cambio } : f)) });
const sinListaDeEstaciones = (t: Tarifario): Tarifario => {
  const copia: Tarifario = { ...t };
  delete copia.cabinas;
  return copia;
};
/** Las cinco respuestas armadas con este tramo y este tarifario, por slug. */
const armar = (t: Tramo = tramo, f: Tarifario = tarifario): Record<string, string> =>
  Object.fromEntries(conDatos(crudas, datosDeLasPreguntas(t, f)).filter((p) => p.slug in HOY).map((p) => [p.slug, p.respuesta]));
/** Ninguna respuesta queda con rastros de una marca: llaves, espacios dobles, signos sueltos o minúscula al empezar. */
const sinRastros = (respuestas: Record<string, string>) => {
  for (const [slug, texto] of Object.entries(respuestas)) {
    expect(texto, slug).not.toMatch(/[{}]|\s{2}|\s[.,]|,\.|^\s|\s$/);
    expect(texto.charAt(0), slug).toBe(texto.charAt(0).toLocaleUpperCase('es-AR'));
  }
};

describe('datosDeLasPreguntas, con los datos de hoy', () => {
  it('cada marca da lo de hoy', () => {
    expect(datosDeLasPreguntas(tramo, tarifario)).toEqual({
      'tramo.km': '679',
      'tramo.rutasNacionales': 'rutas nacionales (RN 9, RN 19 y RN 34)',
      'tramo.provincias': 'Córdoba y Santa Fe',
      'cuadro.desde': 'domingo 11 de octubre de 2026',
      'cuadro.enCabinas': 'en Carcarañá, James Craik y Franck',
      'cuadro.enLasEstaciones': 'en las estaciones Carcarañá, James Craik y Franck',
      'cuadro.categorias.oracion': 'Las cinco categorías están en Tarifas.',
      'cuadro.precio.oracion':
        'Desde el domingo 11 de octubre de 2026, $1.850,10 por auto (categoría 1) con IVA incluido, igual con TelePASE que pagando en la vía, en Carcarañá, James Craik y Franck.',
      'destacada.nombre': 'categoría 1',
      'destacada.vehiculo': 'auto',
      'cabinas.operativas.oracion': 'Hoy cobran tres: Carcarañá (RN 9, km 340), James Craik (RN 9, km 588) y Franck (RN 19, km 19,95).',
      'cabinas.nuevas.oracion':
        'Las tres nuevas —Leones (RN 9, km 454), San Francisco (RN 19, km 120) y Totoras (RN 34, km 60)— cobran cuando Vialidad Nacional las habilite.',
      'cabinas.existentes.oracion': 'Carcarañá, James Craik y Franck siguen operando, con el cuadro tarifario que está en Tarifas.',
    });
  });

  it('las cinco preguntas armadas dicen el texto de hoy, letra por letra', () => {
    expect(armar()).toEqual(HOY);
  });

  it('las cinco preguntas llevan marcas en el archivo: el dato ya no está escrito a mano', () => {
    for (const slug of Object.keys(HOY)) expect(crudas.find((p) => p.slug === slug)?.respuesta, slug).toMatch(/\{[\w.]+\}/);
  });

  it('`datos.faq()` devuelve las preguntas completas, sin ninguna marca', async () => {
    const preguntas = await datos.faq();
    expect(preguntas.find((p) => p.slug === 'cuanto-cuesta-el-peaje')?.respuesta).toBe(HOY['cuanto-cuesta-el-peaje']);
    for (const p of preguntas) expect(`${p.pregunta} ${p.respuesta}`, p.slug).not.toMatch(/\{[\w.áéíóúñ]+\}/);
  });
});

// Las combinaciones de estaciones que cobran y nuevas que todavía no (cobran/nuevas). La 06 es la que más cambia.
describe('las estaciones, en cada combinación', () => {
  it('3/3 (hoy): sin rastros', () => sinRastros(armar()));

  it('1/1: «Hoy cobra una» y «La nueva … cobra cuando Vialidad Nacional la habilite»', () => {
    const r = armar(estaciones(['carcarana'], ['totoras']));
    expect(r['donde-estan-los-peajes']).toBe(
      `Hoy cobra una: ${CON_KM.carcarana}. La nueva —${CON_KM.totoras}— cobra cuando Vialidad Nacional la habilite. ${MAPA}`,
    );
    expect(r['peajes-existentes']).toBe(`Carcarañá sigue operando, con el cuadro tarifario que está en Tarifas. ${SAN_VICENTE}`);
    sinRastros(r);
  });

  it('3/0, todas cobran: la oración de las nuevas no sale y el armado sigue', () => {
    const r = armar(estaciones(['carcarana', 'james-craik', 'franck']));
    expect(r['donde-estan-los-peajes']).toBe(`Hoy cobran tres: ${CON_KM.carcarana}, ${CON_KM['james-craik']} y ${CON_KM.franck}. ${MAPA}`);
    sinRastros(r);
  });

  it('6/0, el día que las tres nuevas empiezan a cobrar: cobran las seis y no hay oración de nuevas', () => {
    const r = armar(conCabinas(tramo, (c) => ({ ...c, operativa: true })));
    const cinco = ['carcarana', 'james-craik', 'franck', 'leones', 'san-francisco'].map((s) => CON_KM[s]).join(', ');
    expect(r['donde-estan-los-peajes']).toBe(`Hoy cobran seis: ${cinco} y ${CON_KM.totoras}. ${MAPA}`);
    // Las existentes siguen siendo las mismas tres.
    expect(r['peajes-existentes']).toBe(HOY['peajes-existentes']);
    sinRastros(r);
  });

  it('5/1: cobran cinco y queda una nueva, en singular', () => {
    const r = armar(conCabinas(tramo, (c) => ({ ...c, operativa: c.slug !== 'totoras' })));
    const cuatro = ['carcarana', 'james-craik', 'franck', 'leones'].map((s) => CON_KM[s]).join(', ');
    expect(r['donde-estan-los-peajes']).toBe(
      `Hoy cobran cinco: ${cuatro} y ${CON_KM['san-francisco']}. La nueva —${CON_KM.totoras}— cobra cuando Vialidad Nacional la habilite. ${MAPA}`,
    );
    sinRastros(r);
  });

  it('una existente que deja de cobrar no aparece como nueva ni como que sigue operando', () => {
    const r = armar(conCabinas(tramo, (c) => (c.slug === 'carcarana' ? { ...c, operativa: false } : c)));
    expect(r['donde-estan-los-peajes']).toBe(
      `Hoy cobran dos: ${CON_KM['james-craik']} y ${CON_KM.franck}. Las tres nuevas —${CON_KM.leones}, ${CON_KM['san-francisco']} y ${CON_KM.totoras}— cobran cuando Vialidad Nacional las habilite. ${MAPA}`,
    );
    expect(r['peajes-existentes']).toBe(`James Craik y Franck siguen operando, con el cuadro tarifario que está en Tarifas. ${SAN_VICENTE}`);
    sinRastros(r);
  });

  it('ninguna cobra y el cuadro no lista estaciones: las oraciones que no corresponden se van sin dejar rastros', () => {
    const r = armar(conCabinas(tramo, (c) => ({ ...c, operativa: false })), sinListaDeEstaciones(tarifario));
    expect(r['donde-estan-los-peajes']).toBe(
      `Hoy no cobra ninguna. Las tres nuevas —${CON_KM.leones}, ${CON_KM['san-francisco']} y ${CON_KM.totoras}— cobran cuando Vialidad Nacional las habilite. ${MAPA}`,
    );
    expect(r['peajes-existentes']).toBe(SAN_VICENTE);
    expect(r['cuanto-cuesta-el-peaje']).toBe(
      'Desde el domingo 11 de octubre de 2026, $1.850,10 por auto (categoría 1) con IVA incluido, igual con TelePASE que pagando en la vía. Las cinco categorías están en Tarifas.',
    );
    expect(r['desde-cuando-se-cobra']).toBe('Desde las 00:00 del domingo 11 de octubre de 2026. Los valores por categoría están en Tarifas.');
    sinRastros(r);
  });
});

// W7 (M3 de la revisión final): las provincias de «¿Qué es Covicen?» también salen del tramo ({tramo.provincias}).
describe('las provincias salen del tramo', () => {
  it('con una provincia más, la pregunta la nombra', () => {
    expect(armar({ ...tramo, provincias: [...tramo.provincias, 'Buenos Aires'] })['que-es-covicen']).toContain('(RN 9, RN 19 y RN 34) en Córdoba, Santa Fe y Buenos Aires. La concesión');
  });
});

describe('las cinco preguntas con un solo elemento de cada cantidad', () => {
  it('una ruta, una categoría, una estación donde rige, una que cobra y una nueva: todo en singular', () => {
    const t: Tramo = { ...estaciones(['carcarana'], ['totoras']), rutas: [tramo.rutas[0]!], provincias: ['Córdoba'] };
    const f: Tarifario = { ...tarifario, tarifas: [tarifario.tarifas[0]!], cabinas: ['carcarana'] };
    const r = armar(t, f);
    expect(r).toEqual({
      'que-es-covicen': `Covicen es la concesionaria del Tramo Centro de la Red Federal de Concesiones: 679 km de ruta nacional (RN 9) en Córdoba. ${ADJUDICACION}`,
      'cuanto-cuesta-el-peaje':
        'Desde el domingo 11 de octubre de 2026, $1.850,10 por auto (categoría 1) con IVA incluido, igual con TelePASE que pagando en la vía, en Carcarañá. El detalle está en Tarifas.',
      'desde-cuando-se-cobra': 'Desde las 00:00 del domingo 11 de octubre de 2026, en la estación Carcarañá. Los valores por categoría están en Tarifas.',
      'donde-estan-los-peajes': `Hoy cobra una: ${CON_KM.carcarana}. La nueva —${CON_KM.totoras}— cobra cuando Vialidad Nacional la habilite. ${MAPA}`,
      'peajes-existentes': `Carcarañá sigue operando, con el cuadro tarifario que está en Tarifas. ${SAN_VICENTE}`,
    });
    sinRastros(r);
  });
});

// El panel deja publicar una fila sin monto si lleva una nota que explique el guion (S3, `categoria_sin_tarifa`): la
// destacada puede no tener precio. La 03 no inventa uno ni se frena: dice que el valor todavía no está publicado.
describe('la destacada sin precio', () => {
  const sinPrecio = conDestacada(tarifario, { montoSinIva: null, montoConIva: null, nota: 'Se publica cuando Vialidad Nacional homologue el cuadro.' });

  it('la 03 dice que el valor todavía no está publicado, con la fecha y las estaciones donde rige', () => {
    const r = armar(tramo, sinPrecio);
    expect(r['cuanto-cuesta-el-peaje']).toBe(
      'El cuadro que rige desde el domingo 11 de octubre de 2026 en Carcarañá, James Craik y Franck todavía no tiene publicado el valor por auto (categoría 1). Las cinco categorías están en Tarifas.',
    );
    sinRastros(r);
  });

  it('sin estaciones donde rige, la frase cierra igual', () => {
    const r = armar(conCabinas(tramo, (c) => ({ ...c, operativa: false })), sinListaDeEstaciones(sinPrecio));
    expect(r['cuanto-cuesta-el-peaje']).toBe(
      'El cuadro que rige desde el domingo 11 de octubre de 2026 todavía no tiene publicado el valor por auto (categoría 1). Las cinco categorías están en Tarifas.',
    );
    sinRastros(r);
  });
});

// Los datos de la API de prueba, que arma CI con `pnpm verificar:api`, son desde el 30/11/2026 los del sistema con la
// demo, que es la importación de los archivos de la web (bug #1, F1). Con ellos, las cinco preguntas dicen lo mismo que
// con los archivos, letra por letra.
describe('con los datos de la API de prueba (los de CI)', () => {
  it('las cinco preguntas salen iguales que con los archivos, sin rastros', () => {
    const leer = (archivo: string): unknown => JSON.parse(readFileSync(`tests/fixtures/api/${archivo}`, 'utf8'));
    const r = armar(esquemaTramo.parse(leer('tramo.json')), esquemaTarifario.parse(leer('tarifario.json')));
    expect(r).toEqual(HOY);
    sinRastros(r);
  });
});

// «por moto (motos)» repite lo mismo: si el nombre de la categoría ya dice el vehículo, en singular o en plural, va sin
// el paréntesis. Si dice algo más («Autos y camionetas»), el paréntesis queda. Con los datos de hoy, «auto (categoría 1)».
describe('el nombre de la categoría que ya dice el vehículo', () => {
  const oracion = (cambio: Partial<Tarifario['tarifas'][number]>) => datosDeLasPreguntas(tramo, conDestacada(tarifario, cambio))['cuadro.precio.oracion'];

  it('en plural o en singular, con o sin mayúscula: sin el paréntesis', () => {
    expect(oracion({ nombre: 'Autos' })).toContain(', $1.850,10 por auto con IVA incluido,');
    expect(oracion({ nombre: 'auto' })).toContain(', $1.850,10 por auto con IVA incluido,');
    expect(oracion({ nombre: 'Motos', icono: 'moto' })).toContain(', $1.850,10 por moto con IVA incluido,');
    expect(oracion({ nombre: 'Camiones de dos ejes', icono: 'camion-2' })).toContain(', $1.850,10 por camión de dos ejes con IVA incluido,');
    expect(oracion({ nombre: 'Camión de dos ejes', icono: 'camion-2' })).toContain(', $1.850,10 por camión de dos ejes con IVA incluido,');
  });

  it('sin precio, igual', () => {
    expect(oracion({ nombre: 'Autos', montoSinIva: null, montoConIva: null, nota: 'A homologar.' })).toMatch(/ el valor por auto\.$/);
  });

  it('si dice otra cosa o algo más, el paréntesis queda', () => {
    expect(oracion({})).toContain(' por auto (categoría 1) con IVA');
    expect(oracion({ nombre: 'Autos y camionetas' })).toContain(' por auto (autos y camionetas) con IVA');
    expect(oracion({ nombre: 'Motos' })).toContain(' por auto (motos) con IVA');
  });
});

describe('datosDeLasPreguntas, con datos cambiados', () => {
  it('un cuadro desde el 3 de enero de 2027 dice el día de la semana', () => {
    const d = datosDeLasPreguntas(tramo, { ...tarifario, vigencia: { ...tarifario.vigencia, desde: '2027-01-03' } });
    expect(d['cuadro.desde']).toBe('domingo 3 de enero de 2027');
  });

  it('la destacada `cat-2`, con ícono de camioneta: precio, nombre y vehículo salen de ella', () => {
    const d = datosDeLasPreguntas(tramo, { ...tarifario, categoriaDestacada: 'cat-2' });
    expect(d['cuadro.precio.oracion']).toContain(', $3.700,20 por camioneta (categoría 2) con IVA incluido,');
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
    expect(datosDeLasPreguntas(tramo, conDestacada(tarifario, { montoConIva: 1900 }))['cuadro.precio.oracion']).toContain(', $1.900 por auto');
  });

  it('el pago en la vía sigue a la fila resuelta: monto propio con su precio con IVA, o sin valor', () => {
    // Con el precio con IVA que manda el sistema (W1), no el calculado: 1600,01 × 1,21 da 1936,01, que no es redondo.
    const propio = conDestacada(tarifario, { montoManualSinIva: 1600.01, montoManualConIva: 1936.01 });
    expect(datosDeLasPreguntas(tramo, propio)['cuadro.precio.oracion']).toContain(' con IVA incluido, con TelePASE y $1.936,01 pagando en la vía, en ');
    expect(datosDeLasPreguntas(tramo, conDestacada(tarifario, { montoManualSinIva: null }))['cuadro.precio.oracion']).toContain(' con IVA incluido, solo con TelePASE, en ');
  });

  it('una estación sin km se nombra con su ruta', () => {
    const d = datosDeLasPreguntas(conCabinas(tramo, (c) => (c.slug === 'totoras' ? { ...c, km: null } : c)), tarifario);
    expect(d['cabinas.nuevas.oracion']).toContain(`${CON_KM['san-francisco']} y Totoras (RN 34)— cobran`);
  });

  it('las cantidades van en letras hasta doce y en número desde trece', () => {
    const conCategorias = (n: number): Tarifario =>
      ({ ...tarifario, tarifas: Array.from({ length: n }, (_, i) => ({ ...tarifario.tarifas[0]!, categoria: `cat-${i + 1}` })) });
    expect(datosDeLasPreguntas(tramo, conCategorias(1))['cuadro.categorias.oracion']).toBe('El detalle está en Tarifas.');
    expect(datosDeLasPreguntas(tramo, conCategorias(2))['cuadro.categorias.oracion']).toBe('Las dos categorías están en Tarifas.');
    expect(datosDeLasPreguntas(tramo, conCategorias(12))['cuadro.categorias.oracion']).toBe('Las doce categorías están en Tarifas.');
    expect(datosDeLasPreguntas(tramo, conCategorias(13))['cuadro.categorias.oracion']).toBe('Las 13 categorías están en Tarifas.');
  });

  it('el cuadro sin estaciones listadas rige en todas las que cobran', () => {
    const t = conCabinas(tramo, (c) => (c.slug === 'leones' ? { ...c, operativa: true } : c));
    expect(datosDeLasPreguntas(t, sinListaDeEstaciones(tarifario))['cuadro.enCabinas']).toBe('en Carcarañá, James Craik, Franck y Leones');
  });
});

describe('conDatos', () => {
  const d = datosDeLasPreguntas(tramo, tarifario);

  it('reemplaza en la pregunta y en la respuesta, todas las veces que aparezca', () => {
    const [p] = conDatos([pregunta('{tramo.km} km; otra vez {tramo.km} km.', { pregunta: '¿Por qué {destacada.vehiculo}?' })], d);
    expect(p!.pregunta).toBe('¿Por qué auto?');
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

  it('una marca que da vacío por error sigue frenando el armado', () => {
    // El panel no deja publicar un cuadro sin fecha de vigencia: si llega sin fecha, es un error y no se publica.
    const sinFecha = datosDeLasPreguntas(tramo, { ...tarifario, vigencia: { ...tarifario.vigencia, desde: null } });
    expect(sinFecha['cuadro.desde']).toBe('');
    expect(sinFecha['cuadro.precio.oracion']).toBe('');
    expect(() => conDatos([pregunta('Desde el {cuadro.desde}.', { slug: 'sin-fecha' })], sinFecha)).toThrow('Pregunta sin-fecha: {cuadro.desde} da vacío');
    expect(() => conDatos([pregunta('{tramo.km} km.', { slug: 'sin-km' })], { ...d, 'tramo.km': '' })).toThrow('Pregunta sin-km: {tramo.km} da vacío');
  });

  it('una oración que puede no corresponder se va con su separador, al principio, en el medio o detrás de una coma', () => {
    const vacias = { ...d, 'cabinas.existentes.oracion': '', 'cabinas.nuevas.oracion': '', 'cuadro.enCabinas': '' };
    const [p] = conDatos([pregunta('{cabinas.existentes.oracion} Sigue. {cabinas.nuevas.oracion} Fin, {cuadro.enCabinas}.')], vacias);
    expect(p!.respuesta).toBe('Sigue. Fin.');
  });
});
