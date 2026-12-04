// El lector de la API del sistema, aparte de fuentes/api.ts (bug #1, W4): este archivo no importa nada con el alias
// `@/` ni de `astro:`, solo un tipo, así que también lo pueden usar los scripts que corren con `node` fuera de Astro
// (scripts/lib/datos-del-armado.ts, para los controles del armado y la imagen para redes). Una sola lectura: los
// mismos mensajes de error para el armado y para los scripts.
import type { ZodType } from 'astro/zod';

/** El único lector de la API del sistema: lo usan el tramo y el tarifario (fuentes/api.ts), las novedades
 *  (fuentes/novedades-api.ts) y los scripts del armado. Pide `${apiUrl}${ruta}` y valida con el esquema. Todo lo que
 *  sale mal rompe el armado con un mensaje que dice qué pedido falló: sin conexión, un status que no es 2xx, una
 *  respuesta que no es JSON (un proxy o una página de mantenimiento contestan HTML con 200) o un JSON que no cumple el
 *  contrato.
 *
 *  Cada pedido tiene un tope de tiempo (W7, M5 de la revisión final): `fetch` no trae uno propio y una API colgada
 *  demoraba el armado hasta los 300 s de Node por pedido antes de fallar. 30 s alcanzan de sobra para una respuesta de
 *  unos pocos kB (el tramo, el tarifario o una página de novedades) aunque el sistema esté cargado, y no dejan el armado
 *  esperando cinco minutos. Si no contesta a tiempo, el armado falla como con cualquier otro error de la API. */
export const TOPE_DE_LA_API_MS = 30_000;

/** El tope en segundos, como lo escribe la web: «30», «0,02». */
const segundos = (ms: number): string => String(ms / 1000).replace('.', ',');
const esTope = (e: unknown): boolean => (e as Error | undefined)?.name === 'TimeoutError';

export async function leerApi<T>(apiUrl: string, ruta: string, esquema: ZodType<T>, { tope = TOPE_DE_LA_API_MS } = {}): Promise<T> {
  const url = `${apiUrl}${ruta}`;
  const noRespondio = () => new Error(`FuenteApi: ${url} no respondió en ${segundos(tope)} s. No se publica la web sin datos.`);
  let respuesta: Response;
  try {
    respuesta = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(tope) });
  } catch (e) {
    if (esTope(e)) throw noRespondio();
    throw new Error(`FuenteApi: no se pudo conectar a ${url} (${(e as Error).message}). No se publica la web sin datos.`);
  }
  if (!respuesta.ok) {
    throw new Error(`FuenteApi: ${ruta} respondió ${respuesta.status}. No se publica la web sin datos válidos.`);
  }
  // El tope también corre mientras llega el cuerpo: una respuesta que empieza y se queda a la mitad corta igual.
  let texto: string;
  try {
    texto = await respuesta.text();
  } catch (e) {
    if (esTope(e)) throw noRespondio();
    throw e;
  }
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
