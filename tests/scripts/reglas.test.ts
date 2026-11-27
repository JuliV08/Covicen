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
  PLAZOS_DE_RESPUESTA,
  PROHIBIDOS,
  PROHIBIDOS_USUARIO,
  TEXTOS_SIN_CERTIFICAR,
  VARIABLE_SIN_REEMPLAZAR,
  leerAvisosDeMuestra,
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

describe('reglasDePublicacion', () => {
  it('cada expresión de las listas sale en el archivo', () => {
    const { frases } = reglasDePublicacion(base);
    for (const r of [...PROHIBIDOS, ...PLAZOS_DE_RESPUESTA, ...PROHIBIDOS_USUARIO, VARIABLE_SIN_REEMPLAZAR, EMOJI]) {
      expect(frases, `falta ${r}`).toContainEqual(expect.objectContaining({ patron: r.source, banderas: r.flags.replace('g', '') }));
    }
  });

  it('las condicionadas salen solo con su interruptor apagado', () => {
    const fuente = /tarifas? diferencial/i.source;
    expect(reglasDePublicacion({ ...base, publicado: { ...publicado, tarifaDiferencial: false } }).frases).toContainEqual(conPatron(fuente));
    expect(reglasDePublicacion({ ...base, publicado: { ...publicado, tarifaDiferencial: true } }).frases).not.toContainEqual(conPatron(fuente));
  });

  it('la condicionada le dice al redactor de qué habla, en criollo', () => {
    const { frases } = reglasDePublicacion({ ...base, publicado: { ...publicado, tarifaDiferencial: false } });
    expect(frases.find((f) => f.patron === /tarifas? diferencial/i.source)?.motivo).toBe(
      'Habla de la tarifa diferencial, que todavía no está confirmado para publicar.',
    );
  });

  it('todo interruptor con textos tiene su descripción', () => {
    expect(Object.keys(DESCRIPCION_DE_INTERRUPTOR).sort()).toEqual(TEXTOS_SIN_CERTIFICAR.map(([clave]) => clave).sort());
  });

  // El motivo se arma como «Habla de ${descripción}…»: una descripción que empiece con «el» dejaría «de el».
  it('ninguna descripción arranca con «el» (quedaría «Habla de el…»)', () => {
    for (const [clave, d] of Object.entries(DESCRIPCION_DE_INTERRUPTOR)) expect(d, clave).not.toMatch(/^el /i);
  });

  it('cada frase fija lleva su propio motivo', () => {
    const { frases } = reglasDePublicacion(base);
    const motivo = (r: RegExp) => frases.find((f) => f.patron === r.source)?.motivo ?? '';
    const [aConfirmar, corredor, km681, efectivo] = PROHIBIDOS;
    expect(motivo(aConfirmar!)).toMatch(/^Dice «a confirmar»: /);
    expect(motivo(corredor!)).toContain('Corredor Vial del Centro');
    expect(motivo(km681!)).toContain('681');
    expect(motivo(efectivo!)).toContain('efectivo');
    for (const f of frases) expect(f.motivo.length, f.patron).toBeGreaterThan(20);
  });

  it('verificar.ts no declara listas propias', () => {
    const fuente = readFileSync('scripts/verificar.ts', 'utf8');
    expect(fuente).not.toMatch(/const [A-Z_]+ = \[\//);
    expect(fuente).not.toContain('\\u{1F300}');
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

  it('el sello que acompaña cumple el contrato', () => {
    const sello = esquemaSello.parse(JSON.parse(readFileSync('tests/fixtures/armado/publicado.json', 'utf8')));
    expect(sello.armadoEn).toMatch(/Z$/);
    expect(Object.keys(sello.colecciones.novedades ?? {}).length).toBeGreaterThan(0);
  });

  it('el corpus tiene forma y tamaño razonables', () => {
    expect(casos.length).toBeGreaterThanOrEqual(25);
    expect(casos.length).toBeLessThanOrEqual(40);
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
