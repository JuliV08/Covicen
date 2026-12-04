// La regla del origen del sitio y de la base, en un solo lugar (revisión de W4, vuelta 1). La usan src/lib/config.ts (lo
// que se arma) y scripts/verificar.ts y scripts/verificar-api.ts (lo que se verifica): copiada en tres lugares, un
// cambio en uno hacía que se verificara una cosa distinta de la que se armó. Sin dependencias, para que la importen
// también los scripts de Node.

/** Origen del sitio, sin barra final. Sin la variable (o vacía), el de la máquina de uno. */
export const sitioDe = (valor: string | undefined): string => (valor || 'http://localhost:4321').replace(/\/+$/, '');

/** Base con barra al principio y al final. Sin la variable (o vacía), «/». */
export const baseDe = (valor: string | undefined): string => `/${(valor || '/').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
