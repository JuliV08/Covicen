import { parseHTML } from 'linkedom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esquemaEstadoRuta } from '@/lib/datos/esquemas';
import { consultarCompartido, consultarEstado, LISTAS, REFRESCO_MS, TIEMPO_MAXIMO_MS, validarEstadoRuta, vigilarEstado } from '@/lib/estado-en-vivo';
import { exportarContrato } from '../../scripts/exportar-contrato';

// El navegador no recibe Zod (multiplicaría el JS de la web por un solo control): el control va escrito a mano y esta
// tabla lo ata al contrato. Si el esquema cambia y el control no, falla acá.
const aviso = { ruta: 'RN 9', km: 340, descripcion: 'Corte de pasto en banquina.', severidad: 'precaucion' };
const franja = { desde: '2026-11-30T08:00:00-03:00', hasta: '2026-11-30T12:00:00-03:00' };
const casos: Array<[string, unknown]> = [
  ['completo', {
    disponible: true, ejemplo: false, actualizado: '2026-11-26T10:00:00-03:00',
    incidentes: [{ ...aviso, kmHasta: 352, tipo: 'mantenimiento', titulo: 'Corte de pasto', sentido: 'ambos', desde: '2026-11-26T08:00:00-03:00', hasta: '2026-11-26T17:00:00-03:00', desvio: 'Por colectora.' }],
    programados: [{ ...aviso, ruta: 'RN 34', tipo: 'obra', fecha: '2026-11-30', ...franja }],
  }],
  ['mínimo', { disponible: true }],
  ['no disponible', { disponible: false }],
  ['km nulos y en Z', { disponible: true, incidentes: [{ ...aviso, ruta: 'RN 19', km: null, kmHasta: null, tipo: 'clima', desde: '2026-11-26T06:00:00Z' }] }],
  // Desde Zod 4.6 se rechaza (la RFC 3339 exige los segundos cuando la hora lleva zona); hasta Zod 4.4 pasaba.
  ['hora sin segundos', { disponible: true, incidentes: [{ ...aviso, desde: '2026-11-26T06:00Z' }] }],
  ['sin tipo y con fracción de segundo', { disponible: true, incidentes: [{ ...aviso, desde: '2026-11-26T06:00:00.123-03:00' }] }],
  ['claves de más', { disponible: true, otra: 1, incidentes: [{ ...aviso, color: 'rojo' }], programados: [{ ...aviso, fecha: '2026-11-30', ...franja, x: 1 }] }],
  ['29 de febrero bisiesto', { disponible: true, actualizado: '2028-02-29T10:00:00-03:00' }],
  ['tipo inválido', { disponible: true, incidentes: [{ ...aviso, tipo: 'pozo' }] }],
  ['severidad inválida', { disponible: true, incidentes: [{ ...aviso, severidad: 'alta' }] }],
  ['km como texto', { disponible: true, incidentes: [{ ...aviso, km: '340' }] }],
  ['km ausente', { disponible: true, incidentes: [{ ruta: 'RN 9', descripcion: 'x', severidad: 'info' }] }],
  ['kmHasta como texto', { disponible: true, incidentes: [{ ...aviso, kmHasta: '352' }] }],
  ['desde sin zona', { disponible: true, incidentes: [{ ...aviso, desde: '2026-11-26T08:00:00' }] }],
  ['zona sin dos puntos', { disponible: true, incidentes: [{ ...aviso, desde: '2026-11-26T08:00:00-0300' }] }],
  ['30 de febrero', { disponible: true, actualizado: '2026-02-30T10:00:00-03:00' }],
  ['programado sin fecha', { disponible: true, programados: [{ ...aviso, ...franja }] }],
  ['programado sin hasta', { disponible: true, programados: [{ ...aviso, fecha: '2026-11-30', desde: franja.desde }] }],
  ['programado con fecha mal escrita', { disponible: true, programados: [{ ...aviso, fecha: '2026-11-3', ...franja }] }],
  ['ruta que no es del tramo', { disponible: true, incidentes: [{ ...aviso, ruta: 'RN 8' }] }],
  ['descripción numérica', { disponible: true, incidentes: [{ ...aviso, descripcion: 5 }] }],
  ['título vacío', { disponible: true, incidentes: [{ ...aviso, titulo: '' }] }],
  ['título de 81', { disponible: true, incidentes: [{ ...aviso, titulo: 'x'.repeat(81) }] }],
  ['desvío de 201', { disponible: true, incidentes: [{ ...aviso, desvio: 'x'.repeat(201) }] }],
  ['desvío de 200', { disponible: true, incidentes: [{ ...aviso, desvio: 'x'.repeat(200) }] }],
  ['sentido inválido', { disponible: true, incidentes: [{ ...aviso, sentido: 'norte' }] }],
  ['incidentes que no son lista', { disponible: true, incidentes: {} }],
  ['ejemplo como texto', { disponible: true, ejemplo: 'no' }],
  ['sin disponible', {}],
  ['null', null],
  ['lista', []],
  ['texto', 'hola'],
];

