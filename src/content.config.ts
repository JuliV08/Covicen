import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { esquemaNovedadColeccion } from '@/lib/datos/esquemas';

const novedades = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/novedades' }),
  // Sirve a los dos modos: los .md no traen portada (queda en null) ni versión; la API trae las dos.
  schema: esquemaNovedadColeccion,
});

export const collections = { novedades };
