// Chequeos sobre dist/ sin navegador. Uso: pnpm verificar (hace build antes).
// Otra carpeta, como primer argumento: `node scripts/verificar.ts dist-api` (lo usa pnpm verificar:api, que arma aparte
// para no pisar el dist/ que publica Pages). Sin argumento, dist/.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { FileSystemConfigLoader, HtmlValidate, type ConfigData } from 'html-validate';
import { loadEnv } from 'vite';
import { contraste, leerTemas } from './lib/contraste.ts';
import {
  REPERTORIO_DEL_EDITOR,
  archivosDe,
  etiquetasFueraDelRepertorio,
  existeDestino,
  hrefsConEsquemaProhibido,
  jsonLdDe,
  linksInternos,
  paginasDe,
  imagenesDeAfuera,
  referenciasAlServidor,
  sinDibujo,
  textoVisible,
} from './lib/html.ts';
import { apiHostDe } from './lib/integracion-reglas.ts';
import { alcanzables } from './lib/solo-portada.ts';
import { paresContraste } from './lib/pares.ts';
import {
  DATOS_DE_EJEMPLO,
  EMOJI,
  PLAZOS_DE_RESPUESTA,
  PROHIBIDOS,
  PROHIBIDOS_USUARIO,
  TEXTOS_SIN_CERTIFICAR,
  VARIABLE_SIN_REEMPLAZAR,
  leerAvisosDeMuestra,
} from './lib/reglas.ts';
import { publicado } from '../src/lib/publicado.ts';
import { esquemaReglas, esquemaSello, type Tramo } from '../src/lib/datos/esquemas.ts';
import { numero } from '../src/lib/formato.ts';
import { tramoDelArmado } from './lib/datos-del-armado.ts';
import { baseDe, sitioDe } from '../src/lib/direcciones.ts';
import { esIndexable, esProduccion } from '../src/lib/indexacion.ts';
import { ID_GOOGLE_ANALYTICS, ID_TAG_MANAGER, idAnalyticsActivo, idTagManagerActivo } from '../src/lib/analitica.ts';

const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');
// El sitio y la base, con la regla de src/lib/direcciones.ts: la misma que usa el armado.
const base = baseDe(env.PUBLIC_BASE_PATH);
const sitio = sitioDe(env.PUBLIC_SITE_URL);
// La misma regla que src/lib/config.ts y astro.config.mjs: sin la variable, el sitio entero (desde el 06/10/2026). Si
// este control leyera distinto que el build, Amplify armaría una cosa, verificaría otra, fallaría y no publicaría nada.
const sitioCompleto = (env.PUBLIC_SITIO_COMPLETO ?? '') === '' || env.PUBLIC_SITIO_COMPLETO === 'true';
// La misma regla que src/lib/config.ts, del mismo módulo: el sitio entero en el dominio oficial (desde el 06/10/2026).
const indexable = esIndexable({ sitioCompleto, sitio: env.PUBLIC_SITE_URL ?? '', noIndexar: env.PUBLIC_NO_INDEXAR });
// Google Analytics: en toda página del build de producción, y en ninguna fuera de él (14/10/2026). Misma regla que el sitio.
const enProduccion = esProduccion({ sitioCompleto, sitio: env.PUBLIC_SITE_URL ?? '' });
const gaActivo = idAnalyticsActivo(ID_GOOGLE_ANALYTICS, enProduccion);
const gtmActivo = idTagManagerActivo(ID_TAG_MANAGER, enProduccion);
// ¿Este build va a parar a un hosting, o es alguien compilando en su máquina? `CI` lo pone GitHub Actions;
// `AWS_APP_ID`, el build de Amplify. Sirve para exigir cosas que en local serían molestas y afuera son errores.
const hospedado = Boolean(process.env.CI || process.env.AWS_APP_ID);
// El dominio de la API en modo API (FUENTE_DATOS=api), con la misma regla que astro.config.mjs; null en modo local.
// `apiHost` es el nombre solo (el que usa `image.domains`); `servidorApi`, el host con puerto, que es lo que distingue
// a la API del sitio cuando comparten nombre (localhost:8000 y localhost:4321).
const apiHost = apiHostDe(env);
const servidorApi = apiHost ? new URL(env.API_URL!).host : null;
const DIST = process.argv[2] || 'dist';
if (!existsSync(DIST)) {
  console.error(
    `verificar: no existe la carpeta ${DIST}/. ¿Está bien escrita? Sin nada, se verifica dist/ (lo arma \`pnpm build\`); \`pnpm verificar:api\` arma y verifica dist-api/.`,
  );
  process.exit(1);
}
const fallos: string[] = [];
const fallo = (m: string) => fallos.push(m);

