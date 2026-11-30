// Los datos que repiten las preguntas frecuentes (bug #1, spec §8). Hasta el 30/11/2026 los km, las rutas, la fecha del
// cuadro, el precio y las estaciones estaban escritos a mano en src/content/faq/: si el panel cambiaba el tramo o el
// tarifario, la tabla se ponía al día y la pregunta seguía diciendo lo de antes. Ahora el texto lleva marcas entre llaves
// ({tramo.km}, {cuadro.desde}…) que se completan al leer las preguntas (lib/datos/index.ts), con el tramo y el tarifario
// de la misma fuente que arma el resto del sitio.
//
// Una marca que no existe, o que da vacío, frena el armado: es preferible no publicar a publicar «Desde el , $ por auto».
// La regla VARIABLE_SIN_REEMPLAZAR de scripts/verificar.ts queda como segunda red sobre el HTML.
import type { Cabina, IconoVehiculo, Pregunta, Tarifario, Tramo } from '@/lib/datos/esquemas';
import { cabinaOperativa } from '@/lib/datos/esquemas';
import { fechaConDia, kmTexto, moneda, numero } from '@/lib/formato';
import { cabinasDelCuadro, filaDestacada, iconoDeTarifa, tarifaDestacada } from '@/lib/tarifas';
import { conMinuscula, enumerar } from '@/lib/texto';

// Las cantidades de las preguntas cuentan categorías y estaciones: van en letras y en femenino hasta doce, y en número
// desde trece. En cero dan vacío: ninguna frase sabe decir «cero estaciones», así que el armado se frena y alguien la
// reescribe.
const EN_LETRAS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
const cantidad = (n: number): string => (n < EN_LETRAS.length ? EN_LETRAS[n]! : numero(n));

const VEHICULO: Record<IconoVehiculo, string> = {
  moto: 'moto',
  auto: 'auto',
  camioneta: 'camioneta',
  'camion-2': 'camión de dos ejes',
  'camion-3-4': 'camión de tres o cuatro ejes',
  'camion-5-6': 'camión de cinco o seis ejes',
  'camion-7': 'camión de siete ejes o más',
};

/** Precio en una frase: el `$` pegado al número («$1.850,10»), con centavos solo si los hay. */
const precio = (n: number): string => moneda(n).replace(/\s/g, '');

/** «Carcarañá (RN 9, km 340)». Sin el km cargado, solo la ruta. */
const conKm = (c: Cabina): string => `${c.nombre} (${c.ruta}${c.km === null ? '' : `, km ${kmTexto(c.km)}`})`;

/** Lo que da cada marca, sin las llaves. Con los datos del 30/11/2026, el texto armado es el que estaba escrito a mano. */
export const datosDeLasPreguntas = (tramo: Tramo, tarifario: Tarifario): Record<string, string> => {
  const fila = filaDestacada(tarifario);
  const operativas = tramo.cabinas.filter(cabinaOperativa);
  const sinCobrar = tramo.cabinas.filter((c) => !cabinaOperativa(c));
  return {
    'tramo.km': numero(tramo.km),
    'tramo.rutas': enumerar(tramo.rutas.map((r) => r.nombre)),
    'cuadro.desde': tarifario.vigencia.desde ? fechaConDia(tarifario.vigencia.desde) : '',
    'cuadro.cabinas': enumerar(cabinasDelCuadro(tarifario, tramo.cabinas).map((c) => c.nombre)),
    'cuadro.categorias': cantidad(tarifario.tarifas.length),
    'destacada.conIva': fila.telepaseConIva === null ? '' : precio(fila.telepaseConIva),
    'destacada.nombre': conMinuscula(fila.nombre),
    'destacada.vehiculo': VEHICULO[iconoDeTarifa(tarifaDestacada(tarifario))],
    // Mismo criterio que la tarjeta de la portada (`rigeYPagoEnVia`): igual al de TelePASE, un monto propio con su
    // precio con IVA (el del sistema si viene) o sin valor en la vía.
    'destacada.pagoEnVia':
      fila.manualSinIva === fila.telepaseSinIva
        ? 'igual con TelePASE que pagando en la vía'
        : fila.manualConIva === null
          ? 'solo con TelePASE'
          : `con TelePASE y ${precio(fila.manualConIva)} pagando en la vía`,
    'cabinas.existentes': enumerar(tramo.cabinas.filter((c) => c.situacion === 'existente').map((c) => c.nombre)),
    'cabinas.operativas.cuantas': cantidad(operativas.length),
    'cabinas.operativas.conKm': enumerar(operativas.map(conKm)),
    'cabinas.sinCobrar.cuantas': cantidad(sinCobrar.length),
    'cabinas.sinCobrar.conKm': enumerar(sinCobrar.map(conKm)),
  };
};

// El mismo dibujo de marca que busca VARIABLE_SIN_REEMPLAZAR (scripts/lib/reglas.ts): lo que acá pase de largo, allá
// tampoco tiene que aparecer.
const MARCA = /\{([\w.áéíóúñ]+)\}/g;

/** Completa las marcas de la pregunta y de la respuesta. Una marca desconocida o que da vacío tira un error que dice
 *  en qué pregunta está, y frena el armado. */
export const conDatos = (preguntas: Pregunta[], datos: Record<string, string>): Pregunta[] =>
  preguntas.map((p) => {
    const completar = (texto: string): string =>
      texto.replace(MARCA, (_, clave: string) => {
        if (!Object.hasOwn(datos, clave)) throw new Error(`Pregunta ${p.slug}: {${clave}} no es un dato conocido`);
        const valor = datos[clave]!;
        if (valor.trim() === '') throw new Error(`Pregunta ${p.slug}: {${clave}} da vacío`);
        return valor;
      });
    return { ...p, pregunta: completar(p.pregunta), respuesta: completar(p.respuesta) };
  });
