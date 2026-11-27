// Integración de Astro que deja /reglas-de-publicacion.json en cada armado (spec del gestor de contenidos, §7.3): las
// frases que harían fallar el armado y las rutas que existen. El sistema lo baja de la web publicada para revisar cada
// novedad antes de publicarla. El sello /publicado.json no sale de acá: es una página (src/pages/publicado.json.ts).
//
// Va DESPUÉS de soloPortada en astro.config.mjs: las rutas se leen de lo que quedó en dist, así que con la portada sola
// tienen que leerse después de la poda (si no, listaría como existentes las páginas que se borraron).
import type { AstroIntegration } from 'astro';
import { existsSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicado } from '../../src/lib/publicado.ts';
import { archivosDe, paginasDe } from './html.ts';
import { leerAvisosDeMuestra, reglasDePublicacion } from './reglas.ts';

const conBarras = (dist: string, archivo: string) => relative(dist, archivo).split(sep).join('/');

/** Las rutas que existen en un dist, sin `base`: cada `index.html` como `/ruta/` (la raíz es `/`) y los archivos de
 *  `documentos/` como `/documentos/<archivo>` (la póliza en PDF se enlaza desde el texto). Ordenadas. */
export const rutasDe = (dist: string): string[] => {
  const paginas = paginasDe(dist)
    .map((p) => conBarras(dist, p))
    .filter((r) => r === 'index.html' || r.endsWith('/index.html'))
    .map((r) => `/${r.slice(0, -'index.html'.length)}`);
  const carpeta = join(dist, 'documentos');
  const documentos = existsSync(carpeta) ? archivosDe(carpeta).map((a) => `/${conBarras(dist, a)}`) : [];
  return [...paginas, ...documentos].sort();
};

/** El dominio de la API que ninguna página puede nombrar: el `hostname` de API_URL (sin puerto: con
 *  `http://localhost:8000` es `localhost`), solo con FUENTE_DATOS=api. Sin API_URL devuelve null y deja que el que
 *  frene sea src/lib/config.ts, con su propio mensaje. */
export const apiHostDe = (env: Record<string, string | undefined>): string | null =>
  env.FUENTE_DATOS === 'api' && env.API_URL ? new URL(env.API_URL).hostname : null;

export const reglasDePublicacionIntegracion = (o: { apiHost: string | null }): AstroIntegration => ({
  name: 'covicen:reglas-de-publicacion',
  hooks: {
    'astro:build:done': ({ dir, logger }) => {
      const dist = fileURLToPath(dir);
      const reglas = reglasDePublicacion({
        publicado,
        rutas: rutasDe(dist),
        apiHost: o.apiHost,
        armadoEn: new Date(),
        avisosDeMuestra: leerAvisosDeMuestra(),
      });
      writeFileSync(join(dist, 'reglas-de-publicacion.json'), JSON.stringify(reglas));
      logger.info(`reglas de publicación: ${reglas.frases.length} frases y ${reglas.rutas.length} rutas${o.apiHost ? ` (con el dominio ${o.apiHost})` : ''}`);
    },
  },
});
