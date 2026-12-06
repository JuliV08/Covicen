import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { FileSystemConfigLoader, HtmlValidate } from 'html-validate';
import { parseHTML } from 'linkedom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Marquesina from '@/components/Marquesina.astro';
import Home from '@/components/home/Home.astro';
import type { Aviso, EstadoRuta, Incidente } from '@/lib/datos/esquemas';
import { actualizarCinta, SIN_INCIDENTES } from '@/lib/incidentes-cinta';
import ElTramo from '@/pages/el-tramo.astro';

// Los incidentes de la traza en la cinta de avisos (spec 2026-12-03-incidentes-en-la-cinta), con los interruptores
// prendidos acá mismo, valgan lo que valgan en la web (tests/components/marquesina-senal.test.ts prueba que apagada la
// cinta no trae nada de esto). Se arma la cinta de verdad y se le aplica el estado que llegaría
// de la API, así que la plantilla que emite el build y lo que hace el navegador se prueban juntos. vi.mock se eleva por
// encima de los imports; `ajuste` deja cambiar la dirección de la API entre un test y otro.
const ajuste = vi.hoisted(() => ({ apiPublicaUrl: 'https://api.covicen.test' }));
vi.mock('@/lib/publicado', async (original) => {
  const real = await original<typeof import('@/lib/publicado')>();
  return { publicado: Object.freeze({ ...real.publicado, estadoDeLaTraza: true }) };
});
vi.mock('@/lib/datos/capacidades', async (original) => {
  const real = await original<typeof import('@/lib/datos/capacidades')>();
  return { ...real, capacidades: { ...real.capacidades, estadoRutasEnVivo: true } };
});
vi.mock('@/lib/config', async (original) => {
  const real = await original<typeof import('@/lib/config')>();
  return { config: { ...real.config, get apiPublicaUrl() { return ajuste.apiPublicaUrl; } } };
});

const URL_API = 'https://api.covicen.test/api/v1/estado-ruta/';
const ENLACE = '/el-tramo/#estado-de-la-traza';
const fijos: Aviso[] = [
  { id: 'tarifas', texto: 'Consultá el cuadro tarifario vigente.', tono: 'info', url: '/tarifas' },
  { id: 'emergencias', texto: 'Emergencias en la ruta: llamá al 140.', tono: 'vial' },
];
const corte: Incidente = { ruta: 'RN 9', km: 340, descripcion: 'Camión volcado.', severidad: 'corte', tipo: 'incidente', titulo: 'Corte total' };
const info: Incidente = { ruta: 'RN 34', km: null, descripcion: 'Banquina en reparación.', severidad: 'info', tipo: 'obra' };
const estado = (incidentes: Incidente[], actualizado = '2026-12-03T10:00:00-03:00'): EstadoRuta => ({ disponible: true, ejemplo: false, actualizado, incidentes });

const montar = async (avisos: Aviso[] = fijos) => {
  const html = await (await AstroContainer.create()).renderToString(Marquesina as never, { props: { avisos } });
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const raiz = document.querySelector('[data-marquesina]') as unknown as HTMLElement;
  const grupos = [...document.querySelectorAll('.marquesina-grupo')] as unknown as HTMLElement[];
  const textos = (g: HTMLElement) => [...g.querySelectorAll('li')].map((li) => li.textContent!.trim());
  return { html, document, raiz, grupos, textos };
};

