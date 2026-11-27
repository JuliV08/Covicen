import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { config } from '@/lib/config';
import { selloDelArmado } from '@/lib/sello';

// El sello del armado (lib/sello.ts): sale en la raíz del sitio en los dos modos, y también con la portada sola
// (scripts/lib/solo-portada.ts lo conserva). La hora es la del armado, no la de una visita: el sitio es estático.
// Con la portada sola no lista ninguna novedad: la poda borra sus páginas, y el sello diría que están en la web.
export const GET: APIRoute = async () => {
  const entradas = config.sitioCompleto ? await getCollection('novedades') : [];
  const sello = selloDelArmado(entradas, new Date(), config.fuenteDatos);
  return new Response(JSON.stringify(sello), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
