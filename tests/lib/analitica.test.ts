import { describe, expect, it } from 'vitest';
import { ID_TAG_MANAGER, esIdTagManager, idTagManagerActivo } from '@/lib/analitica';

// 22/12/2026: el contenedor de Tag Manager de marketing. El ID termina adentro de la URL de un <script>, y uno mal
// escrito no se publica: el contenedor dejaría de cargar sin que nadie se entere (el build pasaría igual).
describe('esIdTagManager', () => {
  it('acepta un ID de contenedor de Tag Manager y nada más', () => {
    expect(esIdTagManager('GTM-NZFL3F9R')).toBe(true);
    expect(esIdTagManager(null)).toBe(false);
    expect(esIdTagManager('')).toBe(false);
    expect(esIdTagManager('G-ABC123XYZ')).toBe(false);
    expect(esIdTagManager('GTM-nzfl3f9r')).toBe(false);
    expect(esIdTagManager('GTM-ABC"><script>')).toBe(false);
  });

  it('el ID cargado en src/lib/analitica.ts es null o un ID válido', () => {
    expect(ID_TAG_MANAGER === null || esIdTagManager(ID_TAG_MANAGER)).toBe(true);
  });

  it('solo se carga en producción', () => {
    expect(idTagManagerActivo('GTM-NZFL3F9R', true)).toBe('GTM-NZFL3F9R');
    expect(idTagManagerActivo('GTM-NZFL3F9R', false)).toBeNull();
  });
});
