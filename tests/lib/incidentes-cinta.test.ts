import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { esquemaAviso, type EstadoRuta, type Incidente } from '@/lib/datos/esquemas';
import { avisosDelEstado, recortar, textoDeIncidente } from '@/lib/incidentes-cinta';

// Los incidentes de la traza en la cinta de avisos (spec 2026-12-03-incidentes-en-la-cinta). Acá, lo que no toca el
// DOM: el texto de cada uno, el recorte y el orden. Lo que pinta, contra la cinta de verdad, está en
// tests/components/marquesina-incidentes.test.ts.
const corte: Incidente = { ruta: 'RN 9', km: 340, descripcion: 'Camión volcado sobre la calzada.', severidad: 'corte', tipo: 'incidente' };
const estado = (e: Partial<EstadoRuta>): EstadoRuta => ({ disponible: true, ejemplo: false, ...e });

describe('textoDeIncidente', () => {
  it('título, ruta, km y descripción', () => {
    expect(textoDeIncidente({ ...corte, titulo: 'Corte total' })).toBe('Corte total: RN 9, km 340 · Camión volcado sobre la calzada.');
  });
  it('sin título arranca por la ruta', () => {
    expect(textoDeIncidente(corte)).toBe('RN 9, km 340 · Camión volcado sobre la calzada.');
  });
  it('sin km, sin el km', () => {
    expect(textoDeIncidente({ ...corte, km: null, titulo: 'Niebla' })).toBe('Niebla: RN 9 · Camión volcado sobre la calzada.');
  });
  it('un tramo va de punta a punta, y los decimales con coma', () => {
    expect(textoDeIncidente({ ...corte, km: 19.95, kmHasta: 352 })).toBe('RN 9, km 19,95 a 352 · Camión volcado sobre la calzada.');
  });
  it('sin descripción no queda el separador colgando', () => {
    expect(textoDeIncidente({ ...corte, titulo: 'Corte total', descripcion: '  ' })).toBe('Corte total: RN 9, km 340');
  });
  it('los espacios y los saltos de línea de más se aplanan: lo escribe una persona', () => {
    expect(textoDeIncidente({ ...corte, titulo: ' Corte  total: ', descripcion: 'Calzada\n\n  anegada. ' })).toBe('Corte total: RN 9, km 340 · Calzada anegada.');
  });
});

describe('recortar', () => {
  const palabras = (n: number) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(' ');

  it('hasta 160 caracteres queda igual', () => {
    const justo = `${'a'.repeat(150)} ${'b'.repeat(9)}`;
    expect(justo).toHaveLength(160);
    expect(recortar(justo)).toBe(justo);
  });
  it('más largo, se corta en una palabra con «…» y no pasa de 160', () => {
    const largo = palabras(40);
    const r = recortar(largo);
    expect(r.length).toBeLessThanOrEqual(160);
    expect(r.endsWith('…')).toBe(true);
    // Lo que queda antes de «…» son palabras enteras del original.
    const sin = r.slice(0, -1);
    expect(largo.startsWith(sin)).toBe(true);
    expect(largo[sin.length]).toBe(' ');
  });
  it('si el corte cae justo en un espacio, no se come la palabra anterior', () => {
    // 159 caracteres de palabras y después un espacio: entra todo lo que hay antes del espacio.
    const antes = `${'a'.repeat(100)} ${'b'.repeat(58)}`;
    expect(antes).toHaveLength(159);
    expect(recortar(`${antes} cola que sobra`)).toBe(`${antes}…`);
  });
  it('una sola palabra más larga que el tope se corta en seco', () => {
    expect(recortar('x'.repeat(300))).toBe(`${'x'.repeat(159)}…`);
  });
  it('no deja un separador ni una coma antes de «…»', () => {
    const r = recortar(`${'a'.repeat(150)}, · ${'b'.repeat(20)}`);
    expect(r).toBe(`${'a'.repeat(150)}…`);
  });
  it('cada texto cabe en un aviso fijo de la cinta (el mismo tope del contrato)', () => {
    for (const t of [palabras(5), palabras(40), 'x'.repeat(500), `${'a'.repeat(158)} bb`]) {
      expect(esquemaAviso.safeParse({ id: 'incidente', texto: recortar(t) }).success, t.slice(0, 20)).toBe(true);
    }
  });
});

