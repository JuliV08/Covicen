// La foto de portada de una novedad, optimizada con getImage (astro:assets), y la garantía de que salió optimizada.
//
// Astro solo baja y optimiza las fotos remotas de los dominios permitidos (astro.config.mjs, `image.domains`: el de
// API_URL). Una foto de otro dominio no da error: Astro devuelve su dirección original, y la web publicada se la pediría
// a ese servidor (y el og:image salía «https://sitio» pegado a «http://…»). Por eso acá se frena el armado, con un
// mensaje que nombra los dos dominios (revisión de W4, vuelta 1).
import { getImage } from 'astro:assets';
import { config } from '@/lib/config';

type Pedido = Parameters<typeof getImage>[0] & { src: string };

const hostDe = (direccion: string): string => {
  try {
    return new URL(direccion).host;
  } catch {
    return direccion;
  }
};

/** getImage que frena el armado si la foto (o alguna de sus variantes) no quedó como una dirección del sitio: en el
 *  armado, un archivo de `${base}_astro/`; fuera del armado (los tests, `astro dev`), el optimizador del sitio. */
export async function optimizarPortada(pedido: Pedido) {
  const imagen = await getImage(pedido);
  const propia = (u: string) => (import.meta.env.PROD ? u.startsWith(`${config.base}_astro/`) : u.startsWith(config.base) && !u.startsWith('//'));
  const ajena = [imagen.src, ...imagen.srcSet.values.map((v) => v.url)].find((u) => !propia(u));
  if (ajena !== undefined) {
    const dominioApi = config.apiUrl ? hostDe(config.apiUrl) : 'ninguno: este armado no lee la API';
    throw new Error(
      `La foto de portada ${pedido.src} no salió optimizada (quedó ${ajena}): está en ${hostDe(pedido.src)}, y Astro solo baja y ` +
        `optimiza las fotos del dominio de la API (${dominioApi}; astro.config.mjs, image.domains). Publicada así, la web le ` +
        `pediría la foto a otro servidor. No se publica: el sistema tiene que servir las fotos desde el mismo dominio que API_URL.`,
    );
  }
  return imagen;
}
