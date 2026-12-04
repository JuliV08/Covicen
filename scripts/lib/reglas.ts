// Las reglas de texto que hacen fallar el armado. Hasta el 27/11/2026 vivían en scripts/verificar.ts; se mudaron acá
// para que las lea, además, el archivo /reglas-de-publicacion.json que deja cada armado (spec del gestor de contenidos,
// §7.3): el sistema lo baja de la web publicada y revisa cada novedad ANTES de publicarla, con las reglas exactas del
// código que corre en producción. Una sola fuente: verificar.ts y el archivo leen estas mismas constantes, no una copia.
//
// Ojo al tocar algo acá: el sistema compila cada expresión con Python (`.source` y `.flags` de la RegExp). Lo que se
// puede escribir en JS y no en Python (por ejemplo `\p{...}` sin la bandera `u`) lo frenaría al publicar.
import { readFileSync } from 'node:fs';
import type { Reglas } from '../../src/lib/datos/esquemas.ts';
import type { ClavePublicada } from '../../src/lib/publicado.ts';

// El 681 (los 681,92 km de prensa; el largo oficial es otro y lo carga el panel). Hasta el 30/11/2026 era `\b681\b`, y
// encontraba el 681 adentro de un precio: en «$ 1.681,50» el punto y la coma son bordes de palabra. Desde el bug #1 el
// sistema revisa cada precio del cuadro tal como lo escribe la web, así que no dejaba publicar un cuadro homologado con
// una categoría en $1.681,50, y la web armada desde sus archivos se frenaba igual (W6). Ahora no frena cuando el 681 es
// parte de un número más grande: con un dígito, un punto o una coma adelante, o con un dígito atrás. Con una letra o un
// guion bajo pegados tampoco, como con `\b`: el HTML crudo trae hashes (`data-astro-cid-…`) donde puede caer un 681.
// Tampoco frena «681.000» (W7, M7 de la revisión final): un punto con un dígito atrás es el separador de miles, y
// «Pasaron 681.000 vehículos» no es el largo del tramo. Un punto que cierra la oración («queda en el km 681.») o
// seguido de otra cosa sigue frenando, y la coma decimal también («681,92 km», «$ 681,50»): el decimal de prensa se
// escribe con coma. Frena «681», «681 km», «681,92 km», «$681» y «681.». Las clases van escritas a mano y en ASCII,
// sin `\b`, `\w` ni `\d` (que en Python son Unicode), y el punto entre corchetes en vez de escapado: el sistema compila
// el patrón tal cual y frena exactamente lo mismo.
export const NUMERO_681 = /(?<![0-9A-Za-z_.,])681(?![0-9A-Za-z_]|[.][0-9])/;

