// Punto de entrada único. Los componentes importan `datos` de acá y de ningún otro lado.
import { config } from '@/lib/config';
import { conDatos, datosDeLasPreguntas } from '@/lib/faq-datos';
import type { FuenteDatos } from './fuente';
import { fuenteApi } from './fuentes/api';
import { fuenteLocalJson } from './fuentes/local-json';
import { unaSolaLectura } from './una-lectura';

// `astro:content` se importa de forma diferida para que `datos` sea importable en Vitest
// y para que ninguna página pague ese módulo si no lista novedades.
const fuenteLocal: FuenteDatos = {
  ...fuenteLocalJson,
  novedades: async () => (await import('./fuentes/local-novedades')).novedadesLocal(),
  novedad: async (slug) => (await import('./fuentes/local-novedades')).novedadLocal(slug),
};

// Las preguntas frecuentes salen completas (bug #1): las marcas entre llaves ({tramo.km}, {cuadro.desde}…) se llenan
// con el tramo y el tarifario de ESTA misma fuente, así lo que dice la pregunta es lo que dice la tabla, en local y con
// la API. Una marca que no se puede completar tira un error y frena el armado (ver lib/faq-datos.ts).
const conPreguntasCompletas = (fuente: FuenteDatos): FuenteDatos => ({
  ...fuente,
  faq: async () => {
    const [preguntas, tramo, tarifario] = await Promise.all([fuente.faq(), fuente.tramo(), fuente.tarifario()]);
    return conDatos(preguntas, datosDeLasPreguntas(tramo, tarifario));
  },
});

// Con la API, el tramo y el tarifario se piden una sola vez por armado (W7): ver una-lectura.ts.
const fuenteApiDelArmado: Pick<FuenteDatos, 'tramo' | 'tarifario'> = {
  tramo: unaSolaLectura(fuenteApi.tramo),
  tarifario: unaSolaLectura(fuenteApi.tarifario),
};

// FUENTE_DATOS=api: la API del sistema para lo que ya existe (tramo, tarifario); el repo para el
// resto. Nada se simula: lo que la API no tiene, sigue versionado acá hasta que exista su sistema.
export const datos: FuenteDatos = conPreguntasCompletas(
  config.fuenteDatos === 'api' ? { ...fuenteLocal, ...fuenteApiDelArmado } : fuenteLocal,
);
export { capacidades } from './capacidades';
export type * from './esquemas';
