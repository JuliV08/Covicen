import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { esquemaReglas, esquemaSello } from '@/lib/datos/esquemas';
import { publicado } from '@/lib/publicado';
import {
  DATOS_DE_EJEMPLO,
  DESCRIPCION_DE_INTERRUPTOR,
  EMOJI,
  NUMERO_681,
  PLAZOS_DE_RESPUESTA,
  PROHIBIDOS,
  PROHIBIDOS_USUARIO,
  TEXTOS_SIN_CERTIFICAR,
  VARIABLE_SIN_REEMPLAZAR,
  escapar,
  leerAvisosDeMuestra,
  motivoDeProhibido,
  reglasDePublicacion,
} from '../../scripts/lib/reglas.ts';
import { apiHostDe, reglasDePublicacionIntegracion, rutasDe } from '../../scripts/lib/integracion-reglas.ts';
import { soloPortada } from '../../scripts/lib/solo-portada.ts';

// Lo que cada armado deja en /reglas-de-publicacion.json (spec §7.3): las frases que harían fallar el armado si una
// novedad las trae, para que el sistema las revise ANTES de publicar. Salen de las mismas constantes que usa
// verificar.ts, no de una copia: si las dos listas se separaran, el sistema dejaría publicar algo que tira el armado.
const base = {
  publicado,
  rutas: ['/', '/tarifas/'],
  apiHost: null,
  armadoEn: new Date('2026-11-24T06:07:12.000Z'),
  avisosDeMuestra: [] as string[],
};
const conPatron = (patron: string) => expect.objectContaining({ patron });

// Los hooks de Astro piden más cosas de las que estas integraciones usan (`dir` y `logger`): se les pasa solo eso.
type Hook = (o: never) => unknown;
const loggerMudo = { info: () => {}, warn: () => {} };
const correrBuildDone = async (hook: Hook | undefined, dist: string) =>
  hook?.({ dir: pathToFileURL(`${dist}/`), logger: loggerMudo } as never);

const temporales: string[] = [];
const distDePrueba = (archivos: Record<string, string>): string => {
  const dist = mkdtempSync(join(tmpdir(), 'covicen-reglas-'));
  temporales.push(dist);
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(dist, ruta)), { recursive: true });
    writeFileSync(join(dist, ruta), contenido);
  }
  return dist;
};
afterEach(() => {
  for (const d of temporales.splice(0)) rmSync(d, { recursive: true, force: true });
});

// 8. Foco 5 del plan: «⚠️ Corte en RN 9» es el título típico de una novedad. Hasta el 28/11/2026 la clase cubría solo
// U+1F300 a U+1FAFF, y los emojis del teclado que viven en el plano básico (⚠ ✅ ☎ ❤) pasaban en la web y en el sistema.
describe('EMOJI', () => {
  it.each([
    ['⚠️ Corte en RN 9', 'la advertencia con el selector de emoji'],
    ['Tramo habilitado ✅', 'la tilde verde'],
    ['☎ Atención al usuario', 'el teléfono sin selector'],
    ['Gracias por la paciencia ❤', 'el corazón sin selector'],
    ['Gracias por la paciencia ❤️', 'el corazón con el selector U+FE0F'],
    ['▶️ Mirá el video', 'un signo de texto que el selector vuelve emoji'],
    ['⏰ Nuevo horario', 'el despertador, fuera de los bloques de símbolos'],
    ['Feliz día de la Bandera 🇦🇷', 'la bandera, antes de U+1F300'],
    ['Obra en el km 120 🚧', 'el cono, que ya frenaba'],
  ])('frena «%s»: %s', (texto) => {
    expect(EMOJI.test(texto)).toBe(true);
  });

  it('deja pasar los signos que la web usa: grado, raya, puntos suspensivos, comillas tipográficas, ®, × y la flecha', () => {
    for (const texto of ['38 °C', 'km 120 – 130', 'Seguí…', '«despacio» y “sin apuro”', 'Covicen®', '2 × 1', 'Seguí → RN 9']) {
      expect(EMOJI.test(texto), texto).toBe(false);
    }
  });
});

