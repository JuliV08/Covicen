import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { bloqueClaro, bloqueRoot, bloqueTheme, declaracionesDe } from '../../scripts/lib/contraste.ts';

// El hero es el único lugar del sitio donde el texto cae sobre una foto a pantalla completa, así que el contraste no
// depende de un par de tokens (lo que ya miden pares.ts y verificar.ts) sino de la foto, del velo y del tamaño de la
// pantalla a la vez. Esto se nos escapó dos veces: primero con la foto nocturna en tema claro, después con la diurna,
// que en celular daba 2,5:1 sobre el asfalto. Esta guarda mide los píxeles de verdad: lee el velo de global.css y los
// tokens de tokens.css, simula el `object-fit: cover` en varios tamaños y exige lo que pide el pliego 61.7 (WCAG 1.4.3):
// 4,5:1 para el párrafo y 3:1 para el h1, que es texto grande.
// sharp es nativo: se carga con require para que Vite no intente transformarlo. El tipo se declara acá, mínimo y
// explícito, en vez de depender de la forma de sus typings.
type Crudo = { data: Buffer; info: { width: number; height: number; channels: number } };
type Sharp = (archivo: string) => {
  resize: (ancho: number, alto: number, opciones: { fit: 'fill' }) => { raw: () => { toBuffer: (o: { resolveWithObject: true }) => Promise<Crudo> } };
};
const require = createRequire(import.meta.url);
const sharp = require('sharp') as Sharp;

const css = { global: readFileSync('src/styles/global.css', 'utf8'), tokens: readFileSync('src/styles/tokens.css', 'utf8') };

const canal = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminancia = ([r, g, b]: number[]) => 0.2126 * canal(r!) + 0.7152 * canal(g!) + 0.0722 * canal(b!);
const contraste = (a: number[], b: number[]) => {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const aRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const sobre = (foto: number[], fondo: number[], alfa: number) => foto.map((c, i) => c * (1 - alfa) + fondo[i]! * alfa);

/** El velo del hero termina donde termina el párrafo, no en un porcentaje fijo: acá `--fin-texto` se resuelve para cada ancho
 *  con la misma cuenta que hace global.css (margen del contenedor + los 36rem de max-w-xl). */
const FIN_TEXTO = '--fin-texto: calc(max(1.25rem, (100vw - 80rem) / 2) + 36rem)';
const enPorcentaje = (regla: string, vw: number) => {
  const fin = ((Math.max(20, (vw - 1280) / 2) + 576) / vw) * 100;
  return regla
    .replace(/calc\(var\(--fin-texto\) \+ ([\d.]+)vw\)/g, (_, mas: string) => `${fin + Number(mas)}%`)
    .replaceAll('var(--fin-texto)', `${fin}%`)
    .replace(/ 0,/g, ' 0%,');
};

/** Paradas del degradado del velo, tal como están escritas en global.css: [posición 0-1, opacidad 0-1]. */
const paradas = (regla: string, tokens: Record<string, string>, vw = 1440): Array<[number, number]> =>
  [...enPorcentaje(regla, vw).matchAll(/color-mix\(in srgb, var\(--color-fondo\) (var\(--[\w-]+\)|[\d.]+%), transparent\)\s*([\d.]+)%/g)].map((m) => {
    const crudo = m[1]!.startsWith('var(') ? tokens[m[1]!.slice(6, -1)] ?? '' : m[1]!;
    return [Number(m[2]) / 100, Number(crudo.replace('%', '')) / 100];
  });

/** Bloques `.<clase> { ... }`: el primero es el de escritorio, el segundo el de la media query de pantalla angosta. */
const reglasVelo = (texto: string, clase: string) =>
  [...texto.matchAll(new RegExp('\\.' + clase + '\\s*\\{([^}]*)\\}', 'g'))].map((m) => m[1]!).filter((r) => r.includes('gradient'));

const interpolar = (stops: Array<[number, number]>) => (t: number) => {
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, a0] = stops[i]!;
    const [p1, a1] = stops[i + 1]!;
    if (t <= p1) return a0 + ((t - p0) / (p1 - p0 || 1)) * (a1 - a0);
  }
  return stops.at(-1)![1];
};

/** El techo de luz (`.techo-ruta`, mix-blend-mode: darken): cada canal se queda con el menor entre la imagen y el degradado. */
const techoDe = (regla: string, techo: string, vw: number) => {
  const paradas = [...enPorcentaje(regla, vw).matchAll(/(var\(--techo-ruta\)|var\(--sin-techo\))\s*([\d.]+)%/g)].map((m) => [Number(m[2]) / 100, m[1] === 'var(--sin-techo)' ? 1 : 0] as [number, number]);
  const blancura = interpolar(paradas);
  return (pixel: number[], t: number) => pixel.map((c, i) => Math.min(c, aRgb(techo)[i]! + (255 - aRgb(techo)[i]!) * blancura(t)));
};

