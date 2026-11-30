import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { argumentos, compararArmados, fuenteEquivocada, paginasAComparar, primerasDiferencias, sinElSelloDelArmado } from '../../scripts/lib/comparar-armados.ts';

// Bug #1, cierre (spec §10): la web armada desde el sistema tiene que dar el mismo HTML que armada desde sus archivos.
// Estas son las partes puras de scripts/comparar-armados.ts: qué se saca antes de comparar, qué páginas se comparan y
// cómo se muestran las diferencias.

// Lo que cambia entre dos armados locales seguidos (30/11/2026: dos armados del mismo código, a las 15:36 y a las
// 17:04, comparados renglón por renglón): la hora del pie y la fecha de la hoja de impresión. Nada más.
const pagina = (hora: string, fecha: string, cuerpo = '<p>Hola</p>') =>
  `<!DOCTYPE html><html lang="es-AR"><head><title>x</title></head><body class="flex" data-sitio="localhost:4321" data-fecha="${fecha}">${cuerpo}` +
  `<footer><span data-astro-cid-jo6i4kqk>Última actualización:</span> <time datetime="${hora}" data-astro-cid-jo6i4kqk>${
    hora.startsWith('2026-11-30T18') ? '30 de noviembre de 2026, 15:36' : '1 de diciembre de 2026, 00:04'
  }</time></footer></body></html>`;

describe('sinElSelloDelArmado', () => {
  it('dos armados a distinta hora, y de días distintos, quedan iguales', () => {
    const a = pagina('2026-11-30T18:36:15.531Z', '30/11/2026');
    const b = pagina('2026-12-01T03:04:44.571Z', '01/12/2026');
    expect(a).not.toBe(b);
    expect(sinElSelloDelArmado(a)).toBe(sinElSelloDelArmado(b));
  });

  it('una diferencia de contenido sigue estando', () => {
    const a = pagina('2026-11-30T18:36:15.531Z', '30/11/2026', '<p>$1.850,10</p>');
    const b = pagina('2026-11-30T18:36:15.531Z', '30/11/2026', '<p>$1.850,11</p>');
    expect(sinElSelloDelArmado(a)).not.toBe(sinElSelloDelArmado(b));
  });

  it('no toca otras fechas: las de una novedad o la vigencia del cuadro son datos', () => {
    const cuerpo = '<time datetime="2026-10-11">11 de octubre de 2026</time><time datetime="2026-08-24T10:00:00.000Z">24 de agosto de 2026, 07:00</time><p data-fecha="11/10/2026">x</p>';
    const a = pagina('2026-11-30T18:36:15.531Z', '30/11/2026', cuerpo);
    expect(sinElSelloDelArmado(a)).toContain(cuerpo);
  });
});

describe('paginasAComparar', () => {
  const local = ['index.html', '404.html', 'tarifas/index.html', 'el-tramo/index.html', 'medios-de-pago/index.html', 'preguntas-frecuentes/index.html', 'peajes/franck/index.html', 'peajes/carcarana/index.html', 'novedades/index.html', 'novedades/una-nota/index.html', 'novedades/2/index.html', 'contacto/index.html', 'quienes-somos/index.html', 'tarifas/imprimir/index.html'];

  // W7 (M1 de la revisión final): se comparaban solo las de la spec §10, y quedaban afuera páginas que dependen del tramo
  // (Quiénes somos, Emergencias, Seguridad vial, Contacto). Desde W7 el pie de todas las páginas dice las rutas y las
  // provincias del tramo, así que se comparan todas. Las de novedades no: la web y el sistema tienen novedades distintas
  // hasta que el sistema las importe, y no son del tramo ni del tarifario.
  it('primero las de la spec §10, después Quiénes somos, Emergencias, Seguridad vial y Contacto, y después todas las demás menos las de novedades', () => {
    expect(paginasAComparar(local, local)).toEqual([
      'index.html',
      'tarifas/index.html',
      'el-tramo/index.html',
      'peajes/carcarana/index.html',
      'peajes/franck/index.html',
      'medios-de-pago/index.html',
      'preguntas-frecuentes/index.html',
      'quienes-somos/index.html',
      'emergencias/index.html',
      'seguridad-vial/index.html',
      'contacto/index.html',
      '404.html',
      'tarifas/imprimir/index.html',
    ]);
  });

  it('una estación que está de un solo lado también se compara (y va a faltar del otro)', () => {
    const api = [...local.filter((p) => p !== 'peajes/franck/index.html'), 'peajes/totoras/index.html'];
    expect(paginasAComparar(local, api).filter((p) => p.startsWith('peajes/'))).toEqual(['peajes/carcarana/index.html', 'peajes/franck/index.html', 'peajes/totoras/index.html']);
  });

  it('cualquier otra página que está de un solo lado también se compara; una de novedades, no', () => {
    const api = [...local, 'servicios/index.html', 'novedades/otra-nota/index.html'];
    expect(paginasAComparar(local, api)).toContain('servicios/index.html');
    expect(paginasAComparar(local, api).filter((p) => p.startsWith('novedades/'))).toEqual([]);
  });

  it('acepta las rutas con la barra de Windows', () => {
    expect(paginasAComparar(['peajes\\franck\\index.html', 'servicios\\index.html'], [])).toEqual(expect.arrayContaining(['peajes/franck/index.html', 'servicios/index.html']));
    expect(paginasAComparar(['novedades\\index.html'], [])).not.toContain('novedades/index.html');
  });
});