// W6 (30/11/2026): `\b681\b` encontraba el 681 adentro de un precio, porque en «$ 1.681,50» el punto y la coma son
// bordes de palabra. Desde el bug #1 el sistema revisa cada precio del cuadro tal como lo escribe la web: no dejaba
// publicar un cuadro homologado con una categoría en $1.681,50, y la web armada desde sus archivos se frenaba igual.
// Ahora no frena cuando el 681 es parte de un número más grande (un dígito, un punto o una coma adelante; un dígito
// atrás). Con una letra pegada tampoco, como pasaba con `\b`: el HTML crudo trae hashes (`data-astro-cid-…`).
// W7 (M7 de la revisión final): «681.000» frenaba, con el motivo «no es el largo oficial del tramo». La web escribe los
// decimales con coma, así que un punto seguido de un dígito es un punto de miles: también lo vuelve parte de un número
// más grande. Un punto al final de la oración («el km 681.») sigue frenando, y la coma de los decimales atrás también
// («681,92 km», «$ 681,50»: el riesgo anotado en W6).
describe('NUMERO_681: el 681 solo, no adentro de un número más grande', () => {
  const FRENAN = ['681', '681 km', '681,92 km', 'los 681 kilómetros', '$681', '681.', 'El desvío queda en el km 681.', '681. Después, la RN 19', 'km-681', 'é681', '681é', '681,50', '$ 681,50', '681.a'];
  const PASAN = ['$ 1.681,50', '16.681', '2.681,00', '6810', '1681', '$\u00a01.681,90', '0,681', 'data-astro-cid-x681abcd', 'k681', '681.000', 'Pasaron 681.000 vehículos', '1.681.000', '$ 681.000,50'];

  // El patrón exacto, para copiarlo al sistema y al informe sin dudas.
  it('el patrón es este, sin barras invertidas', () => {
    expect(NUMERO_681.source).toBe('(?<![0-9A-Za-z_.,])681(?![0-9A-Za-z_]|[.][0-9])');
    expect(NUMERO_681.source).not.toContain('\\');
  });

  it.each(FRENAN)('frena «%s»', (texto) => {
    expect(NUMERO_681.test(texto)).toBe(true);
  });

  it.each(PASAN)('no frena «%s»', (texto) => {
    expect(NUMERO_681.test(texto)).toBe(false);
  });

  it('está en PROHIBIDOS, que es la lista que usa verificar.ts', () => {
    expect(PROHIBIDOS).toContain(NUMERO_681);
    const verificar = readFileSync('scripts/verificar.ts', 'utf8');
    expect(verificar).toMatch(/import \{[^}]*\bPROHIBIDOS,[^}]*\} from '\.\/lib\/reglas\.ts'/);
    expect(verificar).toContain('for (const p of PROHIBIDOS) if (p.test(crudo))');
  });

  // El sistema copia el patrón del archivo y lo compila él (spec del gestor §7.3): tiene que ser el mismo, con las
  // mismas banderas y su motivo, y frenar exactamente lo mismo que la expresión de verificar.ts.
  it('el patrón que se publica es el de verificar y frena lo mismo', () => {
    const { frases } = reglasDePublicacion(base);
    const publicada = frases.find((f) => f.motivo === motivoDeProhibido(NUMERO_681));
    expect(publicada).toEqual({ patron: NUMERO_681.source, banderas: '', motivo: motivoDeProhibido(NUMERO_681) });
    const compilada = new RegExp(publicada!.patron, publicada!.banderas);
    for (const texto of [...FRENAN, ...PASAN]) expect(compilada.test(texto), texto).toBe(NUMERO_681.test(texto));
  });

  // JS y Python no leen igual `\b`, `\w` ni `\d` (en Python son Unicode): con las clases escritas a mano, en ASCII y sin
  // banderas, el patrón frena lo mismo en los dos lados sin que el sistema tenga que reescribir nada.
  it('sin \\b, \\w, \\d ni \\p y sin banderas: clases ASCII escritas a mano', () => {
    expect(NUMERO_681.source).not.toMatch(/\\[bBwWdDp]/);
    expect(NUMERO_681.flags).toBe('');
  });
});

