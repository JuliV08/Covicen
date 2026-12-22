// Las redes con botón en la barra de arriba y en el menú del celular, en el orden en que se muestran. Solo salen las que
// tienen la cuenta oficial cargada en contacto.json.
import type { Contacto } from '@/lib/datos/esquemas';

export const REDES_CON_GLIFO = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['linkedin', 'LinkedIn']] as const;
export type RedConGlifo = (typeof REDES_CON_GLIFO)[number][0];

export const tieneGlifo = (red: string): red is RedConGlifo => REDES_CON_GLIFO.some(([clave]) => clave === red);

export const redesConBoton = (redes: Contacto['redes']): { red: RedConGlifo; nombre: string; url: string }[] =>
  REDES_CON_GLIFO.flatMap(([red, nombre]) => {
    const url = redes[red];
    return url ? [{ red, nombre, url }] : [];
  });