// Dos armados de mentira en una carpeta temporal: cada fija, una estación, og.png y el sello.
const carpetas: string[] = [];
afterEach(() => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
});
const FIJAS = ['index.html', 'tarifas/index.html', 'el-tramo/index.html', 'medios-de-pago/index.html', 'preguntas-frecuentes/index.html', 'quienes-somos/index.html', 'emergencias/index.html', 'seguridad-vial/index.html', 'contacto/index.html'];
const armado = (fuente: 'local' | 'api', archivos: Record<string, string | Buffer> = {}) => {
  const carpeta = mkdtempSync(join(tmpdir(), `comparar-${fuente}-`));
  carpetas.push(carpeta);
  const todos: Record<string, string | Buffer> = {
    ...Object.fromEntries(FIJAS.map((p) => [p, pagina('2026-11-30T18:36:15.531Z', '30/11/2026', `<p>${p}</p>`)])),
    'peajes/franck/index.html': pagina('2026-11-30T18:36:15.531Z', '30/11/2026', '<p>Franck $1.850,10</p>'),
    'og.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]),
    'publicado.json': JSON.stringify({ armadoEn: '2026-11-30T18:36:15.531Z', fuente, colecciones: {} }),
    ...archivos,
  };
  for (const [ruta, contenido] of Object.entries(todos)) {
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true });
    writeFileSync(join(carpeta, ruta), contenido);
  }
  return carpeta;
};

