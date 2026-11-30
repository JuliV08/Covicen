import { config } from '@/lib/config';
import { esquemaTarifario, esquemaTramo } from '../esquemas';
import type { FuenteDatos } from '../fuente';
import { leerApi } from './leer-api';

// Acá está Django. Cada método hace fetch + esquemaX.parse: el contrato manda.
// Lo que el sistema todavía no tiene (empresa, contacto, obras, novedades, FAQ, estado de rutas)
// NO se implementa acá: index.ts lo sigue leyendo del repo. Esta fuente no simula nada.

// El lector vive en fuentes/leer-api.ts desde el bug #1 (W4), para que lo usen también los scripts que corren fuera de
// Astro. Se sigue exportando desde acá: es el lugar donde lo buscan las novedades y los tests.
export { leerApi };

export const fuenteApi: Pick<FuenteDatos, 'tramo' | 'tarifario'> = {
  tramo: () => leerApi(config.apiUrl, '/api/v1/tramo/', esquemaTramo),
  tarifario: () => leerApi(config.apiUrl, '/api/v1/tarifario/', esquemaTarifario),
};
