import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { config } from '@/lib/config';
import { esquemaNovedadColeccion } from '@/lib/datos/esquemas';
import { cargadorNovedadesApi } from '@/lib/datos/fuentes/novedades-api';

const novedades = defineCollection({
  // FUENTE_DATOS=api: las novedades publicadas en el sistema (todas las páginas de /api/v1/novedades/, validadas y con
  // el cuerpo renderizado sin HTML crudo: lib/datos/fuentes/novedades-api.ts). local: los .md del repo.
  loader: config.fuenteDatos === 'api' ? cargadorNovedadesApi() : glob({ pattern: '**/*.md', base: './src/content/novedades' }),
  // Sirve a los dos modos: los .md no traen portada (queda en null) ni versión; la API trae las dos.
  schema: esquemaNovedadColeccion,
});

export const collections = { novedades };