// `efectivo` (01/10/2026): en la vía se cobra solo con medios electrónicos, en las terminales POS. La palabra sola, no
// «efectiva» ni «efectivamente»: en este sitio «efectivo» siempre quiso decir plata en mano. Desde el 05/10/2026 se
// permite SOLO negada («sin efectivo»): la pregunta frecuente de cómo se paga tiene que decir que ya no hay. Desde el
// 06/10/2026 también como «no se acepta (más) (el pago) en efectivo», que es como lo escribió la gerencia en esa misma
// respuesta. Cualquier otra forma sigue prohibida. Desde el 28/11/2026, las mismas negaciones con guion
// («peajes-sin-efectivo», «no-se-acepta-mas-el-pago-en-efectivo»): es como quedan en la dirección de una nota, que va
// en el canonical, en el sitemap y en /publicado.json. Sin eso, «Peajes sin efectivo» frenaba su propio armado. La
// dirección sale sin tildes («mas»); el id de un subtítulo las conserva («no-se-acepta-más-en-efectivo»).
export const PROHIBIDOS = [
  /a confirmar/i,
  /corredor vial del centro/i,
  NUMERO_681,
  /(?<!\bsin |\bno se acepta (?:más )?(?:el pago )?en |\bsin-|\bno-se-acepta-(?:m[aá]s-)?(?:el-pago-)?en-)\befectivo\b/i,
];
// Plazos de respuesta (02/10/2026): el gerente pidió «bajarle el compromiso de los días de respuesta» y Juli eligió
// sacarlos de todos lados. Se guardan las frases que PROMETEN un plazo, no «días hábiles» a secas: la disponibilidad de
// los canales («se gestiona en días hábiles») se queda, y un trámite o una norma pueden tener su propio plazo («entra en
// vigencia a los 10 días hábiles»). Se buscan en el HTML crudo y en el texto visible, como los datos sin certificar:
// una frase partida por una etiqueta solo aparece entera en el segundo. Casos que tienen que caer y que no, en
// tests/scripts/plazos.test.ts.
export const PLAZOS_DE_RESPUESTA = [/respuesta,? en \d+ d[ií]as/i, /\brespond\w*[^.]{0,40}\b\d+ d[ií]as/i, /acuse[^.]{0,40}\b\d+ horas/i, /dentro de las \d+ horas te confirm/i, /te confirma en el momento/i];
// Citas del pliego en la cara del público. Pedido del gerente (call del 20/09/2026): «hace mención del pliego; esas
// cosas que no aparezcan». Vale para las siglas Y para la palabra escrita con todas las letras: son la misma mención,
// y había ocho lugares que la escribían larga («según el Pliego de Especificaciones Técnicas Particulares…»), que
// ningún filtro de siglas habría agarrado.
// EXCEPCIÓN: /responsabilidad-civil/ (hasta el 06/10/2026, /transparencia/), donde la normativa ES el contenido y citarla es justamente lo institucional.
// (La excepción vive en verificar.ts, `SIN_PLIEGO`: es de una página, y una novedad nunca está en esa página.)
// La `fuente` de cada dato NO se borra de src/content/ —es la trazabilidad de por qué la web dice lo que dice—:
// deja de pintarse. Se apaga la UI, no se rompe el dato.
export const PROHIBIDOS_USUARIO = [/\bPET[GP]\b/, /\bpliego/i];
// 7c. Nada de variables sin reemplazar en lo que se lee: «el sistema de {formularios}» estuvo publicado en la
// política de privacidad hasta el 14/10/2026 (la frase iba entre comillas simples).
// Con punto también: `{contacto.formulario}` es el mismo error.
// Sin la bandera `g` (el archivo de reglas las lleva sin `g`): para recorrer todas, `new RegExp(VARIABLE_SIN_REEMPLAZAR, 'g')`.
export const VARIABLE_SIN_REEMPLAZAR = /\{[\w.áéíóúñ]+\}/;
// 8. Emojis en la UI: el sitio no los usa.
// Hasta el 28/11/2026 era solo U+1F300 a U+1FAFF, y pasaban los del teclado que viven en el plano básico: «⚠️ Corte en
// RN 9» es el título típico de una novedad. Ahora, por partes:
// - U+2600 a U+27BF, los bloques de símbolos varios y dingbats (⚠ ✅ ☎ ❤ ☀), con o sin selector;
// - los que se dibujan como emoji sin selector y viven fuera de esos bloques (Emoji_Presentation de Unicode): ⌚ ⌛
//   (U+231A, U+231B), ⏩ a ⏬ (U+23E9 a U+23EC), ⏰ (U+23F0), ⏳ (U+23F3), ◽ ◾ (U+25FD, U+25FE), ⬛ ⬜ (U+2B1B,
//   U+2B1C), ⭐ (U+2B50) y ⭕ (U+2B55);
// - U+FE0F, el selector que convierte en emoji un signo de texto (▶️ ↗️ ℹ️): solo, sin el signo, ya frena;
// - U+1F000 a U+1FAFF, el plano de los emojis. Arranca en U+1F000 y no en U+1F300 para tomar las banderas (🇦🇷 son
//   dos letras regionales, U+1F1E6 a U+1F1FF) y los recuadros como 🅿 y 🆕.
// Lo que la web sí usa queda afuera: el grado, la raya, los puntos suspensivos, las comillas tipográficas, ® y →.
// Sin `\p{}`: el sistema traduce esta expresión a Python a mano (`_como_python`), y cada \uHHHH y \u{…} pasa tal cual.
export const EMOJI =
  /[\u231A\u231B\u23E9-\u23EC\u23F0\u23F3\u25FD\u25FE\u2600-\u27BF\u2B1B\u2B1C\u2B50\u2B55\uFE0F\u{1F000}-\u{1FAFF}]/u;
// 16d. El cartel de muestra del estado de la traza: ninguna página lo trae.
export const DATOS_DE_EJEMPLO = 'Datos de ejemplo';

/** Mientras el estado de la traza se publique con datos de muestra, ninguna página puede mostrar marcadores de
 *  incidente sin el cartel que lo aclara (spec §10.1): un corte de ruta inventado que se lee como real es el error más
 *  caro del sitio. 16d. Los avisos de muestra del estado de la traza, que no pueden llegar a ninguna página. */
