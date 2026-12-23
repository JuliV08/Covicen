import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import TelepaseBox from '@/pages/telepase-box.astro';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';

// /telepase-box/ (21/12/2026): la landing de TelePASE de marketing. Lo que se prueba es lo que rompería la campaña o la
// medición sin que nadie lo note: las anclas de los anuncios, a dónde llevan los botones y que cada clic se cuente.
vi.mock('@/lib/config', async (original) => {
  const { config } = await original<typeof import('@/lib/config')>();
  return { config: { ...config, enProduccion: true } };
});

let html = '';
beforeAll(async () => {
  html = await (await AstroContainer.create()).renderToString(TelepaseBox as never, { request: new Request('https://covicen.test/telepase-box/') });
});
const enlaceDe = (evento: string) => new RegExp(`<a [^>]*data-evento="${evento}"[^>]*>`).exec(html)?.[0] ?? '';

describe('/telepase-box/, la landing de TelePASE', () => {
  it('tiene las cuatro anclas de los enlaces de los anuncios, con esos nombres exactos, y el menú las usa', () => {
    for (const id of ['pasos', 'adherirme', 'estaciones', 'preguntas-frecuentes']) {
      expect(html, `falta la sección #${id}`).toMatch(new RegExp(`<section id="${id}"`));
      expect(html, `falta #${id} en el menú`).toMatch(new RegExp(`<li[^>]*><a href="#${id}"`));
    }
  });

  it('el botón de adherirse va al sitio oficial de TelePASE, y nada en la página lleva a Telepeaje Plus', async () => {
    const { enlaces } = await fuenteLocalJson.contacto();
    const boton = enlaceDe('landing_ir_a_telepase');
    expect(boton).toContain(`href="${enlaces.telepase}"`);
    expect(boton).toContain('target="_blank"');
    expect(html).not.toMatch(/telepeaje\s*plus/i);
  });

  it('cada botón que se mide lleva su propio evento', () => {
    expect(enlaceDe('landing_adherite_encabezado')).toContain('href="#adherirme"');
    expect(enlaceDe('landing_quiero_mi_telepase')).toContain('href="#adherirme"');
    expect(enlaceDe('landing_ver_paso_a_paso')).toContain('href="#pasos"');
    // Google Analytics descarta los nombres de más de 40 letras o con otra cosa que letras, números y guion bajo.
    const eventos = [...html.matchAll(/data-evento="([^"]*)"/g)].map((m) => m[1]!);
    expect(new Set(eventos).size).toBe(eventos.length);
    for (const e of eventos) expect(e).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
  });

  it('carga Google Analytics y Tag Manager una vez cada uno, con un solo arranque, sin anuncios, y deja gtag a mano para contar los clics', () => {
    expect(html.match(/googletagmanager\.com\/gtag\/js/g)?.length).toBe(1);
    expect(html.match(/googletagmanager\.com\/gtm\.js\?id=GTM-[A-Z0-9]+"/g)?.length).toBe(1);
    expect(html.match(/gtag\('js'/g)?.length).toBe(1);
    expect(html).toContain('window.gtag = function');
    expect(html).toContain("window.gtag('config', ga, { allow_google_signals: false, allow_ad_personalization_signals: false })");
  });

  it('el formulario está escondido, y ningún texto lo promete', () => {
    expect(html).not.toMatch(/<form|<input|<select|<textarea/);
    expect(html).not.toMatch(/dej(á|ando) tus datos|formulario de abajo|completá tus datos|cuatro datos/i);
  });

  it('las estaciones salen de los datos del sitio', async () => {
    const { cabinas } = await fuenteLocalJson.tramo();
    for (const c of cabinas) expect(html).toContain(c.nombre);
  });

  // Gerencia general, 23/12/2026: con James Craik sola parecía la única estación vigente.
  it('el cartel de la foto nombra todas las oficinas, no una sola', () => {
    const cartel = /<figcaption[\s\S]*?<\/figcaption>/.exec(html)?.[0].replaceAll('\u00a0', ' ') ?? '';
    for (const t of ['Carcarañá', 'RN 9, km 340', 'James Craik', 'RN 9, km 588', 'Franck', 'RN 19, km 19,95', 'Ex estación de peaje San Vicente', 'RN 34, km 160']) expect(cartel).toContain(t);
  });
});

describe('scripts/telepase-box.ts', () => {
  it('cuenta el clic con el nombre del botón, aunque se toque el ícono de adentro, y sin Analytics no rompe nada', async () => {
    const alClic: Array<(e: unknown) => void> = [];
    class Elemento { constructor(private evento: string | null) {} closest() { return this.evento ? { dataset: { evento: this.evento } } : null; } }
    const gtag = vi.fn();
    const ventana: { gtag?: typeof gtag } = {};
    vi.stubGlobal('Element', Elemento);
    vi.stubGlobal('window', ventana);
    vi.stubGlobal('document', {
      addEventListener: (tipo: string, fn: (e: unknown) => void) => { if (tipo === 'click') alClic.push(fn); },
      dispatchEvent: () => true,
    });
    await import('@/scripts/telepase-box');
    const tocar = (evento: string | null) => alClic.forEach((fn) => fn({ target: new Elemento(evento) }));
    expect(() => tocar('landing_ir_a_telepase')).not.toThrow();
    ventana.gtag = gtag;
    tocar('landing_ir_a_telepase');
    tocar(null);
    expect(gtag.mock.calls).toEqual([['event', 'landing_ir_a_telepase']]);
    vi.unstubAllGlobals();
  });
});