// Las listas de textos prohibidos (PROHIBIDOS, PLAZOS_DE_RESPUESTA, PROHIBIDOS_USUARIO, TEXTOS_SIN_CERTIFICAR…) viven
// en scripts/lib/reglas.ts desde el 27/11/2026, con la historia de cada una: de ahí salen también las reglas que cada
// armado deja para el sistema (/reglas-de-publicacion.json). Acá solo se aplican.
// El tramo del armado (bug #1, 30/11/2026): el largo que tienen que decir la portada y El tramo, y las estaciones que
// tienen que tener su página, salen del mismo tramo que usó el armado (scripts/lib/datos-del-armado.ts), con la misma
// lectura del entorno que este archivo. Antes estaban escritos acá (679 y seis estaciones): un largo o una estación
// nuevos, cargados en el panel, frenaban un armado válido o dejaban pasar una página faltante. Sin el tramo no se
// inventa: se avisa y esos dos controles no corren.
let tramo: Tramo | null = null;
try {
  tramo = await tramoDelArmado(env);
} catch (e) {
  fallo(`no se pudo leer el tramo del armado (${(e as Error).message}): sin el dato no se controlan el largo del tramo ni sus estaciones`);
}
const largoDelTramo = tramo ? numero(tramo.km) : null;
// Como palabra entera, igual que el «\b679\b» de antes: «679,03» lo contiene; «1679», no.
// `numero` da dígitos, puntos de miles y coma: el punto es lo único que hay que escapar.
const dichoElLargo = largoDelTramo ? new RegExp(`\\b${largoDelTramo.replace(/\./g, '\\.')}\\b`) : null;
// La puerta del QR del folleto de TelePASE (14/10/2026): no se indexa nunca.
const SIN_INDEXAR = ['telepase/index.html'];
// /telepase/ tampoco lleva Tag Manager: pasa enseguida a otra web y no le da tiempo a nada (22/12/2026).
const SIN_TAG_MANAGER = ['telepase/index.html'];
// EXCEPCIÓN a PROHIBIDOS_USUARIO: /responsabilidad-civil/, donde la normativa ES el contenido (ver scripts/lib/reglas.ts).
const SIN_PLIEGO = (nombre: string) => !nombre.startsWith('responsabilidad-civil');
// 16d (abajo). Los avisos de muestra del estado de la traza, que no pueden llegar a ninguna página.
const avisosDeMuestra = leerAvisosDeMuestra();
const paginas = paginasDe(DIST).filter((p) => !p.includes('404'));
console.log(`Verificando ${paginas.length} páginas${DIST === 'dist' ? '' : ` de ${DIST}/`} (base ${base}, indexable ${indexable}, ${sitioCompleto ? 'sitio completo' : 'PORTADA SOLA'})…`);

// Validador de HTML (pliego 61.7: estándares W3C), con la configuración del repo (.htmlvalidate.json) pasada a mano y
// `root: true`. Antes FileSystemConfigLoader la buscaba desde la carpeta de cada página hacia arriba: con el armado
// fuera del repo (una carpeta temporal) no la encontraba, validaba sin reglas y se caía con las directivas
// `html-validate-disable-block` que usa el sitio (revisión de W4, vuelta 1). Así valida igual en cualquier carpeta.
// JSON no admite comentarios, así que lo que ahí se apaga o se afina se justifica acá:
// - no-inline-style: Astro emite `style="--i: 0"` (escalonado) y las coordenadas del mapa; son variables, no presentación.
// - no-trailing-whitespace: espacios al final de línea del HTML emitido; cosmético, el lector no lo ve.
// - require-sri: el único script de terceros es el cargador del formulario de Bitrix24 en /contacto/ (01/10/2026), y
//   no se puede firmar: Bitrix lo publica con versión propia y el propio código lo pide con un parámetro que cambia cada
//   3 minutos. Lo que entra a la página está acotado por el esquema (lib/datos/esquemas: solo un cargador del CDN de
//   Bitrix24). Fuera de eso no hay scripts ni hojas de terceros: la fuente es autoalojada.
// - long-title 90 (por defecto 70): los títulos de las novedades llevan además el sufijo " · Covicen".
// - tel-non-breaking con ignoreClasses ["tel-prosa"]: la regla exige &nbsp; en TODO espacio dentro de un <a href="tel:">.
//   Vale para "Emergencias 140" o "Llamar al 140" (se usa &nbsp;), pero la tarjeta de accesos rápidos de la home es
//   un enlace tel: con una frase entera ("Llamá al 140 o pedí asistencia…"): sin cortes de línea desbordaría en el
//   celular, y el número (140) es una sola palabra que no puede partirse. Esos enlaces llevan la clase `tel-prosa`
//   y la regla los saltea. Nada más se apaga.

