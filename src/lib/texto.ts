import { numero } from '@/lib/formato';

// Cierra una oración con punto sin duplicarlo. Un nombre que termina en «S.A.» ya trae el suyo: sin esto, la web
// publicaba «COVICEN S.A..» en Privacidad y «Guido Mogetta S.A..» en la descripción de Quiénes somos (02/10/2026).
export const conPunto = (texto: string): string => (texto.endsWith('.') ? texto : `${texto}.`);

// Espacios que no se cortan, para el texto de un enlace tel:. El número del 0800 («0800 444 7777») no puede quedar
// partido en dos renglones, y html-validate (tel-non-breaking, en scripts/verificar.ts) exige &nbsp; en todo espacio
// dentro de un <a href="tel:">.
export const sinCortes = (texto: string): string => texto.replace(/ /g, '\u00a0');

// Un horario no deja la unidad sola en el renglón de abajo: «18 h» va con espacio duro (29/10/2026). Solo ese espacio:
// el resto del horario tiene que poder partirse, porque en la columna del pie no entra en un renglón.
export const horaSinCorte = (texto: string): string => texto.replace(/(\d) h\b/g, '$1\u00a0h');

// Una lista en castellano: «A», «A y B», «A, B y C». Es la única: las listas que salen de un dato (rutas, estaciones,
// provincias, empresas) pasan todas por acá, así se leen igual en todo el sitio. La «y» se pone entre los dos últimos
// elementos y no reemplazando la última coma del texto: una estación con su km («Franck (RN 19, km 19,95)») trae comas
// adentro. Con elementos sin comas da lo mismo que la versión de antes (`join` y cambiar la última coma).
export const enumerar = (partes: string[]): string =>
  partes.length < 2 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)!}`;

// La primera letra en minúscula, para meter un texto del dato en el medio de una oración: la descripción de la RN 9
// («Autopista Rosario–Córdoba») se lee «la autopista Rosario–Córdoba» en la bajada de /el-tramo/.
export const conMinuscula = (texto: string): string => texto.charAt(0).toLocaleLowerCase('es-AR') + texto.slice(1);

// La primera letra en mayúscula, para abrir una oración con un texto armado: «Tres rutas nacionales…» (W7).
export const conMayuscula = (texto: string): string => texto.charAt(0).toLocaleUpperCase('es-AR') + texto.slice(1);

// Las cantidades que se escriben en una frase: en letras y en femenino hasta doce, y en número desde trece. Lo que se
// cuenta en el sitio es femenino (rutas, provincias, categorías, estaciones). Las usaban solo las preguntas frecuentes;
// desde W7 también los textos que dicen cuántas rutas y provincias tiene el tramo, que antes estaban escritos a mano. El
// cero no llega acá: cada frase decide qué dice cuando no hay ninguna.
const EN_LETRAS = ['una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
export const cantidad = (n: number): string => EN_LETRAS[n - 1] ?? numero(n);

/** La cantidad con el sustantivo que concuerda: «una ruta», «dos provincias». */
export const cuantas = (n: number, una: string, varias: string): string => `${cantidad(n)} ${n === 1 ? una : varias}`;
