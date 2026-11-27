// @ts-check
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import { fileURLToPath } from 'node:url';
import { soloPortada } from './scripts/lib/solo-portada.ts';
import { apiHostDe, reglasDePublicacionIntegracion } from './scripts/lib/integracion-reglas.ts';

// .env no se carga en la config: hay que leerlo a mano.
const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), 'PUBLIC_');
// El dominio de la API que ninguna página puede nombrar (va a las reglas de publicación): el host de API_URL con
// FUENTE_DATOS=api, si no null. Prefijo '' porque esas dos variables no son PUBLIC_ (no llegan al navegador).
const apiHost = apiHostDe(loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), ''));
const site = env.PUBLIC_SITE_URL || 'http://localhost:4321';
const base = env.PUBLIC_BASE_PATH || '/';
// La misma regla que src/lib/config.ts: sin la variable se publica el sitio entero (desde el lanzamiento, 06/10/2026);
// la portada de «Próximamente», solo con PUBLIC_SITIO_COMPLETO=false. Acá se lee otra vez (y no se importa config)
// porque la config de Astro corre fuera del grafo del sitio.
const sitioCompleto = (env.PUBLIC_SITIO_COMPLETO ?? '') === '' || env.PUBLIC_SITIO_COMPLETO === 'true';

export default defineConfig({
  site,
  base,
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Las fotos de portada de las novedades (spec del gestor de contenidos, §7.4): viven en el dominio de la API y se
  // bajan y optimizan al armar; lo publicado sale de /_astro/, nunca del sistema (lo mira el chequeo 18 de
  // scripts/verificar.ts). `domains` compara solo el nombre del host, sin el puerto: con la API de prueba,
  // 127.0.0.1:4329 entra por 127.0.0.1. Sin modo API no hay fotos remotas (los .md no traen portada).
  image: { domains: apiHost ? [apiHost] : [] },
  // Sin @astrojs/react en v1: su entrypoint de cliente pesa ~60 KB gz aunque no haya islas.
  // Cuando haga falta una isla interactiva: `pnpm astro add react`.
  integrations: [
    // Con la portada sola el sitemap tiene una sola URL: la portada. Sin el filtro listaría las 29 páginas que la
    // integración de abajo borra del build, y sería un índice de páginas que no existen.
    // /telepase/ (14/10/2026) no va nunca: es la puerta del QR del folleto, que cuenta la visita y redirige.
    sitemap({
      filter: (pagina) => {
        const camino = new URL(pagina).pathname;
        if (camino === `${base.replace(/\/$/, '')}/telepase/`) return false;
        return sitioCompleto || camino === base;
      },
    }),
    // Va DESPUÉS de sitemap: las dos podan en `astro:build:done` y los hooks corren en el orden de esta lista, así
    // que el sitemap ya está escrito (y filtrado) cuando esta borra lo que sobra.
    soloPortada(!sitioCompleto),
    // Va DESPUÉS de soloPortada: lista las rutas que quedaron en dist, así que tiene que leerlas ya podadas.
    reglasDePublicacionIntegracion({ apiHost }),
  ],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      // `@portada` es lo que renderiza src/pages/index.astro. Se resuelve ACÁ, en la config, y no con un ternario
      // adentro de la página: un `await import()` condicional deja los dos módulos en el grafo de la página, y la
      // portada de «Próximamente» terminaba cargando el CSS de la home (Base.css, Home.css, datos.css). Con el
      // alias entra un solo archivo y la portada se lleva solo su hoja.
      alias: {
        '@portada': fileURLToPath(new URL(sitioCompleto ? './src/components/home/Home.astro' : './src/layouts/Proximamente.astro', import.meta.url)),
      },
    },
  },
});