const configHtml = JSON.parse(readFileSync(new URL('../.htmlvalidate.json', import.meta.url), 'utf8')) as ConfigData;
const validador = new HtmlValidate(new FileSystemConfigLoader({ ...configHtml, root: true }));

for (const ruta of paginas) {
  const html = readFileSync(ruta, 'utf8');
  const nombre = relative(DIST, ruta).replace(/\\/g, '/');
  // 1. links internos
  for (const href of new Set(linksInternos(html))) if (!existeDestino(DIST, base, href)) fallo(`${nombre}: link roto → ${href}`);
  // 2. metadatos (el <title> se cuenta solo en <head>: los SVG del mapa tienen <title> de tooltip)
  const head = /<head>([\s\S]*?)<\/head>/.exec(html)?.[1] ?? '';
  if ((head.match(/<title>/g) ?? []).length !== 1) fallo(`${nombre}: debe haber exactamente un <title> en <head>`);
  if (!/<meta name="description" content="[^"]{20,}"/.test(html)) fallo(`${nombre}: falta description (≥ 20 chars)`);
  if (!/<link rel="canonical" href="https?:\/\//.test(html)) fallo(`${nombre}: falta canonical absoluta`);
  if (indexable && /<link rel="canonical" href="http:\/\/localhost/.test(html)) fallo(`${nombre}: canonical apunta a localhost en un build indexable (falta PUBLIC_SITE_URL)`);
  // Y en un build que va a un hosting, un canonical a localhost está mal SIEMPRE, con o sin indexación. No es
  // teórico: el build del 18/09/2026 que estuvo publicado en www.covicen.com.ar salió así, porque se compiló sin
  // PUBLIC_SITE_URL. El chequeo de arriba no lo agarró justamente porque ese build tampoco era indexable.
  // `CI` lo pone GitHub Actions; `AWS_APP_ID`, el build de Amplify. En la máquina de uno, localhost es correcto.
  if (hospedado && /<link rel="canonical" href="http:\/\/localhost/.test(html)) fallo(`${nombre}: canonical apunta a localhost en un build hospedado (falta PUBLIC_SITE_URL)`);
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) fallo(`${nombre}: debe haber exactamente un <h1>`);
  if (!html.includes('<html lang="es-AR"')) fallo(`${nombre}: falta lang="es-AR"`);
  // 3. JSON-LD
  let bloques: unknown[] = [];
  try {
    bloques = jsonLdDe(html);
  } catch (e) {
    fallo(`${nombre}: JSON-LD inválido (${(e as Error).message})`);
  }
  const tipos = bloques.map((b) => (b as { '@type'?: string })['@type']);
  if (!tipos.includes('Organization')) fallo(`${nombre}: falta Organization`);
  if (nombre.startsWith('preguntas-frecuentes') && !tipos.includes('FAQPage')) fallo(`${nombre}: falta FAQPage`);
  for (const b of bloques) if (!(b as Record<string, unknown>)['@context']) fallo(`${nombre}: bloque JSON-LD sin @context`);
  // 4. emergencias: el 140 (número corto del pliego) en toda página
  if (!/href="tel:140"/.test(html)) fallo(`${nombre}: falta el tel:140 de emergencias`);
  // 5. vigencia en tarifas
  if (nombre.startsWith('tarifas') && !html.includes('Vigencia')) fallo(`${nombre}: la tabla de tarifas debe mostrar la vigencia`);
  // PETG 61.5 b (el formulario de consultas de TelePASE): el build lo exigía en /contacto/ desde el 25/09/2026. Se
  // sacó el 05/10, cuando se escondió a pedido («el único que vamos a usar es el del CRM»); ahora lo cuida la fila
  // de TEXTOS_SIN_CERTIFICAR, y el choque con el pliego está en docs/pendientes-de-confirmacion.md.
  // PETG 61.5 a: el de reclamos, consultas y sugerencias. Desde el 01/10/2026 es el del CRM (Bitrix24) y, si el dato
  // vuelve a null, el propio; las dos versiones llevan el mismo id, que es lo que el build exige.
  if (nombre.startsWith('contacto') && !html.includes('id="reclamos"')) fallo(`${nombre}: falta el formulario de reclamos, consultas y sugerencias (PETG 61.5 a)`);
  // 10. textos prohibidos y datos oficiales (spec 2026-09-13 §2, §3, §12.1.2): criterio "esconder", marca y el largo
  // del tramo (el del dato desde el bug #1; antes, 679 escrito).
  // Los prohibidos se buscan en el HTML crudo (meta, alt, aria-label, JSON-LD incluidos); los obligatorios, en el texto visible.
  // S5 (30/11/2026): el crudo de las reglas de textos (las cuatro de acá abajo) va sin lo que nadie lee —la geometría
  // del mapa y los datos del dibujo, scripts/lib/html.ts `sinDibujo`—. Una ciudad que el panel ubicaba en x = 681
  // frenaba el armado por «el 681». Va para las cuatro y no solo para PROHIBIDOS: todas buscan textos que alguien lee,
  // y una regla con números (un porcentaje, un plazo) caería en la misma falsa alarma.
  const crudo = sinDibujo(html);
  for (const p of PROHIBIDOS) if (p.test(crudo)) fallo(`${nombre}: contiene ${p}`);
  if (SIN_PLIEGO(nombre)) for (const p of PROHIBIDOS_USUARIO) if (p.test(crudo)) fallo(`${nombre}: cita el pliego en la cara del público (${p})`);
  // Sobre el HTML crudo Y sobre el texto visible normalizado. Lo segundo no es redundante: una frase partida por
  // una etiqueta («50 veces» y «la tarifa vigente» salen en dos <dd> distintos) NUNCA puede coincidir en el crudo, y
  // así se colaba entera. Lo primero tampoco sobra: agarra lo que vive en meta, alt, aria-label y JSON-LD.
  const plano = textoVisible(html).replace(/\s+/g, ' ');
  // 10c. El puente mecánico entre src/lib/publicado.ts y lo que se emite (por qué existe: scripts/lib/reglas.ts).
  for (const [clave, patrones] of TEXTOS_SIN_CERTIFICAR) {
    if (publicado[clave]) continue;
    for (const p of patrones) {
      if (p.test(crudo) || p.test(plano)) fallo(`${nombre}: publica ${p}, y publicado.${clave} está apagado`);
    }
  }
  // Con el espacio duro pasado a espacio: «24&nbsp;horas» es la misma promesa.
  const planoLlano = plano.replace(/&nbsp;|\u00a0/g, ' ');
  for (const p of PLAZOS_DE_RESPUESTA) if (p.test(crudo) || p.test(plano) || p.test(planoLlano)) fallo(`${nombre}: promete un plazo de respuesta (${p})`);
  const visible = plano;
  if (dichoElLargo && (nombre === 'index.html' || nombre.startsWith('el-tramo')) && !dichoElLargo.test(visible)) fallo(`${nombre}: falta la longitud del tramo (${largoDelTramo} km)`);
  if (!visible.includes('Última actualización')) fallo(`${nombre}: falta "Última actualización" en el pie`);
  // 16d. Estado de la traza (19/11/2026): se consulta en vivo y el build no arma ningún aviso. Ninguna página trae el
  // cartel de muestra ni un aviso de src/content/estado-ruta.json (un corte inventado que se lee como real es el peor
  // error posible), y todo bloque en vivo sabe a dónde preguntar.
  if (html.includes(DATOS_DE_EJEMPLO)) fallo(`${nombre}: trae el cartel «${DATOS_DE_EJEMPLO}» del estado de la traza`);
  for (const d of avisosDeMuestra) if (html.includes(d)) fallo(`${nombre}: publica un aviso de muestra del estado de la traza («${d.slice(0, 40)}…»)`);
  for (const [s] of html.matchAll(/<section\b[^>]*\bdata-estado-en-vivo\b[^>]*>/g)) if (!/\bdata-url="[^"]+"/.test(s)) fallo(`${nombre}: bloque del estado de la traza sin data-url`);
  // 7. indexabilidad. /telepase/ es la excepción: la puerta del QR del folleto no se indexa nunca (14/10/2026).
  const tieneNoindex = html.includes('content="noindex, nofollow"');
  const siempreNoindex = SIN_INDEXAR.includes(nombre);
  if (indexable && tieneNoindex && !siempreNoindex) fallo(`${nombre}: noindex presente en un build indexable (sitio entero en el dominio oficial)`);
  if ((!indexable || siempreNoindex) && !tieneNoindex) fallo(`${nombre}: falta noindex${siempreNoindex ? ' (esta página no se indexa nunca)' : ' en un build no indexable'}`);
  // 7b. Google Analytics (14/10/2026): en producción, una vez en cada página (dos veces contaría doble); fuera de
  // producción, en ninguna (Pages, la rama de revisión y la máquina de uno no cuentan, y la política no lo nombra).
  const cargasGa = (html.match(/googletagmanager\.com\/gtag\/js/g) ?? []).length;
  if (gaActivo && (cargasGa !== 1 || !html.includes(`gtag/js?id=${gaActivo}`))) fallo(`${nombre}: Google Analytics tiene que cargarse una vez, con ${gaActivo} (se carga ${cargasGa})`);
  if (!gaActivo && /googletagmanager\.com|google-analytics\.com/.test(html)) fallo(`${nombre}: carga Google Analytics fuera del build de producción`);
  // 7b, Tag Manager (22/12/2026): en producción, una vez en cada página menos /telepase/; fuera de producción, en ninguna
  // (además de la línea de arriba). Y un solo arranque (`gtag('js')`) aunque estén los dos: dos arranques dispararían dos
  // veces las etiquetas del contenedor que van con cada página.
  const cargasGtm = (html.match(/googletagmanager\.com\/gtm\.js/g) ?? []).length;
  const gtmEsperado = gtmActivo !== null && !SIN_TAG_MANAGER.includes(nombre);
  if (gtmEsperado && (cargasGtm !== 1 || !html.includes(`gtm.js?id=${gtmActivo}`))) fallo(`${nombre}: Tag Manager tiene que cargarse una vez, con ${gtmActivo} (se carga ${cargasGtm})`);
  if (!gtmEsperado && cargasGtm > 0) fallo(`${nombre}: carga Tag Manager donde no va`);
  if ((html.match(/gtag\(\s*['"]js['"]/g) ?? []).length > 1) fallo(`${nombre}: arranca Google más de una vez (gtag('js'))`);
  // 7c. Nada de variables sin reemplazar en lo que se lee (la historia, en scripts/lib/reglas.ts). La expresión va sin
  // `g` en el archivo de reglas; para recorrerlas todas con matchAll hace falta una copia con `g`.
  for (const m of plano.matchAll(new RegExp(VARIABLE_SIN_REEMPLAZAR, 'g'))) fallo(`${nombre}: muestra una variable sin reemplazar → ${m[0]}`);
  // 8. accesibilidad básica estática
  // `alt` vacío es válido (imagen decorativa); Astro lo puede emitir como `alt` a secas o `alt=""`.
  for (const m of html.matchAll(/<img\b(?![^>]*\balt(?:[\s=>/]))[^>]*>/g)) fallo(`${nombre}: <img> sin alt → ${m[0].slice(0, 60)}`);
  if (!html.includes('href="#contenido"')) fallo(`${nombre}: falta skip link`);
  if (EMOJI.test(html)) fallo(`${nombre}: hay emojis en la UI`);
  // 13. HTML válido (pliego 61.7: estándares W3C). Reglas apagadas y por qué: ver .htmlvalidate.json.
  const reporte = await validador.validateString(html, ruta);
  for (const r of reporte.results) for (const m of r.messages) fallo(`${nombre}: HTML ${m.ruleId} (${m.line}:${m.column}) ${m.message}`);
  // 14. ningún enlace externo abre en otra pestaña sin rel="noopener"
  for (const m of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) if (!/rel="[^"]*noopener/.test(m[0])) fallo(`${nombre}: target=_blank sin noopener → ${m[0].slice(0, 80)}`);
  // 15. ningún href usa un esquema raro: solo http(s), tel:, mailto:, anclas y rutas del sitio. El tramo y el tarifario
  // los va a mandar el backend (FUENTE_DATOS=api) y un `javascript:` en un href es ejecución de código con un click.
  // El contrato (lib/datos/esquemas) y esHttp (lib/rutas) lo atajan antes; esto lo comprueba sobre el HTML emitido.
  for (const h of new Set(hrefsConEsquemaProhibido(html))) fallo(`${nombre}: href con un esquema no permitido → ${h.slice(0, 60)}`);
  // 18. Modo API (spec del gestor de contenidos, §7.4 y §8.7): ninguna página le pide nada al servidor del sistema. Las
  // fotos de portada se bajan y se optimizan al armar (astro.config.mjs, `image.domains`); si una quedara con su
  // dirección original, la web publicada dependería del sistema y se rompería el día que se mude o se caiga.
  // Se compara el host con puerto de cada dirección (y de cada candidato de un srcset), no el nombre como texto: con
  // la API y el sitio en el mismo nombre (localhost:8000 y localhost:4321) caían el canonical y el og.png de todas las
  // páginas, y 127.0.0.1 encontraba 127.0.0.10. Y como una foto de otro dominio tampoco se optimiza, toda imagen que la
  // página pide o comparte (img, source, og:image, twitter:image, JSON-LD) tiene que ser del sitio (revisión de W4,
  // vuelta 1). La dirección que ya se dijo como del servidor del sistema no se repite como imagen de afuera; se compara
  // por valor y no por host (revisión de C1): referenciasAlServidor mira atributos, y una foto del sistema que está solo
  // en el JSON-LD, descartada por host, no la decía nadie.
  if (apiHost && servidorApi) {
    const alServidor = new Set(referenciasAlServidor(html, env.API_URL!, sitio));
    for (const r of alServidor) fallo(`${nombre}: apunta al servidor del sistema (${servidorApi}) → ${r.slice(0, 120)}`);
    for (const u of imagenesDeAfuera(html, sitio)) {
      if (!alServidor.has(u)) fallo(`${nombre}: pide una imagen de afuera del sitio (${new URL(u, `${sitio}/`).host}) → ${u.slice(0, 120)}`);
    }
  }
  // 19. Modo API (27/11/2026): el cuerpo de cada novedad, solo con las etiquetas del repertorio del editor. El sistema lo
  // valida antes de publicar, pero su validador (markdown-it) y el procesador de Markdown de la web no leen igual, y
  // cuerpos que allá pasaban salían acá con fotos externas, código o notas al pie. La web es la última barrera.
  if (apiHost && /^novedades\/[^/]+\/index\.html$/.test(nombre)) {
    const fuera = etiquetasFueraDelRepertorio(html);
    if (fuera === null) fallo(`${nombre}: no se encuentra el cuerpo de la novedad (.prose-covicen) para revisar sus etiquetas`);
    else for (const t of fuera) fallo(`${nombre}: el cuerpo de la novedad trae <${t}>, que no está en el repertorio del editor (${[...REPERTORIO_DEL_EDITOR].join(', ')})`);
  }
}

// 6. contraste de tokens usados, en los dos temas (la lista de pares vive en scripts/lib/pares.ts)
const temas = leerTemas(readFileSync('src/styles/tokens.css', 'utf8'));
for (const [tema, tokens] of Object.entries(temas)) {
  for (const [a, b] of paresContraste) {
    if (!tokens[a] || !tokens[b]) { fallo(`tema ${tema}: falta el token --color-${tokens[a] ? b : a}`); continue; }
    const r = contraste(tokens[a]!, tokens[b]!);
    if (r < 4.5) fallo(`tema ${tema}: contraste ${a}/${b} = ${r.toFixed(2)} < 4.5`);
  }
}

// 10b. textos prohibidos también en los json y xml emitidos (sitemap, datos): "ausentes en todo dist/".
// No se miran js/css/svg: ahí la regla del 681 haría match en hashes de assets o valores numéricos, y ningún texto de
// usuario vive en esos archivos. Tampoco los PDF de documentos/ (05/10/2026): la póliza de responsabilidad civil es un
// documento firmado de la aseguradora y va tal cual llegó, aunque diga «681,92 km» (anotado en los pendientes).
// Tampoco reglas-de-publicacion.json (27/11/2026): trae A PROPÓSITO las frases prohibidas, es la lista que el sistema
// usa para no dejarlas publicar. Su forma la mira el chequeo 17.
const REGLAS_JSON = 'reglas-de-publicacion.json';
for (const archivo of archivosDe(DIST).filter((a) => /\.(json|xml)$/.test(a) && relative(DIST, a) !== REGLAS_JSON)) {
  const contenido = readFileSync(archivo, 'utf8');
  for (const p of [...PROHIBIDOS, ...PLAZOS_DE_RESPUESTA]) if (p.test(contenido)) fallo(`${relative(DIST, archivo)}: contiene ${p}`);
}

// 17. Los dos archivos que cada armado deja en la raíz para el sistema, en los dos modos y también con la portada sola:
// el sello /publicado.json (qué versión de cada novedad quedó en la web: spec del gestor de contenidos §7.6) y
// /reglas-de-publicacion.json (§7.3). Si falta uno o no cumple su contrato, el sistema no puede confirmar lo que
// publica o no puede revisar antes de publicar: se frena acá y no en producción.
for (const [archivo, esquema] of [['publicado.json', esquemaSello], [REGLAS_JSON, esquemaReglas]] as const) {
  const ruta = join(DIST, archivo);
  if (!existsSync(ruta)) {
    fallo(`falta ${DIST}/${archivo}, que lee el sistema`);
    continue;
  }
  let datos: unknown;
  try {
    datos = JSON.parse(readFileSync(ruta, 'utf8'));
  } catch (e) {
    fallo(`${DIST}/${archivo} no es JSON (${(e as Error).message})`);
    continue;
  }
  const r = esquema.safeParse(datos);
  if (!r.success) fallo(`${DIST}/${archivo} no cumple su contrato: ${r.error.issues.map((i) => `${i.path.join('.') || '(raíz)'} ${i.message}`).join('; ')}`);
}

// 11. páginas que tienen que existir (una por estación de peaje). Solo con el sitio entero: con la portada sola no
// existe ninguna de las dos cosas, y lo que hay que verificar es justamente lo contrario (16b).
if (sitioCompleto) {
  // Las estaciones, las del tramo del armado (bug #1): una que el panel suma también tiene que tener su página.
  for (const slug of tramo?.cabinas.map((c) => c.slug) ?? []) {
    if (!existsSync(join(DIST, 'peajes', slug, 'index.html'))) fallo(`falta la página /peajes/${slug}/`);
  }
  for (const p of ['asistencia', 'tramites']) if (!existsSync(join(DIST, p, 'index.html'))) fallo(`falta la página /${p}/`);

  // 11b. El espejo del control de arriba: las páginas que un interruptor apagado tiene que dejar FUERA del build.
  // El pedido de la call del 20/09/2026 no fue "no la enlaces" sino que no exista: una página viva sin enlaces se
  // indexa igual. Esto mira el dist de verdad y el sitemap, no la intención del código: si mañana alguien vuelve a
  // poner src/pages/obras.astro como ruta fija, el interruptor deja de mandar y acá se cae.
  const sitemap = existsSync(join(DIST, 'sitemap-0.xml')) ? readFileSync(join(DIST, 'sitemap-0.xml'), 'utf8') : '';
  // Políticas y Transparencia, desde el 02/10/2026 (reunión con el gerente del 01/10).
  for (const [ruta, prendida] of [['obras', publicado.obras], ['politicas', publicado.politicas], ['responsabilidad-civil', publicado.transparencia], ['proveedores', publicado.proveedores]] as const) {
    if (prendida) continue;
    if (existsSync(join(DIST, ruta, 'index.html'))) fallo(`/${ruta}/ está apagada en src/lib/publicado.ts y el build la generó igual`);
    if (sitemap.includes(`/${ruta}/`)) fallo(`/${ruta}/ está apagada y el sitemap la lista`);
  }

  // La puerta del QR del folleto existe y no está en el sitemap (astro.config.mjs la filtra).
  if (!existsSync(join(DIST, 'telepase', 'index.html'))) fallo('falta la página /telepase/, la del QR del folleto de TelePASE');
  if (sitemap.includes('/telepase/')) fallo('/telepase/ es la puerta del QR del folleto y el sitemap la lista');

  // Y que no haya quedado ninguna página eliminada a propósito (§4.4 del prompt del 20/09: se elimina, no se oculta).
  for (const ruta of ['trabaja-con-nosotros']) {
    if (existsSync(join(DIST, ruta, 'index.html'))) fallo(`/${ruta}/ se eliminó del sitio y volvió a aparecer en el build`);
  }
}

// 16b. Portada sola: que no se haya colado nada más. Es el control que le da sentido al default invertido —si la
// poda de scripts/lib/solo-portada.ts fallara en silencio, se publicaría el sitio entero creyendo que no—, así que
// mira el dist de verdad y no la intención: una sola página, un solo destino en el sitemap y el robots cerrado.
if (!sitioCompleto) {
  const htmls = archivosDe(DIST).filter((a) => a.endsWith('.html')).map((a) => relative(DIST, a).split(sep).join('/')).sort();
  if (htmls.join(' ') !== '404.html index.html') fallo(`portada sola: en dist tiene que quedar solo index.html y su copia 404.html, quedaron: ${htmls.join(', ')}`);
  const urls = (readFileSync(join(DIST, 'sitemap-0.xml'), 'utf8').match(/<loc>/g) ?? []).length;
  if (urls !== 1) fallo(`portada sola: el sitemap lista ${urls} URL, tiene que listar solo la portada`);
  if (!/^Disallow: \/$/m.test(readFileSync(join(DIST, 'robots.txt'), 'utf8'))) fallo('portada sola: el robots.txt tiene que estar cerrado (Disallow: / a secas)');
  const portada = readFileSync(join(DIST, 'index.html'), 'utf8');
  if (!/href="tel:140"/.test(portada)) fallo('portada sola: la portada perdió el tel:140');
  if (!/Próximamente/.test(portada)) fallo('portada sola: la portada no dice «Próximamente»');
  // Ningún enlace a una página despublicada. Con trailingSlash: always una página termina en barra y un asset no,
  // así que la barra final es lo que separa «página» de «favicon, hoja de estilos o tipografía».
  for (const href of new Set(linksInternos(portada))) {
    if (href.endsWith('/') && href !== base) fallo(`portada sola: la portada enlaza a ${href}, que no está publicado`);
  }
  // Y que la poda no se haya llevado nada que la portada usa. El chequeo 1 solo mira los `href` (la hoja de estilos
  // y la tipografía precargada); las fotos y las otras dos tipografías salen de `src`, `srcset` y `url()` del CSS,
  // que nadie miraba. Se usa el MISMO cierre transitivo que hace la poda: si se equivoca, se equivoca acá también,
  // así que además se exige que no sobre ningún archivo (un huérfano es la señal de que el barrido quedó corto).
  const astro = join(DIST, '_astro');
  const usa = alcanzables([portada], (a) => (existsSync(join(astro, a)) ? readFileSync(join(astro, a), 'utf8') : undefined));
  for (const archivo of usa) if (!existsSync(join(astro, archivo))) fallo(`portada sola: falta _astro/${archivo}, que la portada usa`);
  for (const archivo of readdirSync(astro)) if (!usa.has(archivo)) fallo(`portada sola: sobra _astro/${archivo}, que no usa nadie`);
}

// 16c. Sitio completo: que la portada sea la home y no «Próximamente». Sin esto, si el alias `@portada` de
// astro.config.mjs se resolviera al revés se publicarían las 30 páginas con un cartel de portada y CI en verde.
if (sitioCompleto && /Próximamente/.test(readFileSync(join(DIST, 'index.html'), 'utf8'))) {
  fallo('sitio completo: la portada dice «Próximamente» (el alias @portada se resolvió al revés)');
}

// 12. la hoja de impresión (pliego 61.7) está en el CSS emitido, con el encabezado de la hoja y las URL de los enlaces externos
const css = readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(DIST, '_astro', f), 'utf8')).join('\n');
if (!css.includes('@media print')) fallo('el CSS emitido no tiene la hoja de impresión (@media print)');
if (!css.includes('attr(data-fecha)') || !css.includes('attr(href)')) fallo('la hoja de impresión emitida perdió el encabezado o las URL de los enlaces');
// 12b. Los logos del pie se pintan con una máscara dentro de un @supports que tiene que conservar la variante con
// prefijo. Con la condición al revés, el compilador de CSS la reducía a `(mask-image:none)` y los Chrome anteriores al
// 120 y los Safari anteriores al 15.4 mostraban el nombre en vez del logo. Se mira acá, en el CSS emitido, porque el
// fuente estaba bien y el problema lo generaba el build. Solo si el pie está en el build (la portada sola no lo tiene).
// (El compilador envuelve la condición en otro paréntesis: `@supports ((-webkit-mask-image:none) or (mask-image:none))`.)
if (css.includes('logo-institucional') && !/@supports[^{]*-webkit-mask-image:\s*none/.test(css)) {
  fallo('el CSS emitido perdió la variante -webkit- del @supports de los logos del pie');
}

// 9. presupuesto de JS enviado
const archivosJs = readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.js'));
const totalJs = archivosJs.reduce((s, f) => s + gzipSync(readFileSync(join(DIST, '_astro', f))).length, 0);
console.log(`JS total: ${archivosJs.length} archivos, ${(totalJs / 1024).toFixed(1)} KB gz`);
// 7b, en los JS: Google Analytics cargado desde un script del sitio (y no desde el HTML de /telepase/) llegaría a
// todas las páginas que usen ese script, y el control de cada página no lo vería (revisión del 14/10/2026).
for (const f of archivosJs) if (/googletagmanager\.com|google-analytics\.com/.test(readFileSync(join(DIST, '_astro', f), 'utf8'))) fallo(`_astro/${f}: carga Google Analytics, que se carga solo desde el HTML (Base.astro y /telepase/)`);
if (totalJs > 30 * 1024) fallo(`JS enviado ${(totalJs / 1024).toFixed(1)} KB gz > 30 KB`);
// `existsSync` antes de medir: og.png sale de `node scripts/generar-og.ts` y está gitignoreado, así que en un
// clone limpio puede no estar. Sin esta guarda el script moría con un ENOENT en vez de decir qué falta.
if (!existsSync(join(DIST, 'og.png'))) {
  fallo(`falta ${DIST}/og.png (lo genera \`node scripts/generar-og.ts\`, que corre como primer paso de \`pnpm build\`)`);
} else {
  const og = statSync(join(DIST, 'og.png')).size;
  if (og > 300 * 1024) fallo(`og.png pesa ${(og / 1024).toFixed(0)} KB > 300 KB`);
}

if (fallos.length) {
  console.error(`\n${fallos.length} fallo(s):\n- ${fallos.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nOK: ${paginas.length} páginas verificadas, 0 fallos.`);
