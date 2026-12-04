// Los datos del armado para los scripts que corren con `node`, fuera de Astro: los controles de scripts/verificar.ts y
// la imagen para redes de scripts/generar-og.ts (bug #1, spec §5.3 y §8). Hasta el 30/11/2026 los dos tenían escritos
// el 679 y las seis estaciones: si el panel cambiaba el largo del tramo o sumaba una estación, el control frenaba un
// armado válido (o dejaba pasar una estación sin su página) y la imagen seguía diciendo el largo de antes.
//
// El tramo sale del mismo lugar que en el armado, con las mismas reglas que src/lib/config.ts: el archivo del repo en
// modo local y la API del sistema con FUENTE_DATOS=api. Se lee con el mismo `leerApi` que usa la web, así los errores
// dicen lo mismo, y se valida con el mismo contrato.
import { readFileSync } from 'node:fs';
import { loadEnv } from 'vite';
import { esquemaTramo, type Tramo } from '../../src/lib/datos/esquemas.ts';
import { leerApi } from '../../src/lib/datos/fuentes/leer-api.ts';

type Entorno = Record<string, string | undefined>;

/** El entorno del armado, leído como lo lee scripts/verificar.ts: las variables del proceso y las de los `.env`. */
export const entornoDelArmado = (): Entorno => loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');

/** El tramo del armado, validado con el contrato. Con FUENTE_DATOS=api lo pide a `${API_URL}/api/v1/tramo/`; si no, lee
 *  src/content/tramo.json. Igual que src/lib/config.ts: una variable vacía vale lo mismo que una que falta. */
export async function tramoDelArmado(env: Entorno = entornoDelArmado()): Promise<Tramo> {
  const fuente = env.FUENTE_DATOS || 'local';
  if (fuente !== 'local' && fuente !== 'api') throw new Error(`FUENTE_DATOS inválida: "${fuente}" (esperaba local | api)`);
  if (fuente === 'local') return esquemaTramo.parse(JSON.parse(readFileSync(new URL('../../src/content/tramo.json', import.meta.url), 'utf8')));
  const apiUrl = (env.API_URL || '').replace(/\/+$/, '');
  if (!apiUrl) throw new Error('FUENTE_DATOS=api exige API_URL (ej. https://api.covicen.com.ar)');
  return leerApi(apiUrl, '/api/v1/tramo/', esquemaTramo);
}
