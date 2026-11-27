import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const carpetas: string[] = [];
afterEach(() => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
});

const verificar = (dist: string, env: NodeJS.ProcessEnv = {}) =>
  spawnSync(process.execPath, ['scripts/verificar.ts', dist], { encoding: 'utf8', env: { ...process.env, ...env } });

// `node scripts/verificar.ts <carpeta>` (lo usa pnpm verificar:api con dist-api). Revisión de W3: con la carpeta mal
// escrita moría con un ENOENT de readdirSync, que no dice qué hacer.
describe('scripts/verificar.ts', () => {
  it('una carpeta que no existe lo dice en criollo y sale con 1', () => {
    const r = verificar('dist-que-no-existe');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no existe la carpeta dist-que-no-existe/');
    expect(r.stderr).not.toContain('ENOENT');
  });

  // Chequeo 18 (W4, spec del gestor de contenidos §8.7): en modo API, ninguna página publicada le pide nada al
  // servidor del sistema; las fotos salen optimizadas del armado. Un armado mínimo: falla por muchas cosas más, acá
  // se mira solo este fallo.
  it('en modo API, una página que apunta al dominio de la API no pasa', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    const foto = 'http://127.0.0.1:4329/media/portadas/ruta.jpg';
    writeFileSync(join(dist, 'index.html'), `<!doctype html><html lang="es-AR"><head><title>x</title></head><body><h1>x</h1><img src="${foto}" alt="Ruta"><p>127.0.0.1 en el texto no cuenta</p></body></html>`);
    const conApi = verificar(dist, { FUENTE_DATOS: 'api', API_URL: 'http://127.0.0.1:4329', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(conApi.status).toBe(1);
    expect(conApi.stderr).toContain(`- index.html: apunta al servidor del sistema (127.0.0.1) → ${foto}`);
    expect(conApi.stderr.match(/apunta al servidor del sistema/g)).toHaveLength(1);
    // Sin modo API no hay dominio de la API que buscar.
    const local = verificar(dist, { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(local.stderr).not.toContain('apunta al servidor del sistema');
  });

  // Chequeo 19 (pedido del controlador, 27/11/2026): en modo API, el cuerpo de cada novedad solo trae etiquetas del
  // repertorio del editor. La web es la última barrera si el validador del sistema deja pasar algo.
  it('en modo API, el cuerpo de una novedad con etiquetas fuera del repertorio no pasa', () => {
    const dist = mkdtempSync(join(tmpdir(), 'covicen-verificar-'));
    carpetas.push(dist);
    mkdirSync(join(dist, '_astro'));
    mkdirSync(join(dist, 'novedades', 'con-tabla'), { recursive: true });
    mkdirSync(join(dist, 'novedades', 'sin-cuerpo'), { recursive: true });
    const nota = (cuerpo: string) =>
      `<!doctype html><html lang="es-AR"><head><title>x</title></head><body><article><header><h1>x</h1></header>${cuerpo}</article></body></html>`;
    writeFileSync(join(dist, 'index.html'), nota('<div class="prose-covicen"><table><tr><td>la home no es una novedad</td></tr></table></div>'));
    writeFileSync(join(dist, 'novedades', 'index.html'), nota('<ul><li>listado</li></ul>'));
    writeFileSync(join(dist, 'novedades', 'con-tabla', 'index.html'), nota('<div class="prose-covicen"><p>a</p><table><tbody><tr><td>b</td></tr></tbody></table><p><img src="/x.jpg" alt=""></p></div>'));
    writeFileSync(join(dist, 'novedades', 'sin-cuerpo', 'index.html'), nota('<p>sin el contenedor del cuerpo</p>'));
    const conApi = verificar(dist, { FUENTE_DATOS: 'api', API_URL: 'http://127.0.0.1:4329', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(conApi.status).toBe(1);
    const repertorio = 'p, h2, h3, ul, ol, li, strong, em, a, br';
    expect(conApi.stderr).toContain(`- novedades/con-tabla/index.html: el cuerpo de la novedad trae <table>, que no está en el repertorio del editor (${repertorio})`);
    expect(conApi.stderr).toContain(`- novedades/con-tabla/index.html: el cuerpo de la novedad trae <img>, que no está en el repertorio del editor (${repertorio})`);
    expect(conApi.stderr).toContain('- novedades/sin-cuerpo/index.html: no se encuentra el cuerpo de la novedad (.prose-covicen) para revisar sus etiquetas');
    // Solo las páginas de novedad (ni la home ni el listado), y una vez por etiqueta: table, tbody, tr, td, img.
    expect(conApi.stderr.match(/no está en el repertorio del editor/g)).toHaveLength(5);
    expect(conApi.stderr).not.toMatch(/- (index\.html|novedades\/index\.html): (el cuerpo|no se encuentra el cuerpo)/);
    // En modo local los cuerpos son los .md del repo: este chequeo no corre.
    const local = verificar(dist, { FUENTE_DATOS: '', API_URL: '', PUBLIC_SITIO_COMPLETO: 'true' });
    expect(local.stderr).not.toContain('repertorio del editor');
    expect(local.stderr).not.toContain('no se encuentra el cuerpo');
  });
});