describe('validarEstadoRuta (atado al contrato)', () => {
  it.each(casos)('%s: acepta lo mismo que esquemaEstadoRuta y devuelve lo mismo', (_, caso) => {
    const zod = esquemaEstadoRuta.safeParse(caso);
    const propio = validarEstadoRuta(caso);
    expect(propio !== null).toBe(zod.success);
    if (zod.success) expect(propio).toEqual(zod.data);
  });

  it('las listas cerradas son las del contrato', () => {
    const e = exportarContrato()['estado-ruta'] as { properties: { incidentes: { items: { properties: Record<string, { enum?: string[] }> } } } };
    const p = e.properties.incidentes.items.properties;
    expect(LISTAS.ruta).toEqual(p.ruta!.enum);
    expect(LISTAS.severidad).toEqual(p.severidad!.enum);
    expect(LISTAS.tipo).toEqual(p.tipo!.enum);
    expect(LISTAS.sentido).toEqual(p.sentido!.enum);
  });
});

describe('consultarEstado', () => {
  afterEach(() => vi.useRealTimers());
  const responde = (cuerpo: string, status = 200): typeof fetch => async () =>
    new Response(cuerpo, { status, headers: { 'Content-Type': 'application/json' } });

  it('los tiempos son los de la spec: 8 s de tope y una consulta cada 2 minutos', () => {
    expect(TIEMPO_MAXIMO_MS).toBe(8000);
    expect(REFRESCO_MS).toBe(120_000);
  });
  it('un 200 válido devuelve el estado', async () => {
    const e = await consultarEstado('https://api.test/api/v1/estado-ruta/', { fetch: responde(JSON.stringify({ disponible: true, incidentes: [aviso] })) });
    expect(e?.incidentes?.[0]?.tipo).toBe('incidente');
  });
  it('pide sin credenciales', async () => {
    const espia = vi.fn<typeof fetch>(async () => new Response('{"disponible":true}'));
    await consultarEstado('https://api.test/x', { fetch: espia });
    expect(espia.mock.calls[0]![1]).toMatchObject({ credentials: 'omit' });
  });
  it('un 500 devuelve null', async () => {
    expect(await consultarEstado('u', { fetch: responde('{"disponible":true}', 500) })).toBeNull();
  });
  it('un JSON roto devuelve null', async () => {
    expect(await consultarEstado('u', { fetch: responde('{"disponible":') })).toBeNull();
  });
  it('una forma inválida devuelve null', async () => {
    expect(await consultarEstado('u', { fetch: responde('{"disponible":"si"}') })).toBeNull();
  });
  it('sin red devuelve null', async () => {
    const sinRed: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await consultarEstado('u', { fetch: sinRed })).toBeNull();
  });
  it('a los 8 s sin respuesta devuelve null', async () => {
    vi.useFakeTimers();
    const colgado: typeof fetch = (_u, init) =>
      new Promise((_, rechazar) => init!.signal!.addEventListener('abort', () => rechazar(new DOMException('abort', 'AbortError'))));
    let resultado: unknown = 'pendiente';
    const p = consultarEstado('u', { fetch: colgado }).then((r) => (resultado = r));
    await vi.advanceTimersByTimeAsync(7999);
    expect(resultado).toBe('pendiente');
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(resultado).toBeNull();
  });
});

