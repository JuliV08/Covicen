// El sello de cada armado, /publicado.json (spec del gestor de contenidos, §7.6): qué versión de cada novedad quedó en
// la web. Después de publicar, el sistema lo mira cada pocos minutos: cuando aparece la versión publicada, la
// publicación pasa a «En la web desde las HH:MM»; si a los 30 minutos no apareció, «No llegó a la web». Así el sistema
// sabe si el armado salió sin credenciales de AWS. Lo emite src/pages/publicado.json.ts.
import type { Sello } from '@/lib/datos/esquemas';

/** Lo que el sello necesita de cada entrada de la colección (un `CollectionEntry<'novedades'>` lo cumple: Astro tipa el
 *  `digest` como texto o número, y en el sello va siempre como texto). */
type Entrada = { id: string; digest?: string | number; data: { version?: string } };

/** La versión de cada novedad es la que manda la API (`data.version`, cambia con cada «Publicar cambios»); en modo
 *  local, los .md no traen versión y va el `digest` de la entrada, que cambia cuando cambia el archivo. */
export const selloDelArmado = (entradas: Entrada[], armadoEn: Date, fuente: 'local' | 'api'): Sello => {
  const novedades: Record<string, string> = {};
  for (const { id, digest, data } of entradas) {
    const version = data.version ?? (digest === undefined ? undefined : String(digest));
    // Sin versión el sistema nunca podría confirmarla y diría «No llegó» de algo que sí salió: mejor que lo diga el armado.
    if (!version) throw new Error(`La novedad «${id}» no trae versión ni digest: el sello no puede decir qué versión quedó en la web.`);
    novedades[id] = version;
  }
  return { armadoEn: armadoEn.toISOString(), fuente, colecciones: { novedades } };
};
