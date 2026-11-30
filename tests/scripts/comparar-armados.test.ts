import { describe, expect, it } from 'vitest';
import { argumentos, paginasAComparar, primerasDiferencias, sinElSelloDelArmado } from '../../scripts/lib/comparar-armados.ts';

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
  const local = ['index.html', '404.html', 'tarifas/index.html', 'el-tramo/index.html', 'medios-de-pago/index.html', 'preguntas-frecuentes/index.html', 'peajes/franck/index.html', 'peajes/carcarana/index.html', 'novedades/index.html', 'contacto/index.html'];

  it('las de la spec §10: portada, Tarifas, El tramo, cada estación, Medios de pago y Preguntas frecuentes', () => {
    expect(paginasAComparar(local, local)).toEqual([
      'index.html',
      'tarifas/index.html',
      'el-tramo/index.html',
      'peajes/carcarana/index.html',
      'peajes/franck/index.html',
      'medios-de-pago/index.html',
      'preguntas-frecuentes/index.html',
    ]);
  });

  it('una estación que está de un solo lado también se compara (y va a faltar del otro)', () => {
    const api = [...local.filter((p) => p !== 'peajes/franck/index.html'), 'peajes/totoras/index.html'];
    expect(paginasAComparar(local, api).filter((p) => p.startsWith('peajes/'))).toEqual(['peajes/carcarana/index.html', 'peajes/franck/index.html', 'peajes/totoras/index.html']);
  });

  it('acepta las rutas con la barra de Windows', () => {
    expect(paginasAComparar(['peajes\\franck\\index.html'], [])).toContain('peajes/franck/index.html');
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