describe('compararArmados', () => {
  it('dos armados iguales salvo la hora: todo idéntico, og.png incluido', () => {
    const otraHora = Object.fromEntries(FIJAS.map((p) => [p, pagina('2026-12-01T03:04:44.571Z', '01/12/2026', `<p>${p}</p>`)]));
    const r = compararArmados(armado('local'), armado('api', otraHora));
    expect(r.distintas).toBe(0);
    expect(r.renglones).toContain('og.png: idénticas');
    expect(r.renglones).toContain('quienes-somos/index.html: idénticas');
    expect(r.total).toBe(FIJAS.length + 2);
  });

  // W7 (M1): og.png lleva las rutas y el largo del tramo, y se rehace en cada armado. Se compara byte a byte.
  it('og.png distinto difiere, aunque todas las páginas den iguales', () => {
    const r = compararArmados(armado('local'), armado('api', { 'og.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 4]) }));
    expect(r.distintas).toBe(1);
    expect(r.renglones).toContain('og.png: DIFIERE (los bytes no son los mismos)');
  });

  it('og.png que falta de un lado difiere y dice de qué lado falta', () => {
    const api = armado('api');
    rmSync(join(api, 'og.png'));
    const r = compararArmados(armado('local'), api);
    expect(r.distintas).toBe(1);
    expect(r.renglones).toContain('og.png: DIFIERE, falta en el armado con la API');
  });

  it('una página que no es de las fijas también se compara; una nota distinta, no', () => {
    const r = compararArmados(
      armado('local', { 'servicios/index.html': '<p>a</p>', 'novedades/una-nota/index.html': '<p>de la web</p>' }),
      armado('api', { 'servicios/index.html': '<p>b</p>', 'novedades/una-nota/index.html': '<p>del sistema</p>' }),
    );
    expect(r.distintas).toBe(1);
    expect(r.renglones).toContain('servicios/index.html: DIFIERE desde el renglón 2 (renglones partidos en cada «>»)');
    expect(r.renglones.join('\n')).not.toContain('novedades/');
  });
});

// W7 (M2 de la revisión final): si FUENTE_DATOS=api no llegara al armado, los dos saldrían de los archivos del repo y
// darían «idénticas» sin haber probado nada. El sello de cada armado (publicado.json) dice de dónde leyó los datos.
describe('fuenteEquivocada', () => {
  it('el armado con la API que dice «local» no leyó de la API: lo dice', () => {
    const carpeta = armado('local');
    expect(fuenteEquivocada(carpeta, 'api')).toBe(`${join(carpeta, 'publicado.json')} dice fuente «local» y tendría que decir «api»: el armado con la API no leyó de la API, y la comparación no probaría nada`);
  });

  it('cada armado con su fuente: nada que decir', () => {
    expect(fuenteEquivocada(armado('api'), 'api')).toBeNull();
    expect(fuenteEquivocada(armado('local'), 'local')).toBeNull();
  });

  it('el armado local que dice «api» tampoco sirve', () => {
    expect(fuenteEquivocada(armado('api'), 'local')).toMatch(/dice fuente «api» y tendría que decir «local»/);
  });

  it('sin sello, o con un sello que no se entiende, no se sabe de dónde leyó: lo dice', () => {
    const sinSello = armado('api');
    rmSync(join(sinSello, 'publicado.json'));
    expect(fuenteEquivocada(sinSello, 'api')).toMatch(/falta .*publicado\.json: no se sabe de dónde leyó los datos el armado/);
    expect(fuenteEquivocada(armado('api', { 'publicado.json': '{"fuente":"otra"}' }), 'api')).toMatch(/publicado\.json no se entiende: no se sabe de dónde leyó los datos el armado/);
  });
});

describe('primerasDiferencias', () => {
  it('iguales da null', () => {
    expect(primerasDiferencias('<p>a</p><p>b</p>', '<p>a</p><p>b</p>')).toBeNull();
  });

  it('dice desde qué renglón difiere y muestra los primeros renglones distintos de cada lado', () => {
    const a = '<ul><li>Carcarañá</li><li>$1.850,10</li><li>Franck</li></ul>';
    const b = '<ul><li>Carcarañá</li><li>$1.850,11</li><li>Franck</li></ul>';
    expect(primerasDiferencias(a, b)).toEqual({ renglon: 5, local: ['$1.850,10</li>'], api: ['$1.850,11</li>'] });
  });

  it('lo que sobra de un lado aparece y el otro queda vacío', () => {
    expect(primerasDiferencias('<p>a</p>', '<p>a</p><p>b</p>')).toEqual({ renglon: 3, local: [], api: ['<p>', 'b</p>'] });
  });

  it('muestra pocos renglones y los corta largos', () => {
    const largo = 'x'.repeat(500);
    const d = primerasDiferencias(`<p>${largo}</p><p>1</p><p>2</p><p>3</p><p>4</p>`, '<p>y</p>', { maximo: 3, ancho: 50 })!;
    expect(d.local).toHaveLength(3);
    expect(d.local[0]).toBe(`${'x'.repeat(50)}…`);
  });
});

describe('argumentos', () => {
  it('lee --api, con o sin el «--» que agrega pnpm, y le saca la barra final', () => {
    expect(argumentos(['--', '--api', 'http://127.0.0.1:8000/'])).toEqual({ api: 'http://127.0.0.1:8000' });
    expect(argumentos(['--api=http://127.0.0.1:8000'])).toEqual({ api: 'http://127.0.0.1:8000' });
  });

  it('sin --api, o con algo que no es una dirección, dice cómo se usa', () => {
    expect(() => argumentos([])).toThrow('pnpm comparar-armados -- --api <url>');
    expect(() => argumentos(['--api', 'localhost:8000'])).toThrow('pnpm comparar-armados -- --api <url>');
  });
});
