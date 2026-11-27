import type { ZodType } from 'astro/zod';
import { config } from '@/lib/config';
import { esquemaTarifario, esquemaTramo } from '../esquemas';
import type { FuenteDatos } from '../fuente';

// Acá está Django. Cada método hace fetch + esquemaX.parse: el contrato manda.
// Lo que el sistema todavía no tiene (empresa, contacto, obras, novedades, FAQ, estado de rutas)
// NO se implementa acá: index.ts lo sigue leyendo del repo. Esta fuente no simula nada.

/** El único lector de la API del sistema: lo usan el tramo y el tarifario (abajo) y las novedades
 *  (fuentes/novedades-api.ts). Pide `${apiUrl}${ruta}` y valida con el esquema. Todo lo que sale mal rompe el armado con
 *  un mensaje que dice qué pedido falló: sin conexión, un status que no es 2xx, una respuesta que no es JSON (un proxy o
 *  una página de mantenimiento contestan HTML con 200) o un JSON que no cumple el contrato. */
export async function leerApi<T>(apiUrl: string, ruta: string, esquema: ZodType<T>): Promise<T> {
  const url = `${apiUrl}${ruta}`;
  let respuesta: Response;
  try {
    respuesta = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (e) {
    throw new Error(`FuenteApi: no se pudo conectar a ${url} (${(e as Error).message}). No se publica la web sin datos.`);
  }
  if (!respuesta.ok) {
    throw new Error(`FuenteApi: ${ruta} respondió ${respuesta.status}. No se publica la web sin datos válidos.`);
  }
  const texto = await respuesta.text();
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    const comienzo = texto.trim().slice(0, 80).replace(/\s+/g, ' ');
    throw new Error(`FuenteApi: la respuesta de ${ruta} no cumple el contrato: no es JSON (empieza con «${comienzo}»). No se publica la web sin datos válidos.`);
  }
  const resultado = esquema.safeParse(cuerpo);
  if (!resultado.success) {
    const detalle = resultado.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`FuenteApi: la respuesta de ${ruta} no cumple el contrato:\n${detalle}`);
  }
  return resultado.data;
}

export const fuenteApi: Pick<FuenteDatos, 'tramo' | 'tarifario'> = {
  tramo: () => leerApi(config.apiUrl, '/api/v1/tramo/', esquemaTramo),
  tarifario: () => leerApi(config.apiUrl, '/api/v1/tarifario/', esquemaTarifario),
};
