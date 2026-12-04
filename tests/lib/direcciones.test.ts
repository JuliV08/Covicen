import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { baseDe, sitioDe } from '@/lib/direcciones';

// La regla del origen del sitio y de la base, en un solo lugar (revisión de W4, vuelta 1): la usan src/lib/config.ts
// (lo que se arma), scripts/verificar.ts y scripts/verificar-api.ts (lo que se verifica). Copiada en tres lugares, un
// cambio en uno hacía que se verificara una cosa distinta de la que se armó.
describe('sitioDe y baseDe', () => {
  it('el sitio: sin la variable, el de la máquina de uno; sin barras al final', () => {
    expect(sitioDe(undefined)).toBe('http://localhost:4321');
    expect(sitioDe('')).toBe('http://localhost:4321');
    expect(sitioDe('https://www.covicen.com.ar/')).toBe('https://www.covicen.com.ar');
    expect(sitioDe('https://juliv08.github.io//')).toBe('https://juliv08.github.io');
  });

  it('la base: con barra al principio y al final, y «/» sin la variable', () => {
    expect(baseDe(undefined)).toBe('/');
    expect(baseDe('')).toBe('/');
    expect(baseDe('/')).toBe('/');
    expect(baseDe('Covicen')).toBe('/Covicen/');
    expect(baseDe('/Covicen/')).toBe('/Covicen/');
    expect(baseDe('//Covicen//')).toBe('/Covicen/');
  });

  it('config, verificar y verificar:api la toman de acá y no la copian', () => {
    for (const archivo of ['src/lib/config.ts', 'scripts/verificar.ts', 'scripts/verificar-api.ts']) {
      const fuente = readFileSync(archivo, 'utf8');
      expect(fuente, archivo).toMatch(/\bbaseDe\(/);
      expect(fuente, archivo).not.toContain(".replace(/^\\/+|\\/+$/g, '')");
    }
    for (const archivo of ['src/lib/config.ts', 'scripts/verificar-api.ts']) expect(readFileSync(archivo, 'utf8'), archivo).toMatch(/\bsitioDe\(/);
  });
});
