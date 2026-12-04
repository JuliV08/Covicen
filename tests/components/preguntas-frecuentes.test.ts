import { readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import Preguntas from '@/pages/preguntas-frecuentes.astro';
import { datos } from '@/lib/datos';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { preguntasPublicables } from '@/lib/faq';
import { moneda } from '@/lib/formato';
import { tarifasParaCabina } from '@/lib/tarifas';
import { publicado } from '@/lib/publicado';

// Esto lo encontró la revisión, no los tests, y es la clase de error más cara que tiene este sitio: se escondieron
// cinco secciones de Tarifas por falta de certificación del área, y las preguntas frecuentes siguieron publicando
// EXACTAMENTE esos números —los porcentajes de descuento, los recargos por pasar sin pagar, la tarifa vecinal—,
// además de mandarlos al JSON-LD, o sea a Google. El dato quedaba escondido en una página y publicado en otra, que
// es peor que no esconderlo: da la sensación de que se ocultó algo.
//
// La causa: cada página se escondió por su lado y nadie miraba el conjunto. El candado de verdad está en
// scripts/verificar.ts (chequeo 10c), que barre el dist entero; esto fija el comportamiento del filtro.
const render = async () => (await AstroContainer.create()).renderToString(Preguntas, { request: new Request('https://covicen.test/preguntas-frecuentes/') });

describe('/preguntas-frecuentes/', () => {
  it('no publica ninguna cifra que el interruptor tenga apagada', async () => {
    const visible = (await render()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const cifra of ['pasada 36', 'pasada 45', 'pasada 61', 'dos tarifas', 'tarifa vecinal',
                         'tarifa diferencial', 'tarifas diferenciales', 'frentista', 'sin barreras']) {
      expect(visible.toLowerCase().includes(cifra.toLowerCase()), `publica "${cifra}", que está escondido`).toBe(false);
    }
  });

  // El FAQPage del JSON-LD es lo que lee Google. Si el filtro se aplicara solo a lo visible, las respuestas
  // escondidas se seguirían indexando: el dato escondido terminaría en los resultados de búsqueda.
  it('el JSON-LD sale de la misma lista filtrada que la página', async () => {
    const html = await render();
    const bloque = /<script type="application\/ld\+json">(.*?)<\/script>/gs;
    const faqPage = [...html.matchAll(bloque)].map((m) => JSON.parse(m[1]!)).find((b) => b['@type'] === 'FAQPage');
    expect(faqPage, 'falta el FAQPage').toBeTruthy();
    const preguntas = (faqPage.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>);
    const enJsonLd = preguntas.map((p) => `${p.name} ${p.acceptedAnswer.text}`).join(' ').toLowerCase();
    for (const cifra of ['pasada 36', 'dos tarifas', 'tarifa vecinal']) {
      expect(enJsonLd.includes(cifra), `el JSON-LD indexa "${cifra}", que está escondido`).toBe(false);
    }
    // Y que el filtro no se haya llevado puesto todo: las que sí están confirmadas siguen.
    expect(preguntas.length, 'el filtro dejó la página casi vacía').toBeGreaterThan(8);
  });

  // El número de escondidas no se clava: se cuenta contra la tabla del filtro, así que esconder una cuarta con su
  // interruptor no rompe el test, pero esconder una sin declararla sí.
  it('esconde exactamente las preguntas que declara el filtro', async () => {
    const todas = await fuenteLocalJson.faq();
    const publicables = preguntasPublicables(todas);
    const declaradas = (readFileSync('src/lib/faq.ts', 'utf8').match(/^\s*'[a-z0-9-]+':/gm) ?? []).length;
    expect(declaradas, 'no pude leer la tabla del filtro').toBeGreaterThan(0);
    expect(todas.length - publicables.length).toBe(declaradas);
    expect(publicado.descuentosPorFrecuencia || publicado.pasasteSinPagar || publicado.tarifaDiferencial || publicado.telepaseSinCosto,
      'se prendió algún interruptor: este test mide el otro estado').toBe(false);
  });

  // Las preguntas escondidas NO se borran: son lo que vuelve cuando el área confirme.
  it('las preguntas escondidas siguen versionadas', async () => {
    const slugs = (await fuenteLocalJson.faq()).map((p) => p.slug);
    for (const slug of ['descuentos-por-frecuencia', 'pase-sin-pagar', 'tarifa-vecinal', 'telepase']) {
      expect(slugs, `se borró la pregunta ${slug} en vez de esconderla`).toContain(slug);
    }
  });

  // 10/10/2026, el día que cambió el cuadro: la respuesta de «¿Cuánto cuesta el peaje?» tiene el precio escrito a mano
  // y nada la ataba al tarifario; se habría quedado diciendo $1.500 con la tabla en $1.850,10. Todo importe en pesos de
  // una pregunta frecuente tiene que ser un precio al público del cuadro vigente: si cambia el cuadro, esto avisa.
  // Desde el bug #1 el precio de «¿Cuánto cuesta?» sale del tarifario ({cuadro.precio.oracion}): se miran las preguntas ya
  // completas, que son las que se publican, y el test sigue atajando un importe escrito a mano en cualquier otra.
  // Bug #1: los datos de las preguntas se completan al leerlas. La página (y su JSON-LD) publica el texto completo.
  it('la página publica las preguntas completas: sin marcas y con los datos del cuadro', async () => {
    const html = await render();
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/\{[\w.áéíóúñ]+\}/);
    expect(html).toContain('Desde el domingo 11 de octubre de 2026, $1.850,10 por auto (categoría 1) con IVA incluido');
    const faqPage = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!)).find((b) => b['@type'] === 'FAQPage');
    expect(JSON.stringify(faqPage)).not.toMatch(/\{[\w.áéíóúñ]+\}/);
    expect(JSON.stringify(faqPage)).toContain('Hoy cobran tres: Carcarañá (RN 9, km 340)');
  });

  it('todo precio escrito en una respuesta es un precio del cuadro vigente', async () => {
    const [todas, tarifario] = await Promise.all([datos.faq(), fuenteLocalJson.tarifario()]);
    const sinEspacios = (s: string) => s.replace(/\s/g, '');
    const delCuadro = new Set(tarifasParaCabina(tarifario).flatMap((f) => [f.telepaseConIva, f.manualConIva]).filter((n) => n !== null).map((n) => sinEspacios(moneda(n))));
    const importes = todas.flatMap((p) => [...`${p.pregunta} ${p.respuesta}`.matchAll(/\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?/g)].map((m) => ({ slug: p.slug, importe: sinEspacios(m[0]) })));
    expect(importes.length, 'ninguna pregunta dice un precio: ¿cambió el formato y este test quedó mirando nada?').toBeGreaterThan(0);
    for (const { slug, importe } of importes) expect(delCuadro.has(importe), `«${slug}» dice ${importe}, que no es un precio del cuadro vigente`).toBe(true);
  });

  // El candado mecánico es lo único que cubre una página futura que nadie previó. Si alguien lo vacía, este test lo dice.
  // La lista vive en scripts/lib/reglas.ts desde el 27/11/2026 (la comparte con las reglas que lee el sistema); el
  // bucle que la aplica sigue en verificar.ts.
  it('verificar.ts ata el interruptor con lo que se emite', () => {
    const fuente = readFileSync('scripts/verificar.ts', 'utf8');
    const reglas = readFileSync('scripts/lib/reglas.ts', 'utf8');
    expect(fuente).toContain('TEXTOS_SIN_CERTIFICAR');
    for (const clave of ['descuentosPorFrecuencia', 'tarifaDiferencial', 'pasasteSinPagar', 'excesoDeCarga', 'categoriasFuturas']) {
      expect(reglas.includes(`['${clave}'`), `el candado no cubre ${clave}`).toBe(true);
    }
    expect(fuente).toMatch(/if \(publicado\[clave\]\) continue;/);
  });
});
