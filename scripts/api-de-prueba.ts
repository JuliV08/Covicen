// La API del sistema, de mentira: un servidor HTTP mínimo que sirve los fixtures de tests/fixtures/api para armar la web
// en modo API sin el sistema (`pnpm verificar:api` lo levanta y lo baja solo). Node puro (node:http), sin dependencias.
//
//   GET /api/v1/tramo/       → tramo.json
//   GET /api/v1/tarifario/   → tarifario.json
//   GET /api/v1/novedades/   → novedades.json, paginado por `limit` y `offset` como el sistema (máx. 100 por página)
//   GET /media/<archivo>     → media/<archivo> (la foto de prueba: 1600×900, hecha con sharp, sin texto)
//   Todo lo demás, 404.
//
// Suelto: `node scripts/api-de-prueba.ts` queda escuchando en http://127.0.0.1:4329 hasta Ctrl+C (para armar o mirar la
// web a mano con FUENTE_DATOS=api API_URL=http://127.0.0.1:4329).
import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PUERTO_DE_PRUEBA = 4329;
const CARPETA = 'tests/fixtures/api';
const POR_PAGINA = 100;
// Map y no objeto: una búsqueda en un objeto también encuentra lo del prototipo (`constructor`, `__proto__`).
const JSON_FIJOS = new Map([['/api/v1/tramo/', 'tramo.json'], ['/api/v1/tarifario/', 'tarifario.json']]);
const TIPOS = new Map([['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp']]);

export type ApiDePrueba = {
  /** Origen, sin barra final: lo que va en API_URL. */
  url: string;
  /** Baja el servidor y corta las conexiones abiertas. Se puede llamar más de una vez. */
  cerrar: () => Promise<void>;
};

const enviar = (respuesta: ServerResponse, status: number, cuerpo: string | Buffer, tipo = 'application/json; charset=utf-8') => {
  respuesta.writeHead(status, { 'Content-Type': tipo, 'Content-Length': Buffer.byteLength(cuerpo) });
  respuesta.end(cuerpo);
};

/** Un número entero del pedido, o el valor por defecto si falta o no es un número de verdad. */
const entero = (valor: string | null, porDefecto: number) => (valor !== null && /^\d+$/.test(valor) ? Number(valor) : porDefecto);

/** La página que mandaría el sistema: `count` es el total; `next` y `previous`, con el host del pedido. */
const paginaDeNovedades = (todas: { results: unknown[] }, direccion: URL) => {
  const limit = Math.min(Math.max(entero(direccion.searchParams.get('limit'), POR_PAGINA), 1), POR_PAGINA);
  const offset = entero(direccion.searchParams.get('offset'), 0);
  const total = todas.results.length;
  const enlace = (o: number) => `${direccion.origin}${direccion.pathname}?limit=${limit}&offset=${o}`;
  return {
    count: total,
    next: offset + limit < total ? enlace(offset + limit) : null,
    previous: offset > 0 ? enlace(Math.max(offset - limit, 0)) : null,
    results: todas.results.slice(offset, offset + limit),
  };
};

export const levantarApiDePrueba = async ({ puerto = PUERTO_DE_PRUEBA, carpeta = CARPETA, registrar = (_: string) => {} } = {}): Promise<ApiDePrueba> => {
  const servidor = createServer(async (pedido, respuesta) => {
    const direccion = new URL(pedido.url ?? '/', `http://${pedido.headers.host ?? '127.0.0.1'}`);
    const camino = direccion.pathname;
    respuesta.once('finish', () => registrar(`${pedido.method} ${pedido.url} → ${respuesta.statusCode}`));
    try {
      if (pedido.method !== 'GET' && pedido.method !== 'HEAD') return enviar(respuesta, 405, JSON.stringify({ detail: 'Solo GET.' }));
      const fijo = JSON_FIJOS.get(camino);
      if (fijo) return enviar(respuesta, 200, await readFile(join(carpeta, fijo)));
      if (camino === '/api/v1/novedades/') {
        const todas = JSON.parse(await readFile(join(carpeta, 'novedades.json'), 'utf8')) as { results: unknown[] };
        return enviar(respuesta, 200, JSON.stringify(paginaDeNovedades(todas, direccion)));
      }
      // Solo un nombre de archivo, sin carpetas ni `..`: nada fuera de media/.
      const archivo = /^\/media\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(camino)?.[1];
      const tipo = archivo ? TIPOS.get(extname(archivo).toLowerCase()) : undefined;
      if (archivo && tipo) {
        const contenido = await readFile(join(carpeta, 'media', archivo)).catch(() => null);
        if (contenido) return enviar(respuesta, 200, contenido, tipo);
      }
      return enviar(respuesta, 404, JSON.stringify({ detail: 'No encontrado.' }));
    } catch (e) {
      return enviar(respuesta, 500, JSON.stringify({ detail: `La API de prueba falló: ${(e as Error).message}` }));
    }
  });
  await new Promise<void>((listo, fallo) => {
    servidor.once('error', fallo);
    servidor.listen(puerto, '127.0.0.1', () => listo());
  });
  const { port } = servidor.address() as AddressInfo;
  let cerrado: Promise<void> | undefined;
  return {
    url: `http://127.0.0.1:${port}`,
    cerrar: () =>
      (cerrado ??= new Promise<void>((listo) => {
        servidor.close(() => listo());
        servidor.closeAllConnections();
      })),
  };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = await levantarApiDePrueba({ registrar: (linea) => console.log(linea) });
  console.log(`API de prueba en ${api.url} (Ctrl+C para bajarla). Fixtures de ${CARPETA}.`);
  const bajar = () => void api.cerrar().then(() => process.exit(0));
  process.once('SIGINT', bajar);
  process.once('SIGTERM', bajar);
}