export const leerAvisosDeMuestra = (): string[] =>
  ((JSON.parse(readFileSync('src/content/estado-ruta.json', 'utf8')) as { incidentes?: { descripcion: string }[] }).incidentes ?? []).map((i) => i.descripcion);

// 10c. El puente mecánico entre src/lib/publicado.ts y lo que se emite.
//
// Hasta el 20/09/2026 no había ninguno, y se notó: se escondieron cinco secciones de Tarifas por falta de
// certificación del área y las preguntas frecuentes siguieron publicando EXACTAMENTE esos números —los
// porcentajes de descuento, los recargos por pasar sin pagar, la tarifa vecinal—, además de mandarlos al JSON-LD.
// El dato quedaba escondido en una página y publicado en otra, que es peor que no esconderlo. Lo encontró la
// revisión, no los tests: cada página se había escondido por su lado y nadie miraba el conjunto.
//
// Esto lo mira sobre el dist entero, o sea sobre lo que ve el público, y no sobre la intención del código. Si
// mañana aparece una página nueva con el mismo texto, se cae el build aunque no pase por ningún filtro.
// Los patrones son las frases DISTINTIVAS de cada dato, no palabras sueltas: un falso positivo acá bloquea el
// build de todo el sitio, así que valen más los que agarran poco y seguro.
export const TEXTOS_SIN_CERTIFICAR = [
  ['descuentosPorFrecuencia', [/pasada 36/i, /pasada 45/i, /pasada 61/i, /descuentos? por frecuencia/i]],
  ['tarifaDiferencial', [/tarifas? diferencial/i, /tarifa vecinal/i]],
  // Los dos trámites escondidos son vecinos-frentistas Y docentes, y los interruptores son independientes a
  // propósito (el trámite se puede confirmar antes que el monto, o al revés). Sin /docente/i, prender el monto y
  // no el trámite dejaba pasar el de docentes.
  ['tramiteVecinosFrentistas', [/frentista/i, /docente/i]],
  // `/una tarifa/` a secas NO sirve: una novedad publicada habla de «una tarifa tope», que es otra cosa.
  ['pasasteSinPagar', [/dos tarifas/i, /m[aá]s una tarifa/i, /tasa activa/i, /Banco Naci[oó]n/i, /pas(ar|aste|ás|an|é) sin pagar/i]],
  ['excesoDeCarga', [/veces la tarifa/i, /exceso de carga/i, /exceso del \d+ ?%/i]],
  // `/tarifa básica/` es un término genérico del contrato de concesión: el día que Transparencia explique cómo se
  // compone la tarifa, reventaría el build entero. Se guarda lo que es exclusivo de esa sección.
  ['categoriasFuturas', [/categor[ií]as que van a regir/i, /permiso de circulaci[oó]n especial/i]],
  // `obras` tiene además dos candados propios —la ruta no se genera (11b) y no queda ningún enlace (chequeo 1)—,
  // así que acá va solo lo que esos no cubren: prometerle al usuario un plan o un avance de obra.
  ['obras', [/avance de (las )?obras/i, /plan de obras/i]],
  // Reunión con el gerente del 01/10/2026. Que TelePASE es gratis estaba en Servicios, en Medios de pago (tres textos),
  // en la home, en una pregunta frecuente y en Trámites (tres textos más; los encontró la revisión, no la búsqueda
  // inicial). Se guardan las frases, no la palabra «gratis», que vale para el 140, la grúa y las exenciones.
  // `/no tienen costo/` va sin más contexto a propósito: hoy solo lo decía TelePASE, y si mañana lo dice otra cosa,
  // mejor que el build pregunte.
  ['telepaseSinCosto', [/TelePASE sin costo/i, /TelePASE gratis/i, /dispositivo es gratis/i, /dispositivo,? sin cargo/i, /Gratis, y en todas las estaciones/i, /no tienen costo/i, /son gratuitos para el usuario/i, /es gratis: la adhesi/i, /Todos son gratuitos/i]],
  ['sanitariosPublicos', [/sanitarios p[uú]blicos/i, /cambiador/i]],
  // «falta solicitar». La fila de la tabla de canales y las dos frases que lo prometían.
  ['canalWhatsapp', [/Se habilita a los 90 d[ií]as/i, /Abrir WhatsApp/i, /correo y WhatsApp/i, /0800 o WhatsApp/i]],
  // Segunda tanda (02/10/2026). El estado de la traza con datos de ejemplo y el formulario de trámites.
  ['estadoDeLaTraza', [/Datos de ejemplo/i, /Estado de la traza/i]],
  ['formularioTramites', [/Inici[aá] tu tr[aá]mite/i, /id="formulario-tramites"/]],
  // Tercera tanda (05/10/2026). El formulario de TelePASE, escondido otra vez: el único es el del CRM. Hasta el 04/10
  // el candado era el contrario (exigía el formulario en /contacto/, PETG 61.5 b); el choque está en los pendientes.
  ['formularioTelepase', [/id="formulario-telepase"/, /Consultas sobre tu TelePASE/i]],
  // La tarjeta de la grúa en Emergencias. El servicio sigue en Servicios: el patrón es el título de la tarjeta.
  ['gruaEnEmergencias', [/gratis y con tiempos comprometidos/i]],
  // `serviciosDeAreaDescanso` no tiene fila acá a propósito. Ese interruptor esconde la SECCIÓN de El tramo
  // que prometía decir qué hay adentro de cada área (agua, sanitarios), no la existencia del área: que una
  // estación TIENE un área de descanso es un dato cargado y confirmado, y el chip del mapa lo dice bien.
  // Un patrón sobre «área de descanso» marcaba la home, El tramo y las tres estaciones por algo correcto.
  // Lo que sí queda guardado, en tests/components/el-tramo.test.ts, son las dos mitades: que la sección no
  // se renderiza y que el dato fino sigue faltando.
] as const satisfies ReadonlyArray<readonly [ClavePublicada, ReadonlyArray<RegExp>]>;

