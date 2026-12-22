import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';
import BarraSuperior from '@/components/BarraSuperior.astro';
import Marquesina from '@/components/Marquesina.astro';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';

// El estado de la traza está prendido en la web desde diciembre de 2026. Acá se prueba la cinta con los avisos fijos, sin los incidentes.
// Con los interruptores prendidos lo prueba tests/components/marquesina-incidentes.test.ts.
vi.mock('@/lib/publicado', async (original) => {
  const real = await original<typeof import('@/lib/publicado')>();
  return { publicado: Object.freeze({ ...real.publicado, estadoDeLaTraza: false }) };
});
vi.mock('@/lib/datos/capacidades', async (original) => {
  const real = await original<typeof import('@/lib/datos/capacidades')>();
  return { ...real, capacidades: { ...real.capacidades, estadoRutasEnVivo: false } };
});

const render = async () => {
  const c = await AstroContainer.create();
  return c.renderToString(BarraSuperior, { props: { contacto: await fuenteLocalJson.contacto() } });
};
const cinta = async (avisos: unknown[], props: Record<string, unknown> = {}) => {
  const c = await AstroContainer.create();
  return c.renderToString(Marquesina, { props: { avisos, ...props } });
};

describe('BarraSuperior', () => {
  // 25/09/2026: la oficina virtual es la web de autogestión de Telepeaje Plus y el acceso se llama «Autogestión» (hasta
  // el 24/09 fue «Mi cuenta»). Va directo a esa web, en otra pestaña.
  it('accesos: TelePASE a su landing, Autogestión a Telepeaje Plus y el interruptor', async () => {
    const html = await render();
    // Desde el 01/10/2026 van destacados (AccesosDestacados.astro): TelePASE lleno de verde y con el nombre escrito como
    // lo escribe su marca, Autogestión con borde degradé.
    // Desde el 21/12/2026 el botón va a la landing /telepase-box/ (marketing y la gerencia): una página de la web, en la
    // misma pestaña. Del 08/10 al 04/12 fue a la adhesión de Telepeaje Plus, y hubo que sacarlo (pedido de la gerencia,
    // por un reclamo de Seguridad Vial). En la barra no queda ningún enlace a esa adhesión.
    const telepase = /<a href="\/telepase-box\/"[^>]*>/.exec(html)?.[0] ?? '';
    expect(html).not.toContain('telepeajeplus.com/Adhierase');
    expect(telepase).toContain('acceso-telepase');
    expect(telepase).not.toContain('target=');
    expect(telepase).toContain('aria-label="TelePASE, cómo adherirte"');
    expect(html).toContain('<span class="etiqueta"><span class="marca-tele">Tele</span><span class="marca-pase">PASE</span></span>');
    const autogestion = /<a href="https:\/\/www\.telepeajeplus\.com\/Login"[^>]*>/.exec(html)?.[0] ?? '';
    expect(autogestion).toContain('target="_blank"');
    expect(autogestion).toContain('acceso-autogestion');
    expect(html).toContain('<span class="etiqueta">Autogestión</span>');
    expect(html).not.toContain('Mi cuenta');
    expect(html).toContain('data-tema-boton');
    // Se cae en el ingreso de otra empresa: el nombre accesible lo dice, y empieza con la palabra visible (WCAG 2.5.3).
    expect(html).toContain('aria-label="Autogestión de Telepeaje Plus (se abre en otra pestaña)"');
  });
  // Sin la dirección cargada no se promete nada: ni el acceso, ni un enlace a una sección que lo anuncie.
  it('sin oficina virtual cargada, no hay acceso a Autogestión', async () => {
    const base = await fuenteLocalJson.contacto();
    const contacto = { ...base, enlaces: { ...base.enlaces, oficinaVirtual: null } };
    const html = await (await AstroContainer.create()).renderToString(BarraSuperior, { props: { contacto } });
    expect(html).not.toContain('Autogestión');
  });
  // Los avisos se fueron a la cinta el 15/09/2026: acá no queda nada que rote.
  it('ya no lleva anuncios rotando', async () => {
    const html = await render();
    expect(html).not.toContain('data-anuncios');
    expect(html).not.toContain('data-pausa');
  });
  // Sin los anuncios, en celular la barra quedaría vacía (los accesos viven en el menú): comería 40 px de nada.
  it('solo se muestra en escritorio, y el alto del header lo acompaña', async () => {
    expect(await render()).toMatch(/class="barra-superior[^"]*\bhidden\b[^"]*\blg:block\b/);
    const tokens = await import('node:fs').then((fs) => fs.readFileSync('src/styles/tokens.css', 'utf8'));
    expect(tokens, 'falta el --alto-header sin barra para pantallas chicas').toMatch(/@media\s*\(width\s*<\s*64rem\)\s*\{\s*:root\s*\{\s*--alto-header:\s*4\.5rem/);
  });
});

describe('Marquesina', () => {
  const dos = [{ id: 'a', texto: 'Primero', tono: 'vial' }, { id: 'b', texto: 'Segundo', tono: 'info', url: '/tarifas' }];

  it('desfila los avisos con su etiqueta y respeta los enlaces internos', async () => {
    const html = await cinta(dos);
    expect(html).toContain('data-marquesina');
    expect(html).toContain('Primero');
    expect(html).toContain('href="/tarifas/"');
    expect(html).toContain('aria-label="Avisos"');
  });

  // El desfile empalma porque la pista lleva los avisos un número par de veces y se corre media pista. Las copias no
  // pueden existir para el lector de pantalla ni para el tabulador: si no, cada aviso y cada enlace aparecerían repetidos.
  it('las copias que hacen el bucle quedan fuera del árbol de accesibilidad y del tabulador', async () => {
    const html = await cinta(dos);
    const copias = html.match(/class="marquesina-grupo"/g)?.length ?? 0;
    expect(copias % 2, 'la pista lleva un número par de copias').toBe(0);
    expect(html.match(/marquesina-grupo[^>]*aria-hidden="true"/g)?.length, 'todas menos la primera van aria-hidden').toBe(copias - 1);
    expect(html.match(/tabindex="-1"/g)?.length, 'los enlaces de las copias salen del tabulador').toBe(copias - 1);
    expect(html, 'media pista son copias / 2 grupos, y la velocidad lo sigue').toContain(`--vueltas: ${copias / 2}`);
    const css = await import('node:fs').then((fs) => fs.readFileSync('src/components/Marquesina.astro', 'utf8'));
    expect(css, 'el bucle tiene que correr exactamente media pista').toMatch(/translateX\(-50%\)/);
    expect(css, 'cada aviso tarda lo mismo en pasar, haya las copias que haya').toContain('calc(var(--avisos, 3) * var(--vueltas, 1) * 9s)');
  });

  // WCAG 2.2.2: se mueve sola y dura más de 5 s, así que tiene que poder frenarse sin mouse.
  it('trae botón de pausa con etiqueta para los dos estados, y frenos por puntero y foco', async () => {
    const html = await cinta(dos);
    expect(html).toContain('aria-label="Pausar los avisos"');
    expect(html).toContain('data-reanudar="Reanudar los avisos"');
    const fuente = await import('node:fs').then((fs) => fs.readFileSync('src/components/Marquesina.astro', 'utf8'));
    expect(fuente).toMatch(/\.marquesina:hover[^{]*animation-play-state:\s*paused|:hover[\s\S]{0,200}animation-play-state:\s*paused/);
    expect(fuente).toMatch(/\.marquesina:has\(:focus-visible\) \.marquesina-cinta/); // foco de teclado (05/10/2026)
    expect(fuente, 'con "menos movimiento" no desfila').toMatch(/prefers-reduced-motion[\s\S]{0,200}animation:\s*none/);
  });

  it('sin avisos vigentes no se dibuja nada', async () => {
    expect(await cinta([])).not.toContain('data-marquesina');
  });

  it('en la home se apoya en el borde de abajo del hero', async () => {
    expect(await cinta(dos, { enHero: true })).toContain('marquesina-hero');
    expect(await cinta(dos)).not.toContain('marquesina-hero');
  });

  it('los avisos del repo validan y hoy hay al menos el del 140', async () => {
    const avisos = await fuenteLocalJson.avisos();
    expect(avisos.map((a) => a.id)).toContain('emergencias-140');
  });
});

// 18/12/2026: el Instagram oficial de Covicen, al lado del interruptor de tema y en otra pestaña. Sin cuenta cargada, no hay
// botón (el interruptor recupera su margen).
describe('BarraSuperior: Instagram', () => {
  it('con la cuenta cargada, enlaza al oficial en otra pestaña y con nombre para el lector', async () => {
    const html = await render();
    const ig = /<a href="https:\/\/www\.instagram\.com\/covicenpeajes\/"[^>]*>/.exec(html)?.[0] ?? '';
    expect(ig).toContain('target="_blank"');
    expect(ig).toContain('aria-label="Instagram de Covicen (se abre en otra pestaña)"');
  });
  it('sin cuenta, no hay botón', async () => {
    const c = await AstroContainer.create();
    const contacto = { ...(await fuenteLocalJson.contacto()), redes: {} };
    const html = await c.renderToString(BarraSuperior, { props: { contacto } });
    expect(html).not.toContain('instagram.com');
  });
  // 22/12/2026: se suman Facebook y LinkedIn, en ese orden.
  it('las tres redes oficiales, en orden y cada una con su nombre', async () => {
    const html = await render();
    const lugares = ['Instagram', 'Facebook', 'LinkedIn'].map((n) => html.indexOf(`aria-label="${n} de Covicen (se abre en otra pestaña)"`));
    expect(lugares[0]).toBeGreaterThan(-1);
    expect(lugares).toEqual([...lugares].sort((a, b) => a - b));
    expect(html).toContain('href="https://www.facebook.com/profile.php?id=61596666342969"');
    expect(html).toContain('href="https://www.linkedin.com/company/covicen-peajes/"');
  });
  it('con una sola cargada, sale esa sola', async () => {
    const c = await AstroContainer.create();
    const contacto = { ...(await fuenteLocalJson.contacto()), redes: { linkedin: 'https://www.linkedin.com/company/covicen-peajes/' } };
    const html = await c.renderToString(BarraSuperior, { props: { contacto } });
    expect(html).toContain('LinkedIn de Covicen');
    expect(html).not.toContain('Facebook de Covicen');
  });
});
