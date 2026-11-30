import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cabinaOperativa, esquemaTramo, type Tramo } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { conMayuscula, cuantas, enumerar } from '@/lib/texto';

describe('contenido del repo', () => {
  it('empresa: datos verificables de la adjudicación y del pliego', async () => {
    const e = await fuenteLocalJson.empresa();
    // Los km del tramo viven en el tramo (bug #1): la empresa ya no los repite, para que no haya dos.
    expect(e.concesion).not.toHaveProperty('km');
    // Las rutas y las provincias, tampoco (W7, M4 de la revisión final): el Hero, el pie, el JSON-LD, Quiénes somos y
    // Próximamente las leían de acá, y todo lo demás del tramo.
    expect(e.concesion).not.toHaveProperty('rutas');
    expect(e.concesion).not.toHaveProperty('provincias');
    // Era el 5/10; el 28/09/2026 avisaron que el inicio de actividades es el 7 de octubre.
    expect(e.concesion.inicioOperacion).toBe('2026-10-07');
    expect(e.concesion.tarifaOfertadaSinIva).toBe(1399);
    // 02/10/2026: la sociedad ya está inscripta («COVICEN S.A.»). Falta que llegue el número de CUIT.
    expect(e.enFormacion).toBe(false);
    expect(e.razonSocial).toBe('COVICEN S.A.');
    // El CUIT y la póliza llegaron el 05/10/2026, con la póliza de responsabilidad civil.
    expect(e.cuit).toBe('30-71959948-2');
    expect(e.polizaRc).toMatchObject({ aseguradora: 'Seguros Galicia S.A.', numero: '000277475', vigenciaHasta: '2027-10-05' });
    expect(e.domicilioComercial).toBeNull();
    expect(e).not.toHaveProperty('descriptor');
    expect(e.consorcio.map((c) => c.nombre)).toEqual(['AFEMA S.A.', 'Pablo Federico e Hijos S.A.', 'Guido Mogetta S.A.']);
  });
  it('contacto: el 140 y el 0800 están, y la tabla de canales trae los plazos del pliego', async () => {
    const c = await fuenteLocalJson.contacto();
    expect(c.emergencias.telefono).toBe('140');
    // El 0800 llegó el 05/10/2026.
    expect(c.lineaGratuita).toBe('0800 444 7777');
    expect(c.canales.find((k) => k.id === 'linea-0800')?.valor).toBe('0800 444 7777');
    expect(c.atencionUsuario).toBe('atencionalusuario@covicen.com.ar');
    expect(c.enlaces.telepase).toMatch(/^https:\/\/www\.telepase\.com\.ar/);
    // La oficina virtual se definió el 25/09/2026: Autogestión, la web de Telepeaje Plus.
    expect(c.enlaces.oficinaVirtual).toBe('https://www.telepeajeplus.com/Login');
    expect(c.canales.map((k) => k.id)).toEqual(['emergencias-140', 'asistencia', 'formulario', 'correo', 'linea-0800', 'whatsapp']);
    expect(c.canales.find((k) => k.id === 'formulario')).toMatchObject({ acuse: '24 horas', respuesta: '5 días hábiles' });
  });
  it('tramo: 679,03 km, tres rutas con progresivas oficiales, seis cabinas con km y las tres existentes operativas', async () => {
    const t = await fuenteLocalJson.tramo();
    expect(t.km).toBe(679.03);
    expect(t.rutas.map((r) => [r.nombre, r.km, r.pkInicial, r.pkFinal])).toEqual([['RN 9', 363.16, 297, 660.16], ['RN 19', 127.19, 0, 127.19], ['RN 34', 188.68, 0, 188.68]]);
    expect(t.rutas.find((r) => r.nombre === 'RN 34')?.hasta).toBe('Empalme con la RN 19');
    expect(t.cabinas.map((c) => c.slug).sort()).toEqual(['carcarana', 'franck', 'james-craik', 'leones', 'san-francisco', 'totoras']);
    for (const c of t.cabinas) expect(c.km, c.slug).not.toBeNull();
    expect(t.cabinas.filter(cabinaOperativa).map((c) => c.slug).sort()).toEqual(['carcarana', 'franck', 'james-craik']);
    expect(t.cabinas.filter((c) => !cabinaOperativa(c)).every((c) => c.freeFlow === true)).toBe(true);
    expect(t.cabinas.filter(cabinaOperativa).every((c) => c.servicios?.areaDescanso === true)).toBe(true);
    const slugs = new Set(t.ciudades.map((c) => c.slug));
    for (const tr of t.trazados) for (const s of tr.ciudades) expect(slugs.has(s), `ciudad ${s} no existe`).toBe(true);
    expect(t.trazados.find((x) => x.ruta === 'RN 34')?.ciudades.at(-1)).toBe('empalme-rn-19');
    // El trazado termina donde termina la concesión: puntoEnRuta interpola entre pkInicial y pkFinal a lo largo de la
    // polilínea, así que un nodo de más corre de lugar todos los incidentes de esa ruta.
    expect(t.trazados.find((x) => x.ruta === 'RN 9')?.ciudades.at(-1)).toBe('pilar');
    expect(t.trazados.find((x) => x.ruta === 'RN 19')?.ciudades[0]).toBe('santo-tome');
    for (const c of t.cabinas) expect(c.fuente?.url).toMatch(/^https:\/\//);
  });
  // El cuadro que rige desde las 00:00 del 11/10/2026, tal como lo comunicó Covicen (hasta el 10/10 fue el heredado
  // de la Res. 248/2026: $ 1.500 el auto). El comunicado trae el precio al público, con centavos, y ningún número de
  // resolución: no se inventa una ni se arrastra la anterior.
  it('tarifario: el cuadro vigente desde el 11/10/2026, cinco categorías con precio, igual en las tres estaciones', async () => {
    const t = await fuenteLocalJson.tarifario();
    expect(t.vigencia.desde).toBe('2026-10-11');
    expect(t.resolucion).toBeUndefined();
    expect(JSON.stringify(t)).not.toMatch(/248\/2026|boletinoficial/);
    expect(t.cabinas).toEqual(['carcarana', 'james-craik', 'franck']);
    expect(t.categoriaDestacada).toBe('cat-1');
    expect(t.tarifas).toHaveLength(5);
    expect(t.tarifas.every((x) => x.montoSinIva !== null && x.montoManualSinIva === x.montoSinIva)).toBe(true);
    // Los precios al público, al centavo, son los del comunicado…
    expect(t.tarifas.map((x) => x.montoConIva)).toEqual([1850.1, 3700.2, 5550.31, 7400.41, 9250.51]);
    // …y el sin IVA no viene en el comunicado: es el único importe al centavo que, con el 21 %, da ese precio.
    for (const x of t.tarifas) expect(Math.round(x.montoSinIva! * (1 + t.alicuotaIva) * 100) / 100, x.categoria).toBe(x.montoConIva);
    expect(t.tarifas.map((x) => x.icono)).toEqual(['auto', 'camioneta', 'camion-3-4', 'camion-5-6', 'camion-7']);
    // Las tres notas del pie (leyenda de pago manual, actualización trimestral, criterio de categorías) se sacaron por
    // pedido del gerente el 24/09/2026. Si vuelven, que sea a propósito.
    expect(t.avisos).toEqual([]);
  });
  it('servicios: gratuitos con los tiempos del pliego y onerosos separados', async () => {
    const s = await fuenteLocalJson.servicios();
    const grua = s.find((x) => x.id === 'grua-y-remolque')!;
    expect(grua.gratuito).toBe(true);
    expect(grua.tiempos, 'los tiempos se sacaron de la tarjeta el 05/10/2026').toBeUndefined();
    expect(s.filter((x) => !x.gratuito).map((x) => x.id)).toEqual(['mecanica-general', 'remolque-extendido']);
  });
  // Hasta el 01/10/2026 este test exigía que la tarjeta dijera que el 0800 acusa «en el momento» y el resto en 24
  // horas, como el cuadro del PETG 58.1. El 02/10 el gerente pidió bajar el compromiso («el 0800 te confirma en el
  // momento… no me quiero arriesgar») y Juli eligió sacar los plazos de todos lados. El dato sigue en contacto.json.
  it('servicios: la tarjeta de atención al usuario no promete plazos, y el dato del contrato sigue en contacto.json', async () => {
    const [s, c] = await Promise.all([fuenteLocalJson.servicios(), fuenteLocalJson.contacto()]);
    const atencion = s.find((x) => x.id === 'atencion-al-usuario')!;
    expect(atencion.descripcion).toContain('0800');
    expect(atencion.descripcion).not.toMatch(/en el momento|inmediat|\d+ horas|d[ií]as h[aá]biles/i);
    expect(c.canales.find((k) => k.id === 'linea-0800')?.acuse).toBe('Inmediato');
    expect(c.canales.find((k) => k.id === 'formulario')?.respuesta).toBe('5 días hábiles');
  });
  it('faq del desperfecto en ruta: los tiempos de grúa se publican como los del pliego, no como promesa lisa', async () => {
    const p = (await fuenteLocalJson.faq()).find((x) => x.slug === 'desperfecto-en-ruta')!;
    // PETG 54.5: 30 minutos en al menos el 90 % de las ocurrencias y nunca más de 40 (livianos), 60 y 72 (pesados).
    // Publicar "30 para livianos y 60 para pesados" a secas promete algo que el contrato no compromete.
    // La tarjeta de Servicios dejó de mostrar los tiempos el 05/10/2026; la pregunta frecuente los conserva tal cual.
    expect(p.respuesta, 'los tiempos se sacaron de la pregunta el 05/10/2026').not.toMatch(/minutos/);
    expect(p.respuesta).not.toMatch(/30 minutos para livianos/);
  });
  it('normativa: cada norma enlaza el aviso del Boletín Oficial que le corresponde', async () => {
    const n = await fuenteLocalJson.normativa();
    const porId = Object.fromEntries(n.map((x) => [x.id, x]));
    // Verificado contra el Boletín Oficial: el aviso 310150 es la Resolución 215/2024 de la Comisión Nacional de
    // Trabajo Agrario, no la ley. El PETG 61.6 obliga a dar acceso a la normativa aplicable: el enlace tiene que abrirla.
    expect(porId['ley-27742'].url).toBe('https://www.boletinoficial.gob.ar/detalleAviso/primera/310189/20240708');
    // El aviso 320610 es una notificación de la Aduana de Concepción del Uruguay; el Decreto 97/2025 salió el 17/02.
    expect(porId['decreto-97-2025'].url).toBe('https://www.boletinoficial.gob.ar/detalleAviso/primera/321201/20250217');
    expect(porId['decreto-97-2025'].descripcion).toContain('17/02/2025');
    expect(porId['decreto-97-2025'].descripcion).not.toContain('13/02/2025');
  });
  it('normativa, trámites y consejos cargan y tienen ids únicos', async () => {
    const [n, tr, co] = await Promise.all([fuenteLocalJson.normativa(), fuenteLocalJson.tramites(), fuenteLocalJson.consejos()]);
    expect(n.map((x) => x.id)).toContain('resolucion-248-2026');
    expect(n.filter((x) => x.descargable).every((x) => x.url !== null)).toBe(true);
    expect(tr.map((x) => x.id)).toEqual(['tarifa-diferencial-vecinal', 'tarifa-diferencial-docente', 'exencion-discapacidad', 'exencion-malvinas', 'alta-telepase']);
    expect(co.filter((c) => c.categoria === 'emergencia').length).toBeGreaterThanOrEqual(4);
    expect(new Set(co.map((c) => c.id)).size).toBe(co.length);
  });
  it('obras y faq: ordenadas y con slugs únicos', async () => {
    const obras = await fuenteLocalJson.obras();
    expect(obras.map((o) => o.orden)).toEqual([...obras.map((o) => o.orden)].sort((a, b) => a - b));
    const faq = await fuenteLocalJson.faq();
    expect(new Set(faq.map((p) => p.slug)).size).toBe(faq.length);
    expect(faq.filter((p) => p.enHome).length).toBeGreaterThanOrEqual(4);
  });
  it('estadoRutas: datos de ejemplo marcados como tales, con fecha y un incidente por tipo', async () => {
    const e = await fuenteLocalJson.estadoRutas();
    expect(e.disponible).toBe(true);
    expect(e.ejemplo).toBe(true);
    expect(e.actualizado).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(new Set(e.incidentes?.map((i) => i.tipo))).toEqual(new Set(['transito', 'obra', 'incidente', 'clima']));
  });
});

// W7 (M3 de la revisión final): la obra de las estaciones nuevas nombra a mano las que se construyen. No se deriva del
// tramo: las obras son textos del contrato (PETP art. 2 y 3), no llevan marcas como las preguntas frecuentes, y la página
// de obras está escondida. Lo que sí se exige es que coincidan con el tramo: el del repo y el de las respuestas de prueba
// de la API, que son las del sistema. Si el panel suma o saca una estación nueva, esto avisa que la obra quedó vieja.
describe('la obra de las estaciones nuevas nombra las del tramo', async () => {
  const obra = (await fuenteLocalJson.obras()).find((o) => o.slug === 'cobro-electronico')!;
  const deLaApi = esquemaTramo.parse(JSON.parse(readFileSync('tests/fixtures/api/tramo.json', 'utf8')));
  it.each([['el del repo', await fuenteLocalJson.tramo()], ['el de la API de prueba', deLaApi]] as [string, Tramo][])('con %s', (_, t) => {
    const nuevas = t.cabinas.filter((c) => c.situacion === 'nueva');
    const lista = enumerar(nuevas.map((c) => `${c.nombre} (${c.ruta})`));
    expect(obra.tramo).toBe(lista);
    const comienzo = `${conMayuscula(cuantas(nuevas.length, 'estación nueva', 'estaciones nuevas'))} en ${lista}.`;
    expect(obra.descripcion.startsWith(comienzo), `la obra dice «${obra.descripcion}» y tendría que empezar con «${comienzo}»`).toBe(true);
  });
});