/** Los interruptores de src/lib/publicado.ts que tienen frases en TEXTOS_SIN_CERTIFICAR. */
export type ClaveConTextos = (typeof TEXTOS_SIN_CERTIFICAR)[number][0];

/** Qué es cada interruptor, en criollo, para el motivo que lee el redactor: «Habla de ${esto}, y eso todavía no está
 *  confirmado para publicar.» Sin «el» adelante, que dejaría «de el» (lo mira tests/scripts/reglas.test.ts). */
export const DESCRIPCION_DE_INTERRUPTOR: Record<ClaveConTextos, string> = {
  descuentosPorFrecuencia: 'los descuentos por frecuencia',
  tarifaDiferencial: 'la tarifa diferencial',
  tramiteVecinosFrentistas: 'los trámites de vecinos frentistas y docentes',
  pasasteSinPagar: 'los recargos por pasar sin pagar',
  excesoDeCarga: 'los recargos por exceso de carga',
  categoriasFuturas: 'las categorías que van a regir más adelante',
  obras: 'los planes y avances de obras',
  telepaseSinCosto: 'TelePASE sin costo para el usuario',
  sanitariosPublicos: 'los sanitarios públicos',
  canalWhatsapp: 'la atención por WhatsApp',
  estadoDeLaTraza: 'la sección del estado de la traza',
  formularioTramites: 'la solicitud de trámites desde la web',
  formularioTelepase: 'las consultas de TelePASE por formulario',
  gruaEnEmergencias: 'la grúa gratis con tiempos comprometidos',
};

// ---------------------------------------------------------------------------------------------------------------------
// El archivo /reglas-de-publicacion.json (spec §7.3). Cada frase lleva un `motivo`: lo que el sistema le muestra al
// redactor al lado del campo, para que sepa qué cambiar sin entender la expresión.

/** Uno por expresión de PROHIBIDOS, buscado por su patrón (`.source`) y no por su lugar en la lista: reordenarla no le
 *  cambia el motivo a nadie. Una expresión nueva sin su motivo frena el armado (motivoDeProhibido). La de «efectivo»
 *  se toma de la lista para no copiar su patrón, que es largo: es la única que nombra esa palabra. */
const MOTIVOS_DE_PROHIBIDOS = new Map<string, string>([
  [/a confirmar/i.source, 'Dice «a confirmar»: la web no publica datos sin confirmar. Escribilo cuando esté confirmado, o sacá esa parte.'],
  [/corredor vial del centro/i.source, 'Dice «Corredor Vial del Centro»: ese nombre se sacó del sitio. Escribí «Tramo Centro» o «Covicen».'],
  // Sin el largo del tramo escrito (bug #1, 30/11/2026): lo carga el panel, y un motivo con «679 km» quedaría diciendo
  // un largo viejo el día que cambie.
  [NUMERO_681.source, 'Tiene el número 681, que la web no publica: no es el largo oficial del tramo. Si es otro dato (un kilómetro de la ruta, por ejemplo), consultalo con soporte antes de publicar.'],
  [
    PROHIBIDOS.find((r) => r.source.includes('efectivo'))?.source ?? 'efectivo',
    'Habla de pagar en efectivo: en la vía se cobra solo con medios electrónicos. Solo se puede decir que ya no se acepta («sin efectivo», «no se acepta en efectivo»).',
  ],
]);