describe('avisosDelEstado', () => {
  const info: Incidente = { ...corte, severidad: 'info', titulo: 'Info' };
  const precaucion: Incidente = { ...corte, severidad: 'precaucion', titulo: 'Precaución' };

  it('primero los cortes, después precaución, después información; entre iguales, el orden de la API', () => {
    const avisos = avisosDelEstado(estado({ incidentes: [info, precaucion, { ...corte, titulo: 'Corte A' }, { ...info, titulo: 'Info B' }, { ...corte, titulo: 'Corte B' }] }));
    expect(avisos.map((a) => a.texto.split(':')[0])).toEqual(['Corte A', 'Corte B', 'Precaución', 'Info', 'Info B']);
  });
  it('corte y precaución llevan el punto amarillo (tono vial); información, no', () => {
    expect(avisosDelEstado(estado({ incidentes: [corte, precaucion, info] })).map((a) => a.tono)).toEqual(['vial', 'vial', 'info']);
  });
  it('los programados no van: solo lo que está en curso', () => {
    const programado = { ...corte, titulo: 'Bacheo', fecha: '2026-12-05', desde: '2026-12-05T08:00:00-03:00', hasta: '2026-12-05T12:00:00-03:00' };
    expect(avisosDelEstado(estado({ programados: [programado] }))).toEqual([]);
  });
  it('sin datos no hay ninguno: falla, disponible false o sin incidentes', () => {
    expect(avisosDelEstado(null)).toEqual([]);
    expect(avisosDelEstado(estado({ disponible: false, incidentes: [corte] }))).toEqual([]);
    expect(avisosDelEstado(estado({}))).toEqual([]);
  });
  it('el texto va recortado', () => {
    const [a] = avisosDelEstado(estado({ incidentes: [{ ...corte, descripcion: 'palabra '.repeat(40) }] }));
    expect(a!.texto.length).toBeLessThanOrEqual(160);
    expect(a!.texto.endsWith('…')).toBe(true);
  });
});

describe('lo que baja a todas las páginas', () => {
  const archivos = ['src/lib/incidentes-cinta.ts', 'src/scripts/incidentes-cinta.ts'];
  // La cinta está en todas las páginas: un import de valor desde esquemas.ts mandaría Zod entero a cada una.
  it('no arrastra Zod: de esquemas.ts, solo tipos', () => {
    for (const archivo of archivos) {
      const fuente = readFileSync(archivo, 'utf8');
      expect(fuente, archivo).not.toMatch(/^import (?!type\b)[^;]*['"](?:@\/lib\/datos\/esquemas|zod)['"]/m);
    }
  });
  it('no usa innerHTML, outerHTML ni insertAdjacentHTML: los textos vienen de personas', () => {
    for (const archivo of archivos) expect(readFileSync(archivo, 'utf8'), archivo).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });
});

// La cinta está en todas las páginas: datos de muestra ahí se leen como un corte de verdad, sin el cartel que los
// explica en «El tramo».
describe('datos de muestra', () => {
  it('con `ejemplo: true` la cinta no suma ningún incidente', () => {
    const estado = {
      disponible: true,
      ejemplo: true,
      incidentes: [{ ruta: 'RN 9' as const, km: 340, descripcion: 'De muestra.', severidad: 'corte' as const, tipo: 'incidente' as const }],
    };
    expect(avisosDelEstado(estado)).toEqual([]);
    expect(avisosDelEstado({ ...estado, ejemplo: false })).toHaveLength(1);
  });
});
