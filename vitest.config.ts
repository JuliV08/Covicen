/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// El segundo argumento suma 127.0.0.1 (la API de prueba) a los dominios de imágenes remotas, como hace astro.config.mjs
// en modo API. Sin esto, en los tests Astro dejaba la foto de portada con su dirección original (no la optimizaba), y
// ahora eso frena el armado (src/lib/portada.ts).
export default getViteConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globals: true,
    env: {
      PUBLIC_SITE_URL: 'https://covicen.test',
      PUBLIC_BASE_PATH: '/',
      // Fijada a propósito: sin esto el resultado depende de si la máquina tiene un .env con la variable en true
      // (CI no lo tiene, la máquina de Juli sí), y los tests darían distinto en cada lado.
      PUBLIC_SITIO_COMPLETO: 'false',
      FUENTE_DATOS: 'local',
    },
  },
}, { image: { domains: ['127.0.0.1'] } });