describe('reglasDePublicacion', () => {
  it('cada expresión de las listas sale en el archivo', () => {
    const { frases } = reglasDePublicacion(base);
    for (const r of [...PROHIBIDOS, ...PLAZOS_DE_RESPUESTA, ...PROHIBIDOS_USUARIO, VARIABLE_SIN_REEMPLAZAR, EMOJI]) {
      expect(frases, `falta ${r}`).toContainEqual(expect.objectContaining({ patron: r.source, banderas: r.flags.replace('g', '') }));
    }
  });

  // Todas las claves, no una de muestra: con todos los interruptores apagados sale cada frase con el motivo de su
  // interruptor; con todos prendidos, ninguna (las fijas quedan igual).
  it('cada condicionada sale con su interruptor apagado y no sale con su interruptor prendido', () => {
    const todos = (valor: boolean) => ({ ...publicado, ...Object.fromEntries(TEXTOS_SIN_CERTIFICAR.map(([clave]) => [clave, valor])) });
    const apagados = reglasDePublicacion({ ...base, publicado: todos(false) }).frases;
    const prendidos = reglasDePublicacion({ ...base, publicado: todos(true) }).frases;
    let condicionadas = 0;
    for (const [clave, patrones] of TEXTOS_SIN_CERTIFICAR) {
      for (const r of patrones) {
        condicionadas++;
        const frase = { patron: r.source, banderas: r.flags.replace('g', '') };
        expect(apagados, `${clave}: ${r} apagado`).toContainEqual({ ...frase, motivo: `Habla de ${DESCRIPCION_DE_INTERRUPTOR[clave]}, y eso todavía no está confirmado para publicar.` });
        expect(prendidos, `${clave}: ${r} prendido`).not.toContainEqual(expect.objectContaining(frase));
      }
    }
    expect(apagados.length - prendidos.length).toBe(condicionadas);
  });

  it('la condicionada le dice al redactor de qué habla, en criollo', () => {
    const { frases } = reglasDePublicacion({ ...base, publicado: { ...publicado, tarifaDiferencial: false } });
    expect(frases.find((f) => f.patron === /tarifas? diferencial/i.source)?.motivo).toBe(
      'Habla de la tarifa diferencial, y eso todavía no está confirmado para publicar.',
    );
  });

  it('todo interruptor con textos tiene su descripción', () => {
    expect(Object.keys(DESCRIPCION_DE_INTERRUPTOR).sort()).toEqual(TEXTOS_SIN_CERTIFICAR.map(([clave]) => clave).sort());
  });

  // El motivo se arma como «Habla de ${descripción}…»: una descripción que empiece con «el» dejaría «de el».
  it('ninguna descripción arranca con «el» (quedaría «Habla de el…»)', () => {
    for (const [clave, d] of Object.entries(DESCRIPCION_DE_INTERRUPTOR)) expect(d, clave).not.toMatch(/^el /i);
  });

  // Por patrón, no por posición: reordenar PROHIBIDOS no puede cambiarle el motivo a nadie.
  it('cada frase fija lleva su propio motivo', () => {
    const { frases } = reglasDePublicacion(base);
    const motivo = (patron: string) => frases.find((f) => f.patron === patron)?.motivo ?? '';
    const efectivo = PROHIBIDOS.find((r) => r.source.includes('efectivo'));
    expect(motivo('a confirmar')).toMatch(/^Dice «a confirmar»: /);
    expect(motivo('corredor vial del centro')).toContain('Corredor Vial del Centro');
    expect(motivo(NUMERO_681.source)).toContain('681');
    // Bug #1: el largo del tramo lo carga el panel. El motivo no lo repite, para no quedar diciendo un largo viejo.
    expect(motivo(NUMERO_681.source)).not.toMatch(/679/);
    expect(motivo(efectivo!.source)).toMatch(/^Habla de pagar en efectivo/);
    expect(new Set(PROHIBIDOS.map((r) => motivo(r.source))).size, 'dos expresiones con el mismo motivo').toBe(PROHIBIDOS.length);
    for (const f of frases) expect(f.motivo.length, f.patron).toBeGreaterThan(20);
  });

  it('el motivo de una prohibida se busca por su patrón, sin importar el orden ni el objeto', () => {
    expect(motivoDeProhibido(/corredor vial del centro/i)).toContain('Corredor Vial del Centro');
    expect(motivoDeProhibido(/a confirmar/i)).toMatch(/^Dice «a confirmar»/);
    expect(() => motivoDeProhibido(/una prohibida nueva/i)).toThrow(/sin su motivo/);
  });

  it('verificar.ts no declara listas propias', () => {
    const fuente = readFileSync('scripts/verificar.ts', 'utf8');
    expect(fuente).not.toMatch(/const [A-Z_]+ = \[\//);
    expect(fuente).not.toMatch(/\\u\{1F|\\u2600/);
  });

  it('con apiHost suma el dominio de la API escapado', () => {
    const { frases } = reglasDePublicacion({ ...base, apiHost: 'api.covicen.com.ar' });
    expect(frases).toContainEqual({ patron: 'api\\.covicen\\.com\\.ar', banderas: 'i', motivo: 'Enlaza al servidor del sistema: la web no puede depender de él.' });
  });

  it('sin apiHost no hay frase del dominio', () => {
    expect(reglasDePublicacion(base).frases.filter((f) => f.motivo.startsWith('Enlaza al servidor'))).toEqual([]);
  });

  it('los avisos de muestra van escapados', () => {
    const { frases } = reglasDePublicacion({ ...base, avisosDeMuestra: ['Corte (total) km 12'] });
    expect(frases).toContainEqual(expect.objectContaining({ patron: 'Corte \\(total\\) km 12', banderas: '' }));
  });

  it('un literal escapado vuelve a encontrar su texto, y solo ese', () => {
    const aviso = 'Corte [total] km 12.5 (RN 9) $ ^ * + ? {1} | \\ fin';
    const { frases } = reglasDePublicacion({ ...base, avisosDeMuestra: [aviso] });
    const f = frases.find((x) => x.banderas === '' && x.motivo.includes('aviso de muestra'));
    const r = new RegExp(f!.patron, f!.banderas);
    expect(r.test(`Hoy: ${aviso}`)).toBe(true);
    expect(r.test(aviso.replace('12.5', '1205'))).toBe(false);
  });

  it('un aviso vacío no se vuelve una frase (una expresión vacía frenaría todo)', () => {
    const { frases } = reglasDePublicacion({ ...base, avisosDeMuestra: ['', '   '] });
    expect(frases.every((f) => f.patron.trim() !== '')).toBe(true);
  });

  it('el cartel «Datos de ejemplo» sale como literal, sin banderas', () => {
    expect(reglasDePublicacion(base).frases).toContainEqual(expect.objectContaining({ patron: DATOS_DE_EJEMPLO, banderas: '' }));
  });

  it('los avisos de muestra se leen del estado de la traza del repo', () => {
    const estado = JSON.parse(readFileSync('src/content/estado-ruta.json', 'utf8')) as { incidentes?: { descripcion: string }[] };
    expect(leerAvisosDeMuestra()).toEqual((estado.incidentes ?? []).map((i) => i.descripcion));
  });

  it('todas las frases compilan como RegExp de JS', () => {
    const { frases } = reglasDePublicacion({ ...base, apiHost: 'api.covicen.com.ar', avisosDeMuestra: leerAvisosDeMuestra() });
    for (const f of frases) expect(() => new RegExp(f.patron, f.banderas), f.patron).not.toThrow();
  });

  it('el resultado cumple esquemaReglas', () => {
    const reglas = reglasDePublicacion({ ...base, apiHost: 'api.covicen.com.ar', avisosDeMuestra: leerAvisosDeMuestra() });
    expect(esquemaReglas.safeParse(reglas).success).toBe(true);
    expect(reglas.armadoEn).toBe('2026-11-24T06:07:12.000Z');
    expect(reglas.rutas).toEqual(['/', '/tarifas/']);
  });
});

describe('rutasDe', () => {
  it('rutasDe arma rutas con barra y conserva documentos', () => {
    const dist = distDePrueba({
      'index.html': '',
      'tarifas/index.html': '',
      'documentos/poliza.pdf': '',
      '404.html': '',
      '_astro/index.abc.css': '',
      'publicado.json': '{}',
    });
    expect(rutasDe(dist)).toEqual(['/', '/documentos/poliza.pdf', '/tarifas/']);
  });

  it('sin documentos/ no se cae', () => {
    expect(rutasDe(distDePrueba({ 'index.html': '' }))).toEqual(['/']);
  });
});

describe('apiHostDe', () => {
  // Sin puerto (decisión del 27/11): con API_URL=http://localhost:8000 el dominio es `localhost`.
  it('es el hostname de API_URL, sin puerto, solo con FUENTE_DATOS=api', () => {
    expect(apiHostDe({ FUENTE_DATOS: 'api', API_URL: 'https://api.covicen.com.ar' })).toBe('api.covicen.com.ar');
    expect(apiHostDe({ FUENTE_DATOS: 'api', API_URL: 'http://localhost:8000' })).toBe('localhost');
    expect(apiHostDe({ FUENTE_DATOS: 'local', API_URL: 'https://api.covicen.com.ar' })).toBeNull();
    expect(apiHostDe({})).toBeNull();
  });

  // Sin API_URL con FUENTE_DATOS=api el que frena el armado es src/lib/config.ts, con su propio mensaje.
  it('con api y sin API_URL devuelve null en vez de romper la config', () => {
    expect(apiHostDe({ FUENTE_DATOS: 'api', API_URL: '' })).toBeNull();
  });

  // Mal escrita, `new URL` tira un «Invalid URL» que no dice qué variable ni qué se esperaba; sin protocolo
  // (`localhost:8000`) ni siquiera tira: lee `localhost:` como protocolo y deja el dominio vacío.
  it('con una API_URL mal escrita frena el armado diciendo qué variable y qué valor espera', () => {
    for (const malEscrita of ['api.covicen.com.ar', 'localhost:8000', 'ftp://api.covicen.com.ar', 'https://']) {
      expect(() => apiHostDe({ FUENTE_DATOS: 'api', API_URL: malEscrita }), malEscrita).toThrow(`API_URL no es una dirección válida: «${malEscrita}».`);
      expect(() => apiHostDe({ FUENTE_DATOS: 'api', API_URL: malEscrita }), malEscrita).toThrow('por ejemplo https://api.covicen.com.ar');
    }
  });
});

describe('la integración del armado', () => {
  it('escribe reglas-de-publicacion.json en dist con las rutas que hay', async () => {
    const dist = distDePrueba({ 'index.html': '', 'novedades/index.html': '' });
    await correrBuildDone(reglasDePublicacionIntegracion({ apiHost: 'api.covicen.com.ar' }).hooks['astro:build:done'] as Hook, dist);
    const reglas = esquemaReglas.parse(JSON.parse(readFileSync(join(dist, 'reglas-de-publicacion.json'), 'utf8')));
    expect(reglas.rutas).toEqual(['/', '/novedades/']);
    expect(reglas.frases).toContainEqual(conPatron('api\\.covicen\\.com\\.ar'));
    expect(reglas.armadoEn).toMatch(/Z$/);
  });

  it('va después de la poda de la portada sola en astro.config.mjs (si no, listaría rutas borradas)', () => {
    const configuracion = readFileSync('astro.config.mjs', 'utf8');
    const poda = configuracion.indexOf('soloPortada(!sitioCompleto)');
    const reglas = configuracion.indexOf('reglasDePublicacionIntegracion(');
    expect(poda).toBeGreaterThan(0);
    expect(reglas).toBeGreaterThan(poda);
  });

  it('la poda de la portada sola conserva el sello y las reglas', async () => {
    const dist = distDePrueba({
      'index.html': '<html></html>',
      'tarifas/index.html': '',
      '_astro/.gitkeep': '',
      'publicado.json': '{}',
      'reglas-de-publicacion.json': '{}',
    });
    await correrBuildDone(soloPortada(true).hooks['astro:build:done'] as Hook, dist);
    expect(existsSync(join(dist, 'tarifas', 'index.html'))).toBe(false);
    expect(existsSync(join(dist, 'publicado.json'))).toBe(true);
    expect(existsSync(join(dist, 'reglas-de-publicacion.json'))).toBe(true);
  });
});

// Corpus compartido con el sistema (decisión del 27/11). JS y Python no leen igual `\b`, `\w` y `\d` (en JS son
// ASCII; en Python, Unicode), y el sistema reescribe esas clases a ASCII para frenar exactamente lo que frena la web.
// Este archivo dice qué hace la web con cada texto; el sistema corre los mismos casos contra el mismo archivo de reglas.
describe('casos compartidos con el sistema (tests/fixtures/armado)', () => {
  type Caso = { texto: string; debeFrenar: boolean; motivo: string };
  const reglas = esquemaReglas.parse(JSON.parse(readFileSync('tests/fixtures/armado/reglas-de-publicacion.json', 'utf8')));
  const casos = JSON.parse(readFileSync('tests/fixtures/armado/reglas-casos.json', 'utf8')) as Caso[];
  const frases = reglas.frases.map((f) => ({ ...f, r: new RegExp(f.patron, f.banderas) }));
  const frena = (texto: string) => frases.some((f) => f.r.test(texto));

  it('el archivo de reglas es el de un armado: con el dominio de la API, con /novedades/ y sin /obras/', () => {
    expect(reglas.armadoEn).toMatch(/Z$/);
    expect(reglas.frases).toContainEqual(conPatron('api\\.covicen\\.com\\.ar'));
    expect(reglas.rutas).toContain('/novedades/');
    expect(reglas.rutas).not.toContain('/obras/');
  });

  // El fixture es la salida de reglasDePublicacion con TODOS los interruptores de TEXTOS_SIN_CERTIFICAR apagados (así
  // trae las condicionadas enteras), `apiHost: 'api.covicen.com.ar'`, las rutas de un armado del sitio completo
  // (`rutasDe('dist')`) y los avisos de muestra del repo, en JSON con dos espacios. Si una lista de reglas.ts cambia y el
  // fixture no, el sistema corre su corpus contra reglas viejas. No mira publicado.ts: prender un interruptor no lo rompe.
  it('el fixture trae cada expresión de las listas fijas y de todas las condicionadas', () => {
    const fijas = [...PROHIBIDOS, ...PLAZOS_DE_RESPUESTA, ...PROHIBIDOS_USUARIO, VARIABLE_SIN_REEMPLAZAR, EMOJI];
    const condicionadas = TEXTOS_SIN_CERTIFICAR.flatMap(([, patrones]) => [...patrones]);
    const esperadas = [...fijas, ...condicionadas].map((r) => ({ patron: r.source, banderas: r.flags.replace('g', '') }));
    esperadas.push({ patron: DATOS_DE_EJEMPLO, banderas: '' });
    for (const e of esperadas) {
      const esta = reglas.frases.some((f) => f.patron === e.patron && f.banderas === e.banderas);
      expect(esta, `/${e.patron}/${e.banderas} no está en tests/fixtures/armado/reglas-de-publicacion.json: regenerá el fixture y revisá el corpus`).toBe(true);
    }
  });

  // El otro lado (revisión de W3): una frase del fixture que reglas.ts ya no tiene (se borró o se cambió) haría que el
  // sistema frene textos que la web publica tranquila. Todo lo del fixture sale de reglas.ts, de los avisos de muestra
  // del repo o del dominio de la API con que se generó.
  it('cada frase del fixture sale de reglas.ts (ninguna sobra)', () => {
    const fijas = [...PROHIBIDOS, ...PLAZOS_DE_RESPUESTA, ...PROHIBIDOS_USUARIO, VARIABLE_SIN_REEMPLAZAR, EMOJI];
    const condicionadas = TEXTOS_SIN_CERTIFICAR.flatMap(([, patrones]) => [...patrones]);
    const deReglas = [...fijas, ...condicionadas].map((r) => `/${r.source}/${r.flags.replace('g', '')}`);
    const literales = [DATOS_DE_EJEMPLO, ...leerAvisosDeMuestra()].map((t) => `/${escapar(t)}/`);
    const conocidas = new Set([...deReglas, ...literales, `/${escapar('api.covicen.com.ar')}/i`]);
    for (const f of reglas.frases) {
      expect(conocidas.has(`/${f.patron}/${f.banderas}`), `/${f.patron}/${f.banderas} está en el fixture y no en scripts/lib/reglas.ts: regenerá el fixture`).toBe(true);
    }
  });

  it('el sello que acompaña cumple el contrato', () => {
    const sello = esquemaSello.parse(JSON.parse(readFileSync('tests/fixtures/armado/publicado.json', 'utf8')));
    expect(sello.armadoEn).toMatch(/Z$/);
    expect(Object.keys(sello.colecciones.novedades ?? {}).length).toBeGreaterThan(0);
  });

  it('el corpus tiene forma y tamaño razonables', () => {
    expect(casos.length).toBeGreaterThanOrEqual(25);
    // 52 desde el 28/11/2026: los casos de «efectivo» con guion (la dirección de una nota y el id de un subtítulo) y
    // los emojis del plano básico (⚠ ✅ ☎ ❤, con y sin selector), el despertador y la bandera. 58 desde el 30/11/2026
    // (W6): el 681 adentro de un precio y de un número con miles, el largo con decimales, «$681» y un hash del armado.
    // 60 desde W7: «681.000» (miles con punto atrás) y «$ 681,50» (sigue frenando, el riesgo anotado en W6).
    expect(casos.length).toBeLessThanOrEqual(60);
    for (const c of casos) {
      expect(typeof c.texto).toBe('string');
      expect(typeof c.debeFrenar).toBe('boolean');
      expect(c.motivo.length).toBeGreaterThan(5);
    }
    expect(new Set(casos.map((c) => c.texto)).size, 'hay textos repetidos').toBe(casos.length);
  });

  it('toda frase con \\b, \\w o \\d tiene al menos un caso que la dispara', () => {
    for (const f of frases.filter((x) => /\\[bwd]/.test(x.patron))) {
      expect(casos.some((c) => c.debeFrenar && f.r.test(c.texto)), `ningún caso dispara ${f.patron}`).toBe(true);
    }
  });

  it.each(casos)('«$texto» → frena: $debeFrenar', ({ texto, debeFrenar, motivo }) => {
    expect(frena(texto), motivo).toBe(debeFrenar);
  });
});