describe('la cinta con el estado de la traza prendido', () => {
  afterEach(() => {
    ajuste.apiPublicaUrl = 'https://api.covicen.test';
  });

  it('lleva la dirección de la API y la plantilla de un incidente, con el mismo alcance de estilos que los avisos fijos', async () => {
    const { html, raiz, document } = await montar();
    expect(raiz.getAttribute('data-estado-url')).toBe(URL_API);
    // Y su script, que solo baja con la cinta en vivo.
    expect(html).toMatch(/<script[^>]*IncidentesCinta|<script[^>]*incidentes-cinta/);
    expect(raiz.hasAttribute('hidden')).toBe(false);
    const plantilla = document.querySelector('template[data-plantilla-incidente]') as unknown as HTMLTemplateElement;
    const li = plantilla.content.firstElementChild!;
    expect(li.matches('li.marquesina-item[data-incidente]')).toBe(true);
    expect(li.querySelector('a')!.getAttribute('href')).toBe(ENLACE);
    expect(li.querySelector('span.marquesina-punto.bg-vial[aria-hidden="true"]')).not.toBeNull();
    // Los estilos de la cinta son del componente (Astro los ata con data-astro-cid-*): un <li> sin esa marca saldría
    // sin forma. La plantilla tiene que llevar la misma que los avisos fijos, en el <li>, el punto y el enlace.
    const cid = [...document.querySelector('li.marquesina-item')!.attributes].map((a) => a.name).find((n) => n.startsWith('data-astro-cid-'));
    expect(cid).toBeDefined();
    for (const el of [li, li.querySelector('a')!, li.querySelector('span')!]) expect(el.hasAttribute(cid!), el.tagName).toBe(true);
  });

  // `pnpm verificar` pasa todas las páginas por html-validate con la config del repo; el armado con esto prendido
  // tiene que pasar igual. Un <a> vacío en la plantilla (wcag/h30) lo frenaba.
  it('el HTML de la cinta prendida es válido, con y sin avisos fijos', async () => {
    const validador = new HtmlValidate(new FileSystemConfigLoader());
    for (const avisos of [fijos, []]) {
      const { html } = await montar(avisos);
      const doc = `<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><title>Cinta</title></head><body><main>${html}</main></body></html>`;
      const informe = await validador.validateString(doc, 'tests/components/cinta.html');
      expect(informe.results.flatMap((r) => r.messages.map((m) => `${m.ruleId}: ${m.message}`)), `${avisos.length} fijos`).toEqual([]);
    }
  });

  it('el build no decide ningún incidente: la cinta sale con los avisos fijos', async () => {
    const { grupos, textos } = await montar();
    expect(grupos.length % 2, 'un número par de copias').toBe(0);
    expect(textos(grupos[0]!)).toEqual(fijos.map((a) => a.texto));
    expect(grupos[0]!.querySelector('[data-incidente]')).toBeNull();
  });

  it('sin avisos fijos, la cinta existe escondida', async () => {
    const { raiz, grupos } = await montar([]);
    expect(raiz.getAttribute('data-estado-url')).toBe(URL_API);
    expect(raiz.hasAttribute('hidden')).toBe(true);
    expect(grupos.every((g) => g.children.length === 0)).toBe(true);
  });

  it('los incidentes van antes de los fijos, en todas las copias, y las copias quedan fuera del tabulador', async () => {
    const { raiz, grupos, textos } = await montar();
    actualizarCinta(raiz, estado([info, corte]), SIN_INCIDENTES);
    const esperado = ['Corte total: RN 9, km 340 · Camión volcado.', 'RN 34 · Banquina en reparación.', ...fijos.map((a) => a.texto)];
    expect(grupos.length).toBeGreaterThan(2);
    for (const g of grupos) expect(textos(g)).toEqual(esperado);
    // La velocidad sigue a la cantidad de avisos.
    expect(raiz.style.getPropertyValue('--avisos').trim()).toBe('4');
    const [primero, ...copias] = grupos.map((g) => [...g.querySelectorAll('[data-incidente] a')]);
    expect(primero!.every((a) => a.getAttribute('href') === ENLACE && !a.hasAttribute('tabindex'))).toBe(true);
    expect(copias.flat().every((a) => a.getAttribute('href') === ENLACE && a.getAttribute('tabindex') === '-1')).toBe(true);
    // El punto amarillo, solo en el corte.
    const puntos = [...grupos[0]!.querySelectorAll('[data-incidente]')].map((li) => li.querySelector('.marquesina-punto') !== null);
    expect(puntos).toEqual([true, false]);
  });

  it('el texto de la API entra como texto, nunca como HTML', async () => {
    const { raiz, grupos } = await montar();
    actualizarCinta(raiz, estado([{ ...corte, titulo: '<b>t</b>', descripcion: '<img src=x onerror=alert(1)>' }]), SIN_INCIDENTES);
    const a = grupos[0]!.querySelector('[data-incidente] a')!;
    expect(a.querySelector('img, b')).toBeNull();
    expect(a.textContent).toBe('<b>t</b>: RN 9, km 340 · <img src=x onerror=alert(1)>');
  });

  it('si nada cambió no toca la cinta: el desfile sigue donde iba', async () => {
    const { raiz, grupos } = await montar();
    const firma = actualizarCinta(raiz, estado([corte]), SIN_INCIDENTES);
    const li = grupos[0]!.querySelector('[data-incidente]')!;
    // Otra hora y lo que la cinta no muestra (programados, desvío): lo mismo a la vista.
    const igual = actualizarCinta(raiz, { ...estado([{ ...corte, desvio: 'Por colectora.' }], '2026-12-03T10:02:00-03:00'), programados: [] }, firma);
    expect(igual).toBe(firma);
    expect(grupos[0]!.querySelector('[data-incidente]')).toBe(li);
    // Sin incidentes y sin cambios desde el build, tampoco.
    const { raiz: otra, grupos: otros } = await montar();
    const fijo = otros[0]!.firstElementChild;
    expect(actualizarCinta(otra, estado([]), SIN_INCIDENTES)).toBe(SIN_INCIDENTES);
    expect(otros[0]!.firstElementChild).toBe(fijo);
  });

  it('ante una falla o «disponible: false» vuelve a los avisos fijos, como «El tramo» que no deja lo último a la vista', async () => {
    for (const falla of [null, { disponible: false, ejemplo: false } as EstadoRuta]) {
      const { raiz, grupos, textos } = await montar();
      const firma = actualizarCinta(raiz, estado([corte, info]), SIN_INCIDENTES);
      actualizarCinta(raiz, falla, firma);
      expect(textos(grupos[0]!)).toEqual(fijos.map((a) => a.texto));
      expect(textos(grupos[1]!)).toEqual(fijos.map((a) => a.texto));
      expect(raiz.style.getPropertyValue('--avisos').trim()).toBe('2');
    }
  });

  it('sin avisos fijos aparece con el primer incidente y se vuelve a esconder cuando no queda ninguno', async () => {
    const { raiz, grupos, textos } = await montar([]);
    const firma = actualizarCinta(raiz, estado([corte]), SIN_INCIDENTES);
    expect(raiz.hasAttribute('hidden')).toBe(false);
    expect(textos(grupos[0]!)).toEqual(['Corte total: RN 9, km 340 · Camión volcado.']);
    expect(raiz.style.getPropertyValue('--avisos').trim()).toBe('1');
    actualizarCinta(raiz, estado([]), firma);
    expect(raiz.hasAttribute('hidden')).toBe(true);
    expect(grupos.every((g) => g.children.length === 0)).toBe(true);
  });

  it('sin PUBLIC_API_URL el build se frena, como en «El tramo»', async () => {
    ajuste.apiPublicaUrl = '';
    await expect((await AstroContainer.create()).renderToString(Marquesina as never, { props: { avisos: fijos } })).rejects.toThrow('El estado de la traza en vivo necesita PUBLIC_API_URL');
  });
});