// Desde el 03/12/2026 el estado lo siguen dos: «El tramo» y la cinta de avisos (spec 2026-12-03-incidentes-en-la-cinta).
// En /el-tramo/ están los dos en la misma página y piden en el mismo momento: la consulta en curso se comparte y la API
// recibe un pedido, no dos.
describe('consultarCompartido', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('dos pedidos a la misma dirección mientras el primero está en curso salen como uno', async () => {
    let soltarRespuesta: (r: Response) => void = () => {};
    const espia = vi.fn<typeof fetch>(() => new Promise((ok) => (soltarRespuesta = ok)));
    vi.stubGlobal('fetch', espia);
    const a = consultarCompartido('https://api.test/a');
    const b = consultarCompartido('https://api.test/a');
    expect(espia).toHaveBeenCalledTimes(1);
    soltarRespuesta(new Response('{"disponible":true}'));
    expect(await a).toEqual({ disponible: true, ejemplo: false });
    expect(await b).toEqual({ disponible: true, ejemplo: false });
  });
  it('terminado el pedido, el siguiente vuelve a preguntar; y otra dirección es otro pedido', async () => {
    const espia = vi.fn<typeof fetch>(async () => new Response('{"disponible":true}'));
    vi.stubGlobal('fetch', espia);
    await consultarCompartido('https://api.test/a');
    await consultarCompartido('https://api.test/a');
    await Promise.all([consultarCompartido('https://api.test/a'), consultarCompartido('https://api.test/b')]);
    expect(espia).toHaveBeenCalledTimes(4);
  });
  it('una falla también se comparte, y no queda pegada para el pedido siguiente', async () => {
    const espia = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(new Response('{"disponible":true}'));
    vi.stubGlobal('fetch', espia);
    expect(await Promise.all([consultarCompartido('u'), consultarCompartido('u')])).toEqual([null, null]);
    expect(await consultarCompartido('u')).toEqual({ disponible: true, ejemplo: false });
  });
});

describe('vigilarEstado', () => {
  let visible = true;
  // Una respuesta mínima en vez de un Response: con los relojes falsos, leer el cuerpo de uno de verdad depende de los
  // tiempos internos de Node. `demora` simula la red: sin ella, la respuesta llega antes de que corra el reloj siguiente.
  const respuesta = () => ({ status: 200, json: async () => ({ disponible: true }) }) as unknown as Response;
  const montar = (demora = 0) => {
    const { document, window } = parseHTML('<!doctype html><html><body></body></html>');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (visible ? 'visible' : 'hidden') });
    vi.stubGlobal('document', document);
    const espia = vi.fn<typeof fetch>(() => new Promise((ok) => (demora ? setTimeout(() => ok(respuesta()), demora) : ok(respuesta()))));
    vi.stubGlobal('fetch', espia);
    return { document, espia, cambiar: (si: boolean) => { visible = si; document.dispatchEvent(new window.Event('visibilitychange')); } };
  };
  afterEach(() => {
    visible = true;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('consulta al entrar, cada 2 minutos con la pestaña a la vista y al volver a ella', async () => {
    vi.useFakeTimers();
    const { espia, cambiar } = montar();
    const llegadas: unknown[] = [];
    vigilarEstado('https://api.test/x', (e) => llegadas.push(e));
    await vi.advanceTimersByTimeAsync(0);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(llegadas).toEqual([{ disponible: true, ejemplo: false }]);
    await vi.advanceTimersByTimeAsync(REFRESCO_MS);
    expect(espia).toHaveBeenCalledTimes(2);
    // Escondida no pregunta; al volver, sí.
    cambiar(false);
    await vi.advanceTimersByTimeAsync(REFRESCO_MS);
    expect(espia).toHaveBeenCalledTimes(2);
    cambiar(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(espia).toHaveBeenCalledTimes(3);
    expect(llegadas).toHaveLength(3);
  });
  it('soltar frena el reloj y la vuelta a la pestaña, y lo que llega tarde ya no se pinta', async () => {
    vi.useFakeTimers();
    const { espia, cambiar } = montar();
    const llegadas: unknown[] = [];
    const soltar = vigilarEstado('https://api.test/x', (e) => llegadas.push(e));
    soltar();
    await vi.advanceTimersByTimeAsync(REFRESCO_MS * 3);
    cambiar(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(llegadas).toEqual([]);
  });
  it('dos que vigilan la misma dirección en la misma página hacen un solo pedido por vez', async () => {
    vi.useFakeTimers();
    const { espia, cambiar } = montar(50);
    const a: unknown[] = [];
    const b: unknown[] = [];
    vigilarEstado('https://api.test/x', (e) => a.push(e));
    vigilarEstado('https://api.test/x', (e) => b.push(e));
    await vi.advanceTimersByTimeAsync(100);
    expect(espia).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(REFRESCO_MS);
    expect(espia).toHaveBeenCalledTimes(2);
    cambiar(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(espia).toHaveBeenCalledTimes(3);
    expect(a).toHaveLength(3);
    expect(b).toHaveLength(3);
  });
});
