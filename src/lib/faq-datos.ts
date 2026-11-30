// Los datos que repiten las preguntas frecuentes (bug #1, spec §8). Hasta el 30/11/2026 los km, las rutas, la fecha del
// cuadro, el precio y las estaciones estaban escritos a mano en src/content/faq/: si el panel cambiaba el tramo o el
// tarifario, la tabla se ponía al día y la pregunta seguía diciendo lo de antes. Ahora el texto lleva marcas entre llaves
// ({tramo.km}, {cuadro.desde}…) que se completan al leer las preguntas (lib/datos/index.ts), con el tramo y el tarifario
// de la misma fuente que arma el resto del sitio.
//
// La regla: con datos que el panel deja cargar y publicar, ninguna pregunta sale mal escrita ni frena el armado. El
// sistema no sabe qué dicen las preguntas, así que no puede frenar en el panel un cambio que después rompa la web; si la
// web se frenara con un dato válido, Covicen publicaría y la web quedaría vieja sin que nadie se entere. Por eso:
// - toda marca que pone una cantidad o una lista al lado de palabras que concuerdan con ella arma la frase entera, en
//   singular o en plural («Hoy cobra una: …» / «Hoy cobran tres: …»);
// - el precio de la destacada también va en una oración entera ({cuadro.precio.oracion}): el panel la deja publicar
//   sin monto si lleva una nota, y entonces la oración dice que el valor todavía no está publicado;
// - las oraciones que pueden no corresponder (no quedan estaciones nuevas sin cobrar, por ejemplo) dan vacío a propósito
//   y se van con su separador, sin dejar espacios dobles ni signos sueltos (MARCAS_QUE_PUEDEN_FALTAR).
//
// El armado se frena solo con lo que no puede pasar: una marca que no existe (un error de quien escribió la pregunta) o
// una que da vacío sin poder faltar (un cuadro sin fecha de vigencia, que el panel no deja publicar). La regla
// VARIABLE_SIN_REEMPLAZAR de scripts/verificar.ts queda como segunda red sobre el HTML.
import type { Cabina, Pregunta, Tarifario, Tramo } from '@/lib/datos/esquemas';
import { cabinaOperativa } from '@/lib/datos/esquemas';
import { fechaConDia, kmTexto, moneda, numero } from '@/lib/formato';
import { cabinasDelCuadro, filaDestacada, tarifaDestacada, vehiculoDeTarifa } from '@/lib/tarifas';
import { conMinuscula, enumerar } from '@/lib/texto';

