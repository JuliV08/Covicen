// Lo que la UI deriva del tarifario: filas por cabina (con excepciones aplicadas), precio al público, destacada e íconos.
import type { Cabina, IconoVehiculo, Tarifa, Tarifario } from '@/lib/datos/esquemas';
import { cabinaOperativa } from '@/lib/datos/esquemas';
import { conIva, moneda } from '@/lib/formato';
import { enumerar } from '@/lib/texto';

/** Una fila ya resuelta para una cabina: el sin IVA y el precio al público de cada columna.
 *  Se van a propósito `montoConIva`, `montoManualSinIva` y `montoManualConIva` del contrato: con una excepción por
 *  cabina los del cuadro general dejan de corresponder a esta fila, así que la UI tiene que leer siempre los campos
 *  resueltos. */
export type FilaTarifa = Omit<Tarifa, 'montoConIva' | 'montoManualSinIva' | 'montoManualConIva'> & {
  telepaseSinIva: number | null;
  manualSinIva: number | null;
  telepaseConIva: number | null;
  manualConIva: number | null;
};

/** Precio al público (con IVA): el que manda el sistema si viene; si no, calculado con la alícuota y redondeado al peso. */
export const publico = (sinIva: number | null, conIvaSistema: number | null | undefined, alicuota: number): number | null =>
  sinIva === null ? null : (conIvaSistema ?? conIva(sinIva, alicuota));

/** Tarifas que rigen en una cabina: las generales, con las excepciones de esa cabina aplicadas (mismo modelo que el backend).
 *  Manual sin dato (undefined) = igual a TelePASE (Res. 248/2026: un solo precio); manual null = sin valor publicado. */
export const tarifasParaCabina = (t: Tarifario, cabina?: string): FilaTarifa[] =>
  t.tarifas.map(({ montoConIva, montoManualSinIva, montoManualConIva, ...f }) => {
    const ex = cabina ? t.excepciones?.find((e) => e.cabina === cabina && e.categoria === f.categoria) : undefined;
    // Con excepción, todo sale de ella: los con IVA del cuadro general corresponden a otros sin IVA y no se arrastran.
    const origen = ex ?? { montoSinIva: f.montoSinIva, montoConIva, montoManualSinIva, montoManualConIva };
    const telepaseSinIva = origen.montoSinIva;
    const manualSinIva = origen.montoManualSinIva === undefined ? telepaseSinIva : origen.montoManualSinIva;
    // Los con IVA los calcula el sistema con el redondeo del cuadro (spec del bug #1, §4.4); `publico` hace la cuenta
    // al peso solo cuando no vienen, como en los archivos del modo local.
    const telepaseConIva = publico(telepaseSinIva, origen.montoConIva, t.alicuotaIva);
    return {
      ...f,
      telepaseSinIva,
      manualSinIva,
      telepaseConIva,
      // Mismo sin IVA en las dos columnas (Res. 248/2026) = mismo precio al público: se reusa, no se recalcula, para que
      // un con-IVA del sistema que no siga el redondeo al peso no parta la fila en dos números distintos.
      manualConIva: manualSinIva === telepaseSinIva ? telepaseConIva : publico(manualSinIva, origen.montoManualConIva, t.alicuotaIva),
    };
  });

export const tarifaDestacada = (t: Tarifario): Tarifa => t.tarifas.find((f) => f.categoria === t.categoriaDestacada) ?? t.tarifas[0]!;
/** La destacada ya resuelta (cuadro general): sus precios al público salen de acá, con el con IVA del sistema si viene.
 *  La usan la tarjeta de la portada (`rigeYPagoEnVia`) y las preguntas frecuentes (lib/faq-datos.ts). */
export const filaDestacada = (t: Tarifario): FilaTarifa => {
  const destacada = tarifaDestacada(t);
  return tarifasParaCabina(t).find((f) => f.categoria === destacada.categoria)!;
};

/** Cabinas donde rige el cuadro: las listadas en el tarifario o, si no lista, todas las operativas. */
export const cabinasDelCuadro = (t: Tarifario, cabinas: Cabina[]): Cabina[] =>
  t.cabinas ? cabinas.filter((c) => t.cabinas!.includes(c.slug)) : cabinas.filter(cabinaOperativa);

/** Dónde rige el cuadro y cómo se paga la destacada en la vía, en una frase (bug #1: antes estaba escrita a mano).
 *  Hoy: «Rige en Carcarañá, James Craik y Franck; igual con TelePASE que con pago en la vía.». La segunda mitad sigue
 *  el pago en la vía de la destacada: igual al de TelePASE, un monto propio (con su precio con IVA) o sin valor. Sin
 *  monto en la destacada no hay precios que comparar y queda solo dónde rige (W7: decía «igual con TelePASE», porque
 *  los dos vacíos daban iguales). No se veía: sin monto la tarjeta no se dibuja, y desde el 20/09/2026 ninguna página
 *  la usa (TarifaDestacada.astro quedó fuera de la portada). */
export const rigeYPagoEnVia = (t: Tarifario, cabinas: Cabina[]): string => {
  const nombres = enumerar(cabinasDelCuadro(t, cabinas).map((c) => c.nombre));
  const fila = filaDestacada(t);
  if (fila.telepaseConIva === null) return nombres ? `Rige en ${nombres}.` : '';
  const pago =
    fila.manualSinIva === fila.telepaseSinIva
      ? 'igual con TelePASE que con pago en la vía'
      : fila.manualConIva === null
        ? 'solo con TelePASE'
        : `con pago en la vía, ${moneda(fila.manualConIva)}`;
  // Sin cabinas donde rija no hay «Rige en»: queda solo el pago, con mayúscula.
  return nombres ? `Rige en ${nombres}; ${pago}.` : `${pago.charAt(0).toLocaleUpperCase('es-AR')}${pago.slice(1)}.`;
};

// Para tarifarios sin `icono` (la API antes de mandarlo, fixtures viejos): categorías del esquema anterior.
const LEGADO: Record<string, IconoVehiculo> = { 'cat-1': 'moto', 'cat-2': 'auto', 'cat-3': 'camioneta', 'cat-4': 'camion-2', 'cat-5': 'camion-3-4', 'cat-6': 'camion-5-6' };
export const iconoDeTarifa = (f: Tarifa): IconoVehiculo => f.icono ?? LEGADO[f.categoria] ?? 'auto';

// El vehículo de cada ícono, para nombrarlo en un texto («$1.850,10 por auto»): lo usan las preguntas frecuentes
// (lib/faq-datos.ts) y la descripción de /tarifas/. Estaba en faq-datos.ts hasta el 30/11/2026 (bug #1).
const VEHICULO: Record<IconoVehiculo, string> = {
  moto: 'moto',
  auto: 'auto',
  camioneta: 'camioneta',
  'camion-2': 'camión de dos ejes',
  'camion-3-4': 'camión de tres o cuatro ejes',
  'camion-5-6': 'camión de cinco o seis ejes',
  'camion-7': 'camión de siete ejes o más',
};
/** El vehículo de la tarifa, en singular y en minúscula («auto», «camión de dos ejes»). */
export const vehiculoDeTarifa = (f: Tarifa): string => VEHICULO[iconoDeTarifa(f)];
