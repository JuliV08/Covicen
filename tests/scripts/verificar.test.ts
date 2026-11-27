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
});