// Las cantidades de las preguntas cuentan categorías y estaciones: van en letras y en femenino hasta doce, y en número
// desde trece. El cero no llega acá: cada frase decide qué dice cuando no hay ninguna.
const EN_LETRAS = ['una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
const cantidad = (n: number): string => EN_LETRAS[n - 1] ?? numero(n);

/** Sin tildes y en minúscula, para comparar nombres. */
const llano = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-AR').trim();
/** El plural de un vehículo: su primera palabra con -s o -es («motos», «camiones de dos ejes»). */
const plural = (v: string): string => v.replace(/^\S+/, (p) => (/[aeiou]$/.test(p) ? `${p}s` : `${p}es`));
/** «auto (categoría 1)». Si el nombre de la categoría ya dice el vehículo, en singular o en plural («Motos» para moto),
 *  solo el vehículo: «por moto (motos)» repite lo mismo. Si dice algo más («Autos y camionetas»), el paréntesis queda. */
const vehiculoYCategoria = (vehiculo: string, nombre: string): string =>
  [llano(vehiculo), plural(llano(vehiculo))].includes(llano(nombre)) ? vehiculo : `${vehiculo} (${nombre})`;

/** Precio en una frase: el `$` pegado al número («$1.850,10»), con centavos solo si los hay. */
const precio = (n: number): string => moneda(n).replace(/\s/g, '');

/** «Carcarañá (RN 9, km 340)». Sin el km cargado, solo la ruta. */
const conKm = (c: Cabina): string => `${c.nombre} (${c.ruta}${c.km === null ? '' : `, km ${kmTexto(c.km)}`})`;

/** Elige la forma según la cantidad: ninguna, una o varias. */
const segun = <T>(xs: T[], formas: { ninguna: string; una: (x: T) => string; varias: (xs: T[]) => string }): string =>
  xs.length === 0 ? formas.ninguna : xs.length === 1 ? formas.una(xs[0]!) : formas.varias(xs);

/** Las marcas que dan vacío a propósito: son oraciones o complementos que, con ciertos datos válidos, no corresponden.
 *  Cualquier otra que dé vacío es un error y frena el armado. */
export const MARCAS_QUE_PUEDEN_FALTAR: ReadonlySet<string> = new Set([
  'cuadro.enCabinas',
  'cuadro.enLasEstaciones',
  'cabinas.nuevas.oracion',
  'cabinas.existentes.oracion',
]);

/** Lo que da cada marca, sin las llaves. Con los datos del 30/11/2026, el texto armado es el que estaba escrito a mano. */
export const datosDeLasPreguntas = (tramo: Tramo, tarifario: Tarifario): Record<string, string> => {
  const fila = filaDestacada(tarifario);
  const nombres = (cs: Cabina[]) => enumerar(cs.map((c) => c.nombre));
  const delCuadro = cabinasDelCuadro(tarifario, tramo.cabinas);
  const operativas = tramo.cabinas.filter(cabinaOperativa);
  // Nuevas = las que se construyen con la concesión y todavía no cobran. Una existente que deja de cobrar no es nueva:
  // no la nombra ni esta oración ni la de las que cobran.
  const nuevas = tramo.cabinas.filter((c) => c.situacion === 'nueva' && !cabinaOperativa(c));
  // Las que ya existían y siguen cobrando: una existente que deja de cobrar no «sigue operando».
  const existentes = tramo.cabinas.filter((c) => c.situacion === 'existente' && cabinaOperativa(c));
  const desde = tarifario.vigencia.desde ? fechaConDia(tarifario.vigencia.desde) : '';
  const enCabinas = delCuadro.length === 0 ? '' : `en ${nombres(delCuadro)}`;
  const nombre = conMinuscula(fila.nombre);
  const vehiculo = vehiculoDeTarifa(tarifaDestacada(tarifario));
  const porQue = vehiculoYCategoria(vehiculo, nombre);
  return {
    'tramo.km': numero(tramo.km),
    // El esquema exige al menos una ruta.
    'tramo.rutasNacionales': `${tramo.rutas.length === 1 ? 'ruta nacional' : 'rutas nacionales'} (${enumerar(tramo.rutas.map((r) => r.nombre))})`,
    // El panel no deja publicar un cuadro sin fecha de vigencia: si llega vacía, se frena.
    'cuadro.desde': desde,
    'cuadro.enCabinas': enCabinas,
    // La oración del precio, entera: el panel deja publicar la destacada sin monto si lleva una nota que explique el
    // guion (S3), y entonces no hay precio que poner ni pago en la vía que comparar. Sin fecha da vacío y frena, como
    // `cuadro.desde`. Con precio, el pago en la vía sigue el criterio de la tarjeta de la portada (`rigeYPagoEnVia`):
    // igual al de TelePASE, un monto propio con su precio con IVA (el del sistema si viene) o sin valor en la vía.
    'cuadro.precio.oracion': !desde
      ? ''
      : fila.telepaseConIva === null
        ? `El cuadro que rige desde el ${desde}${enCabinas ? ` ${enCabinas}` : ''} todavía no tiene publicado el valor por ${porQue}.`
        : `Desde el ${desde}, ${precio(fila.telepaseConIva)} por ${porQue} con IVA incluido, ${
            fila.manualSinIva === fila.telepaseSinIva
              ? 'igual con TelePASE que pagando en la vía'
              : fila.manualConIva === null
                ? 'solo con TelePASE'
                : `con TelePASE y ${precio(fila.manualConIva)} pagando en la vía`
          }${enCabinas ? `, ${enCabinas}` : ''}.`,
    'cuadro.enLasEstaciones': segun(delCuadro, {
      ninguna: '',
      una: (c) => `en la estación ${c.nombre}`,
      varias: (cs) => `en las estaciones ${nombres(cs)}`,
    }),
    // El panel no deja publicar un cuadro sin categorías (S3): «ninguna» no se publica.
    'cuadro.categorias.oracion': segun(tarifario.tarifas, {
      ninguna: '',
      una: () => 'El detalle está en Tarifas.',
      varias: (fs) => `Las ${cantidad(fs.length)} categorías están en Tarifas.`,
    }),
    // El precio y el pago en la vía no van sueltos: sin monto no hay qué decir, y una marca que da vacío frena.
    'destacada.nombre': nombre,
    'destacada.vehiculo': vehiculo,
    'cabinas.operativas.oracion': segun(operativas, {
      ninguna: 'Hoy no cobra ninguna.',
      una: (c) => `Hoy cobra una: ${conKm(c)}.`,
      varias: (cs) => `Hoy cobran ${cantidad(cs.length)}: ${enumerar(cs.map(conKm))}.`,
    }),
    // Sin nuevas por cobrar (el día que empiezan a cobrar las tres) la oración no sale: es el día más importante para
    // publicar, y el armado no se puede frenar.
    'cabinas.nuevas.oracion': segun(nuevas, {
      ninguna: '',
      una: (c) => `La nueva —${conKm(c)}— cobra cuando Vialidad Nacional la habilite.`,
      varias: (cs) => `Las ${cantidad(cs.length)} nuevas —${enumerar(cs.map(conKm))}— cobran cuando Vialidad Nacional las habilite.`,
    }),
    'cabinas.existentes.oracion': segun(existentes, {
      ninguna: '',
      una: (c) => `${c.nombre} sigue operando, con el cuadro tarifario que está en Tarifas.`,
      varias: (cs) => `${nombres(cs)} siguen operando, con el cuadro tarifario que está en Tarifas.`,
    }),
  };
};

// El mismo dibujo de marca que busca VARIABLE_SIN_REEMPLAZAR (scripts/lib/reglas.ts): lo que acá pase de largo, allá
// tampoco tiene que aparecer.
const MARCA = /\{([\w.áéíóúñ]+)\}/g;
// Lugar de una marca que se fue: se limpia junto con su separador después de reemplazar todas.
const HUECO = '\u0000';

/** Completa las marcas de la pregunta y de la respuesta. Una marca desconocida, o que da vacío sin estar entre las que
 *  pueden faltar, tira un error que dice en qué pregunta está y frena el armado. Una que puede faltar y da vacío se va
 *  con su separador: el espacio de después si abre el texto; si no, la coma y el espacio (o solo el espacio) de antes. */
export const conDatos = (preguntas: Pregunta[], datos: Record<string, string>): Pregunta[] =>
  preguntas.map((p) => {
    const completar = (texto: string): string =>
      texto
        .replace(MARCA, (_, clave: string) => {
          if (!Object.hasOwn(datos, clave)) throw new Error(`Pregunta ${p.slug}: {${clave}} no es un dato conocido`);
          const valor = datos[clave]!;
          if (valor.trim() !== '') return valor;
          if (MARCAS_QUE_PUEDEN_FALTAR.has(clave)) return HUECO;
          throw new Error(`Pregunta ${p.slug}: {${clave}} da vacío`);
        })
        .replace(new RegExp(`^(?:${HUECO} ?)+`), '')
        .replace(new RegExp(`(?:,? )?${HUECO}`, 'g'), '');
    return { ...p, pregunta: completar(p.pregunta), respuesta: completar(p.respuesta) };
  });
