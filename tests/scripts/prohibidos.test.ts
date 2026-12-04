import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROHIBIDOS, PROHIBIDOS_USUARIO } from '../../scripts/lib/reglas.ts';

// No se puede importar verificar.ts (corre al importarse y lee dist/). Lo que hay que fijar acá es el CONTRATO de la
// guarda, no su implementación: que las dos formas de nombrar el pliego estén prohibidas y que la excepción sea
// exactamente /responsabilidad-civil/ (hasta el 06/10/2026, /transparencia/) y ninguna otra. Si alguien la afloja para que le pase su página, este test lo dice.
// Las listas se importan de scripts/lib/reglas.ts (desde el 27/11/2026 viven ahí); la excepción y dónde se aplica
// siguen en verificar.ts y se leen de su texto.
//
// Pedido del gerente (call del 20/09/2026): «hace mención del pliego; esas cosas que no aparezcan». La excepción es
// /responsabilidad-civil/, donde la normativa ES el contenido y citarla es justamente lo institucional.
const fuente = readFileSync('scripts/verificar.ts', 'utf8');
const patrones: RegExp[] = PROHIBIDOS_USUARIO;

describe('prohibidos del pliego en la cara del público', () => {
  it('la lista existe y agarra las dos formas de nombrarlo', () => {
    expect(patrones.length, 'falta PROHIBIDOS_USUARIO en scripts/lib/reglas.ts').toBeGreaterThan(0);
    for (const texto of ['(PETG art. 52)', 'PETP art. 3', 'según el pliego', 'Pliego de Especificaciones Técnicas', 'los pliegos']) {
      expect(patrones.some((p) => p.test(texto)), `se le escapa "${texto}"`).toBe(true);
    }
  });

  it('no agarra cosas que no son citas', () => {
    for (const texto of ['plegado', 'Resolución 248/2026', 'el contrato de concesión lo exige', 'competencia']) {
      expect(patrones.some((p) => p.test(texto)), `falso positivo con "${texto}"`).toBe(false);
    }
  });

  it('la única página exceptuada es la de responsabilidad civil', () => {
    const excepcion = /const SIN_PLIEGO = [^;]+;/.exec(fuente)?.[0] ?? '';
    expect(excepcion).toContain("startsWith('responsabilidad-civil')");
    expect(excepcion.match(/startsWith/g)?.length, 'hay más de una página exceptuada').toBe(1);
  });

  it('la guarda se aplica dentro del bucle de páginas', () => {
    expect(fuente).toMatch(/SIN_PLIEGO\(nombre\)[\s\S]{0,140}PROHIBIDOS_USUARIO/);
  });

  // La `fuente` de cada dato se dejó de PINTAR, no se borró: es la trazabilidad de por qué la web dice lo que dice,
  // y el día que alguien pregunte «¿de dónde sacaron que la grúa es gratis?» tiene que estar la respuesta.
  it('el dato de la fuente sigue en el contenido, aunque no se muestre', () => {
    expect(readFileSync('src/content/servicios.json', 'utf8')).toContain('PETG');
    expect(readFileSync('src/content/contacto.json', 'utf8')).toContain('PETG');
  });
});

// «Efectivo» solo negado (06/10/2026): la pregunta de cómo se paga dice, con las palabras de la gerencia, que ya no se
// acepta; cualquier otra mención sigue haciendo fallar el build, porque en la vía se cobra solo con medios electrónicos.
describe('efectivo, solo para decir que ya no hay', () => {
  const efectivo = PROHIBIDOS.find((p) => p.source.includes('efectivo'));
  it('deja pasar las negaciones', () => {
    expect(efectivo, 'falta la guarda de «efectivo» en PROHIBIDOS').toBeDefined();
    for (const texto of ['Pago sin efectivo.', 'Ya no se acepta más el pago en efectivo.', 'Ya no se acepta más en efectivo.', 'No se acepta en efectivo.']) {
      expect(efectivo!.test(texto), `bloquea «${texto}»`).toBe(false);
    }
  });
  it('frena cualquier otra mención', () => {
    for (const texto of ['Pagá en efectivo en la cabina.', 'Se acepta efectivo y tarjeta.', 'Efectivo o TelePASE.', 'Ya no se acepta tarjeta, solo efectivo.']) {
      expect(efectivo!.test(texto), `deja pasar «${texto}»`).toBe(true);
    }
  });
  // La dirección de una nota (28/11/2026): «Peajes sin efectivo» se publica en /novedades/AAAA-MM-DD-peajes-sin-efectivo/,
  // y esa dirección va en el canonical, en el sitemap y en /publicado.json. Las palabras van unidas con guion y sin tilde
  // («mas»), como las deja la dirección: son las mismas negaciones. Sin esto el armado se frenaba solo, y el sistema, que
  // revisa la dirección con estas reglas, no dejaba publicar la nota.
  it('deja pasar las mismas negaciones escritas con guion, como en la dirección de una nota', () => {
    for (const texto of [
      'https://www.covicen.com.ar/novedades/2026-11-28-peajes-sin-efectivo/',
      '"2026-11-28-peajes-sin-efectivo": "a1b2c3d4e5f6"',
      '/novedades/2026-11-28-ya-no-se-acepta-mas-el-pago-en-efectivo/',
      '/novedades/2026-11-28-no-se-acepta-mas-en-efectivo/',
      '/novedades/2026-11-28-no-se-acepta-en-efectivo/',
    ]) {
      expect(efectivo!.test(texto), `bloquea «${texto}»`).toBe(false);
    }
  });
  // El id que la web le pone a un subtítulo (github-slugger) conserva los acentos: «## No se acepta más en efectivo»
  // queda `no-se-acepta-más-en-efectivo`. La dirección de una nota sale sin acentos (`mas`): valen las dos.
  it('deja pasar la negación con guion en el id de un subtítulo, que conserva el acento de «más»', () => {
    for (const texto of [
      '<h2 id="no-se-acepta-más-en-efectivo">No se acepta más en efectivo</h2>',
      '<h2 id="ya-no-se-acepta-más-el-pago-en-efectivo">Ya no se acepta más el pago en efectivo</h2>',
    ]) {
      expect(efectivo!.test(texto), `bloquea «${texto}»`).toBe(false);
    }
  });
  it('con guion frena lo mismo que con espacio', () => {
    for (const texto of [
      '/novedades/2026-11-28-paga-en-efectivo/',
      '/novedades/2026-11-28-se-acepta-efectivo-y-tarjeta/',
      '/novedades/2026-11-28-efectivo-o-telepase/',
      '/novedades/2026-11-28-ya-no-se-acepta-tarjeta-solo-efectivo/',
      '/novedades/2026-11-28-pagos-sin-efectivo-y-pagos-en-efectivo/',
    ]) {
      expect(efectivo!.test(texto), `deja pasar «${texto}»`).toBe(true);
    }
  });
});