const leerFoto = async (archivo: string, brillo: number) => {
  const { data, info } = await sharp(archivo).resize(300, 169, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  return (fx: number, fy: number) => {
    const x = Math.round(Math.min(Math.max(fx, 0), 1) * (info.width - 1));
    const y = Math.round(Math.min(Math.max(fy, 0), 1) * (info.height - 1));
    const i = (y * info.width + x) * info.channels;
    return [data[i]! * brillo, data[i + 1]! * brillo, data[i + 2]! * brillo];
  };
};

const oscuro = { ...declaracionesDe(bloqueTheme(css.tokens)), ...declaracionesDe(bloqueRoot(css.tokens)) };
const claro = { ...oscuro, ...declaracionesDe(bloqueClaro(css.tokens)) };


// Tamaños reales: del celular más chico que se usa hoy al monitor grande, cruzando el corte de 1024 px por los dos lados.
const PANTALLAS: Array<[string, number, number]> = [
  ['celular chico 360×740', 360, 740], ['celular 390×844', 390, 844], ['celular grande 414×896', 414, 896],
  ['tablet 768×1024', 768, 1024], ['tablet 834×1112', 834, 1112], ['justo antes del corte 1023', 1023, 800],
  ['justo en el corte 1024', 1024, 800], ['notebook 1280×832', 1280, 832], ['escritorio 1440×900', 1440, 900],
  ['monitor 1920×1080', 1920, 1080], ['monitor grande 2560×1440', 2560, 1440],
];
const CORTE = 1024; // px, el mismo 63.9375rem de la media query de global.css
const ALTO_HEADER = 112; // 7rem: el hero mide 100dvh menos eso

// Las DOS cajas del sitio con texto sobre una foto a pantalla completa. No comparten velo porque no comparten
// altura: el hero descuenta el header y la portada de «Próximamente» mide un dvh entero, así que `object-fit:
// cover` recorta la foto distinto y el mismo velo da contrastes distintos. Medir solo el hero dejaba la portada en
// 4,03:1 con el test en verde: es exactamente la forma en que esto se escapa.
// `banda`: el tramo vertical del viewport donde vive el texto, como fracción de la caja.
const CAJAS = [
  { nombre: 'hero', clase: 'velo-ruta', descuento: ALTO_HEADER, banda: { h1: [0.15, 0.58], parrafo: [0.45, 0.72] }, video: true },
  { nombre: 'portada de «Próximamente»', clase: 'velo-portada', descuento: 0, banda: { h1: [0.15, 0.85], parrafo: [0.15, 0.85] }, video: false },
] as const;
// El fondo del hero es un video (RutaViva.astro), así que no alcanza con medir un cuadro: cada archivo de `peor-cuadro`
// guarda, punto por punto, el color MENOS conveniente de los 480 cuadros (el más oscuro de día, el más claro de noche). Los arma
// herramientas/ruta-viva/codificar.py junto con los videos. Hay un encuadre para pantallas anchas y otro para verticales.
const PEOR = 'tests/styles/peor-cuadro';

describe('contraste del texto sobre la foto, caja por caja (pliego 61.7)', () => {
  const temas = [
    { nombre: 'claro, foto de día', momento: 'dia', archivo: 'src/assets/atmosfera/hero-ruta-diurna.jpg', tokens: claro },
    { nombre: 'oscuro, foto de noche', momento: 'noche', archivo: 'src/assets/atmosfera/hero-ruta-nocturna.jpg', tokens: oscuro },
  ];

  for (const caja of CAJAS) {
    const [reglaAncha, reglaAngosta] = reglasVelo(css.global, caja.clase);

    it(`${caja.nombre}: el velo .${caja.clase} de global.css se puede leer y trae las paradas esperadas`, () => {
      expect(reglaAncha, `falta la regla .${caja.clase} de escritorio`).toBeTruthy();
      expect(reglaAngosta, `falta la regla .${caja.clase} de pantalla angosta`).toBeTruthy();
      expect(reglaAncha).toContain('to right');
      if (caja.video) expect(css.global, 'la cuenta de --fin-texto cambió: hay que cambiarla también acá').toContain(FIN_TEXTO);
      expect(reglaAngosta).toContain('to bottom');
      expect(paradas(reglaAncha!, oscuro).length).toBeGreaterThanOrEqual(3);
      expect(paradas(reglaAngosta!, claro).length).toBeGreaterThanOrEqual(3);
      // El velo de abajo sale de tokens por tema: la foto nocturna pide poco y la diurna bastante más.
      for (const t of [oscuro, claro]) for (const [, v] of paradas(reglaAngosta!, t)) expect(Number.isFinite(v)).toBe(true);
      expect(paradas(reglaAngosta!, claro).at(-1)![1]).toBeGreaterThan(paradas(reglaAngosta!, oscuro).at(-1)![1]);
    });

    for (const tema of temas) {
      it(`${caja.nombre}, tema ${tema.nombre}: el párrafo llega a 4,5:1 y el h1, con la franja del degradé, a 3:1 en toda pantalla`, async () => {
        // Al video no se le toca el brillo: la noche ya sale oscura del render.
        const brillo = caja.video ? 1 : Number(tema.tokens['brillo-foto']);
        const fondo = aRgb(tema.tokens['color-fondo']!);
        const texto = aRgb(tema.tokens['color-texto']!);
        // La franja del degradé del h1 sobre la foto (fase A, 05/10/2026): tiene que llegar a 3:1 igual que el texto.
        const franja = aRgb(tema.tokens['color-titulo-brillo']!);
        const imagen = caja.video
          ? { ancha: await leerFoto(`${PEOR}/${tema.momento}-ancha.png`, brillo), alta: await leerFoto(`${PEOR}/${tema.momento}-alta.png`, brillo) }
          : { ancha: await leerFoto(tema.archivo, brillo), alta: await leerFoto(tema.archivo, brillo) };
        const flojos: string[] = [];

        for (const [nombre, vw, vh] of PANTALLAS) {
          const alto = vh - caja.descuento;
          const vertical = caja.video && vh > vw; // <source media="(orientation: portrait)">
          const foto = vertical ? imagen.alta : imagen.ancha;
          const RATIO_FOTO = vertical ? 9 / 16 : caja.video ? 16 / 9 : 1672 / 941;
          // object-fit: cover — la foto se escala para cubrir y se recorta centrada.
          const porAlto = vw / alto < RATIO_FOTO;
          const anchoFoto = porAlto ? alto * RATIO_FOTO : vw;
          const altoFoto = porAlto ? alto : vw / RATIO_FOTO;
          const offX = (anchoFoto - vw) / 2;
          const offY = (altoFoto - alto) / 2;
          const aFoto = (vx: number, vy: number): [number, number] => [(vx * vw + offX) / anchoFoto, (vy * alto + offY) / altoFoto];
          const angosta = vw < CORTE;
          const opacidad = interpolar(paradas((angosta ? reglaAngosta : reglaAncha)!, tema.tokens, vw));
          const [techoAncho, techoAngosto] = caja.video ? reglasVelo(css.global, 'techo-ruta') : [];
          const reglaTecho = angosta ? techoAngosto : techoAncho;
          const techo = reglaTecho ? techoDe(reglaTecho, tema.tokens['techo-ruta']!, vw) : null;
          const contenedor = Math.min(vw - 40, 1280); // .contenedor: min(100% - 2.5rem, 80rem)
          const izquierda = (vw - contenedor) / 2;

          // En la portada nueva el párrafo es max-w-xl (36rem) y el h1 max-w-[9em]; en «Próximamente», 42rem y 56rem. El h1 es texto
          // grande: le alcanza 3:1. `banda` es el tramo vertical de cada texto, medido en el navegador en estas pantallas.
          const cuerpo = Math.min(Math.min(Math.max(40, 32 + vw * 0.04), 96), vw * 0.12); // el font-size del h1 en global.css
          const textos = caja.video
            ? ([['párrafo', 576, 4.5, caja.banda.parrafo], ['h1', cuerpo * 9, 3, caja.banda.h1]] as const)
            : ([['párrafo', 672, 4.5, caja.banda.parrafo], ['h1', 896, 3, caja.banda.h1]] as const);
          for (const [cual, ancho, minimo, banda] of textos) {
            const derecha = (izquierda + Math.min(ancho, contenedor)) / vw;
            let peor = Infinity;
            for (let vx = izquierda / vw; vx <= derecha; vx += 0.02) {
              for (let vy = banda[0]; vy <= banda[1]; vy += 0.015) {
                const [fx, fy] = aFoto(vx, vy);
                const t = angosta ? vy : vx;
                const pixel = sobre(techo ? techo(foto(fx, fy), t) : foto(fx, fy), fondo, opacidad(t));
                for (const color of cual === 'h1' ? [texto, franja] : [texto]) peor = Math.min(peor, contraste(pixel, color));
              }
            }
            if (peor < minimo) flojos.push(`${nombre}: ${cual} ${peor.toFixed(2)}:1 (mínimo ${minimo})`);
          }
        }
        expect(flojos, flojos.join(String.fromCharCode(10))).toEqual([]);
      });
    }
  }
});