describe('a dónde lleva un incidente', () => {
  it('/el-tramo/ tiene el ancla, alrededor del estado de la traza y a salvo de las barras fijas; su cinta enlaza ahí', async () => {
    const html = await (await AstroContainer.create()).renderToString(ElTramo, { request: new Request('https://covicen.test/el-tramo/') });
    const { document } = parseHTML(html);
    const ancla = document.getElementById('estado-de-la-traza')!;
    expect(ancla).not.toBeNull();
    expect(ancla.querySelector('section[data-estado-en-vivo]')).not.toBeNull();
    expect(ancla.getAttribute('class')).toContain('scroll-mt-[calc(var(--alto-header)+4.5rem)]');
    const cinta = document.querySelector('[data-marquesina]')!;
    expect(cinta.getAttribute('data-estado-url')).toBe(URL_API);
    const plantilla = cinta.querySelector('template[data-plantilla-incidente]') as unknown as HTMLTemplateElement;
    expect(plantilla.content.querySelector('a')!.getAttribute('href')).toBe(ENLACE);
  });

  it('la cinta de la portada, la del hero, también consulta', async () => {
    const html = await (await AstroContainer.create()).renderToString(Home, { request: new Request('https://covicen.test/') });
    const { document } = parseHTML(html);
    const cintas = document.querySelectorAll('[data-marquesina]');
    expect(cintas).toHaveLength(1);
    expect(cintas[0]!.classList.contains('marquesina-hero')).toBe(true);
    expect(cintas[0]!.getAttribute('data-estado-url')).toBe(URL_API);
  });
});
