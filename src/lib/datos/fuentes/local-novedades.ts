import { getCollection, getEntry } from 'astro:content';
import type { Novedad } from '../esquemas';

// Lee la colección `novedades`, sea cual sea su loader (content.config.ts): con FUENTE_DATOS=local, los .md del repo;
// con api, las novedades del sistema (fuentes/novedades-api.ts). El nombre quedó de cuando solo había .md.

const aNovedad = (entrada: { id: string; data: Omit<Novedad, 'slug'> }): Novedad => ({ slug: entrada.id, ...entrada.data });

export const novedadesLocal = async (): Promise<Novedad[]> =>
  (await getCollection('novedades')).map(aNovedad).sort((a, b) => b.fecha.localeCompare(a.fecha));

export const novedadLocal = async (slug: string): Promise<Novedad | null> => {
  const entrada = await getEntry('novedades', slug);
  return entrada ? aNovedad(entrada) : null;
};
