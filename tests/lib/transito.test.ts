import { describe, expect, it } from 'vitest';
import { cabinaOperativa } from '@/lib/datos/esquemas';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import { caminoEntre, conParada, enLaRed, type Red } from '@/lib/red';
import { avanzar, barrerasAbiertas, carrilesDe, flotaDe } from '@/lib/transito';

const t = await fuenteLocalJson.tramo();
const red: Red = { ciudades: t.ciudades.map((c) => ({ slug: c.slug, mapa: c.mapa })), trazados: t.trazados.map((z) => ({ ciudades: z.ciudades })) };
const peajes = t.cabinas.filter(cabinaOperativa).map((c) => ({ slug: c.slug, ...c.mapa }));

describe('tránsito del mapa', () => {
  it('en cinco minutos nadie alcanza al de adelante, y las barreras abren y cierran', () => {
    const flota = flotaDe(carrilesDe(red, peajes));
    let abrio = 0, cerro = 0;
    for (let i = 0; i < 300 * 20; i++) {
      flota.forEach((v) => avanzar(v, 0.05));
      if (barrerasAbiertas(flota).has('carcarana:0')) abrio++; else cerro++;
      if (i % 20) continue;
      for (const a of flota) for (const b of flota) if (a !== b && a.carril === b.carril) {
        const d = Math.abs(a.d - b.d);
        expect(Math.min(d, a.carril.largo - d)).toBeGreaterThan(22);
      }
    }
    expect(abrio).toBeGreaterThan(0);
    expect(cerro).toBeGreaterThan(0);
  });
});

describe('conParada', () => {
  it('suma un incidente al camino, entre las dos ciudades que lo rodean, sin tocar la red original', () => {
    const p = { x: 568, y: 430 };
    const con = conParada(red, '@x', p);
    expect(caminoEntre(con, 'carcarana', 'leones')).toContain('@x');
    expect(caminoEntre(red, 'carcarana', 'leones')).not.toContain('@x');
    expect(enLaRed(con, p)!.punto).toEqual(con.ciudades.at(-1)!.mapa);
    expect(conParada(con, '@x', p)).toBe(con);
  });
});
