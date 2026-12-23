import { describe, expect, it } from 'vitest';
import { fuenteLocalJson } from '@/lib/datos/fuentes/local-json';
import type { Incidente } from '@/lib/datos/esquemas';
import { geometriaKm, puntoEnGeometria } from '@/lib/geometria-km';
import { agruparIncidentes, RADIO_GRUPO } from '@/lib/incidentes-mapa';

const aviso = (km: number | null, mas: Partial<Incidente> = {}): Incidente => ({ ruta: 'RN 9', km, descripcion: 'x', severidad: 'precaucion', tipo: 'transito', ...mas });

describe('la posición por km', async () => {
  const t = await fuenteLocalJson.tramo();
  const geo = geometriaKm(t);
  it('cada estación de un trazado cae justo en su km', () => {
    for (const c of t.cabinas.filter((x) => x.slug !== 'san-francisco')) expect(puntoEnGeometria(geo, c.ruta, c.km!), c.slug).toEqual(c.mapa);
  });
  it('un aviso queda del lado correcto del peaje, y avanza siempre en el mismo sentido', () => {
    const x = (km: number) => puntoEnGeometria(geo, 'RN 9', km)!.x;
    expect(x(336)).toBeGreaterThan(x(340));
    expect(x(344)).toBeLessThan(x(340));
    for (let km = 298; km <= 660; km++) expect(x(km), `km ${km}`).toBeLessThanOrEqual(x(km - 1));
  });
  it('una estación con el km fuera de orden no dobla la ruta', () => {
    const roto = geometriaKm({ ...t, cabinas: t.cabinas.map((c) => (c.slug === 'leones' ? { ...c, km: 330 } : c)) });
    const kms = roto['RN 9']!.map((n) => n.km);
    expect(kms).toEqual([...kms].sort((a, b) => a - b));
  });
});

describe('los íconos de incidentes', async () => {
  const geo = geometriaKm(await fuenteLocalJson.tramo());
  it('los seis avisos del 22/12/2026 dan dos íconos de tres', () => {
    const hoy = [[410, 412], [411, 413], [411, 413], [502, 503], [502, 503], [503, 504]].map(([km, kmHasta]) => aviso(km!, { kmHasta }));
    expect(agruparIncidentes(hoy, geo).map((g) => g.incidentes.length)).toEqual([3, 3]);
  });
  it('manda el aviso más grave: su gravedad y su tipo', () => {
    const [g] = agruparIncidentes([aviso(410), aviso(411, { severidad: 'corte', tipo: 'obra' }), aviso(412, { severidad: 'info', tipo: 'clima' })], geo);
    expect(g).toMatchObject({ severidad: 'corte', tipo: 'obra' });
    expect(g!.incidentes.map((i) => i.severidad)).toEqual(['corte', 'precaucion', 'info']);
  });
  it('junta también los de rutas distintas que se cruzan (Rosario)', () => {
    expect(agruparIncidentes([aviso(298), aviso(1, { ruta: 'RN 34' })], geo)).toHaveLength(1);
  });
  it('nunca quedan dos encimados ni se pierde un aviso, aunque la ruta esté llena', () => {
    const lleno = Array.from({ length: 73 }, (_, i) => aviso(297 + i * 5));
    const g = agruparIncidentes(lleno, geo);
    expect(g.flatMap((x) => x.incidentes)).toHaveLength(73);
    g.forEach((a, i) => g.slice(i + 1).forEach((b) => expect(Math.hypot(a.punto.x - b.punto.x, a.punto.y - b.punto.y)).toBeGreaterThanOrEqual(RADIO_GRUPO)));
  });
  it('sin km o sin geometría no va al mapa; sin avisos, no hay íconos', () => {
    expect(agruparIncidentes([aviso(null)], geo)).toEqual([]);
    expect(agruparIncidentes([aviso(400)], {})).toEqual([]);
    expect(agruparIncidentes([], geo)).toEqual([]);
  });
});
