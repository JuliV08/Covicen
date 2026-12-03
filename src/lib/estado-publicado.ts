// Solo build. ¿Se publica el estado de la traza en vivo, y contra qué dirección? Lo usan /el-tramo/ y /obras/.
// Hacen falta los dos interruptores: la capacidad (que la API del sistema exista) y la decisión de publicarlo.
import { config } from '@/lib/config';
import { capacidades } from '@/lib/datos/capacidades';
import { publicado } from '@/lib/publicado';

/** La dirección de GET /api/v1/estado-ruta/ que consulta el navegador, o `null` si el estado no se publica. Prendido y
 *  sin dirección (config.apiPublicaUrl), el build se frena: publicaría un bloque que nunca carga, y eso se ve como una
 *  falla. */
export const urlEstadoEnVivo = (): string | null => {
  if (!capacidades.estadoRutasEnVivo || !publicado.estadoDeLaTraza) return null;
  if (!config.apiPublicaUrl) throw new Error('El estado de la traza en vivo necesita PUBLIC_API_URL');
  return `${config.apiPublicaUrl}/api/v1/estado-ruta/`;
};

/** El ancla del estado de la traza en /el-tramo/. A ella enlazan los incidentes de la cinta de avisos (spec
 *  2026-12-03-incidentes-en-la-cinta): un ancla que no existe es un enlace roto, así que la usan los dos lados. */
export const ANCLA_ESTADO = 'estado-de-la-traza';