/** El motivo de una expresión de PROHIBIDOS, por su patrón. Sin motivo, frena: el redactor no sabría qué cambiar. */
export const motivoDeProhibido = (r: RegExp): string => {
  const motivo = MOTIVOS_DE_PROHIBIDOS.get(r.source);
  if (!motivo) throw new Error(`${r} está en PROHIBIDOS sin su motivo en MOTIVOS_DE_PROHIBIDOS (scripts/lib/reglas.ts)`);
  return motivo;
};
const MOTIVO_PLAZO = 'Promete un plazo de respuesta (en días o en horas): la web no se compromete a responder en un plazo. Sacá el plazo.';
const MOTIVO_PLIEGO = 'Cita el pliego (PETG, PETP o la palabra «pliego»): la web no lo nombra. Decí lo mismo sin citarlo.';
const MOTIVO_VARIABLE = 'Tiene una palabra entre llaves, como {nombre}: es un dato que quedó sin completar. Escribí el texto final.';
const MOTIVO_EMOJI = 'Tiene un emoji: la web no los usa. Sacalo.';
const MOTIVO_DATOS_DE_EJEMPLO = 'Dice «Datos de ejemplo»: es el cartel de muestra del estado de la traza y no puede salir en la web.';
const MOTIVO_AVISO_DE_MUESTRA = 'Repite un aviso de muestra del estado de la traza: un corte o una demora inventados se leen como reales. Sacalo.';
const MOTIVO_API = 'Enlaza al servidor del sistema: la web no puede depender de él.';

type Frase = Reglas['frases'][number];

/** `.source` y `.flags` sin `g`: el sistema compila la expresión con esas dos cosas. */
const deRegExp = (r: RegExp, motivo: string): Frase => ({ patron: r.source, banderas: r.flags.replace('g', ''), motivo });

/** Un texto literal como expresión: los metacaracteres escapados (sin `/`, que dentro de `new RegExp` no lo es). Lo usa
 *  también scripts/verificar-api.ts para buscar el dominio de la API entre las frases. */
export const escapar = (texto: string): string => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const deLiteral = (texto: string, motivo: string, banderas = ''): Frase => ({ patron: escapar(texto), banderas, motivo });

/** Las reglas de este armado. Pura: los interruptores, las rutas, el dominio de la API, la hora y los avisos de muestra
 *  entran por parámetro (la integración de Astro los lee del build). Las frases condicionadas salen YA resueltas: solo
 *  las de los interruptores apagados en `publicado`. */
export const reglasDePublicacion = (o: {
  publicado: Record<string, boolean>;
  rutas: string[];
  apiHost: string | null;
  armadoEn: Date;
  avisosDeMuestra: string[];
}): Reglas => {
  const frases: Frase[] = [
    ...PROHIBIDOS.map((r) => deRegExp(r, motivoDeProhibido(r))),
    ...PLAZOS_DE_RESPUESTA.map((r) => deRegExp(r, MOTIVO_PLAZO)),
    ...PROHIBIDOS_USUARIO.map((r) => deRegExp(r, MOTIVO_PLIEGO)),
    deRegExp(VARIABLE_SIN_REEMPLAZAR, MOTIVO_VARIABLE),
    deRegExp(EMOJI, MOTIVO_EMOJI),
    ...TEXTOS_SIN_CERTIFICAR.flatMap(([clave, patrones]) =>
      o.publicado[clave] === true
        ? []
        : patrones.map((r) => deRegExp(r, `Habla de ${DESCRIPCION_DE_INTERRUPTOR[clave]}, y eso todavía no está confirmado para publicar.`)),
    ),
    deLiteral(DATOS_DE_EJEMPLO, MOTIVO_DATOS_DE_EJEMPLO),
    // Un aviso vacío sería una expresión vacía, que encuentra cualquier texto: frenaría toda publicación.
    ...o.avisosDeMuestra.filter((a) => a.trim() !== '').map((a) => deLiteral(a, MOTIVO_AVISO_DE_MUESTRA)),
    ...(o.apiHost ? [deLiteral(o.apiHost, MOTIVO_API, 'i')] : []),
  ];
  return { armadoEn: o.armadoEn.toISOString(), frases, rutas: [...o.rutas] };
};
