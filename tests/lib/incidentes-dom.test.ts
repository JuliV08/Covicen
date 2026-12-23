import { parseHTML } from 'linkedom';
import { describe, expect, it, vi } from 'vitest';
import type { Incidente } from '@/lib/datos/esquemas';
import { lugarDeGrupo, pintarFicha, pintarIncidentes, resumen } from '@/lib/incidentes-dom';
import type { GrupoIncidentes } from '@/lib/incidentes-mapa';

const aviso: Incidente = { ruta: 'RN 9', km: 410, kmHasta: 412, descripcion: 'Obras en la calzada.', severidad: 'precaucion', tipo: 'obra' };
const grupo = (incidentes: Incidente[], severidad: Incidente['severidad'] = 'precaucion'): GrupoIncidentes => ({ punto: { x: 10, y: 20 }, severidad, tipo: incidentes[0]!.tipo, incidentes });
const montar = () => {
  const { document, window } = parseHTML('<!doctype html><html><body><svg><g id="capa"></g></svg><div id="ficha"><p data-ficha-severidad></p><p data-ficha-lugar></p><ul data-ficha-avisos></ul></div></body></html>');
  return { window, capa: document.querySelector('#capa') as unknown as SVGGElement, ficha: document.querySelector('#ficha') as unknown as HTMLElement };
};

describe('íconos de incidentes del mapa', () => {
  it('uno por grupo, con botón, nombre completo y la cuenta; lo más grave se dibuja último, arriba de todo', () => {
    const { capa } = montar();
    pintarIncidentes(capa, [grupo([{ ...aviso, severidad: 'corte' }], 'corte'), grupo([aviso, { ...aviso, km: 413, kmHasta: undefined }])], () => null, () => {});
    const pines = [...capa.querySelectorAll('.pin')];
    expect(pines.map((p) => p.getAttribute('data-severidad'))).toEqual(['precaucion', 'corte']);
    expect(pines[0]!.getAttribute('aria-label')).toBe('Precaución: 2 avisos en RN 9, km 410 a 413. Ver el detalle');
    expect(pines[0]!.querySelector('.pin-cuenta text')!.textContent).toBe('2');
    expect(pines[1]!.querySelector('.pin-cuenta')).toBeNull();
    for (const p of pines) { expect(p.getAttribute('role')).toBe('button'); expect(p.getAttribute('tabindex')).toBe('0'); }
  });
  it('se abre con el toque, con Enter y con la barra; otra tecla no hace nada', () => {
    const { capa, window } = montar();
    const elegir = vi.fn();
    pintarIncidentes(capa, [grupo([aviso])], () => null, elegir);
    const pin = capa.querySelector('.pin')!;
    pin.dispatchEvent(new window.Event('click'));
    for (const key of ['Enter', ' ', 'a']) pin.dispatchEvent(Object.assign(new window.Event('keydown', { cancelable: true }), { key }));
    expect(elegir).toHaveBeenCalledTimes(3);
  });
  it('un texto con HTML se ve como texto, en el ícono y en la ficha', () => {
    const { capa, ficha } = montar();
    const malo = '<img src=x onerror=alert(1)>';
    const g = grupo([{ ...aviso, titulo: malo, descripcion: malo, desvio: malo }]);
    pintarIncidentes(capa, [g], () => null, () => {});
    pintarFicha(ficha, g, () => null);
    expect(ficha.textContent).toContain(malo);
    expect(ficha.querySelector('img')).toBeNull();
    expect(capa.querySelector('img')).toBeNull();
  });
  it('dos rutas que se cruzan: se nombran las dos, sin mezclar los km', () => {
    expect(lugarDeGrupo(grupo([aviso, { ...aviso, ruta: 'RN 34', km: 2, kmHasta: undefined }]))).toBe('RN 9 y RN 34');
  });
  it('el resumen nunca dice que la ruta está libre si no se pudo consultar', () => {
    expect(resumen(null)).toBe('No pudimos consultar los incidentes. Emergencias: 140');
    expect([resumen(0), resumen(1), resumen(6)]).toEqual(['Sin avisos informados', '1 aviso en la traza', '6 avisos en la traza']);
  });
});
